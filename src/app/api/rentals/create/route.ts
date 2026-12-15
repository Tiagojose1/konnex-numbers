// src/app/api/rentals/create/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { VirtualSMS, RentalDuration } from '@/lib/virtualsms';
import { countries } from '@/data/countries';
import { mapaServicos } from '@/data/hero-sms-mappings';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function normalizar(texto: string) {
  if (!texto) return '';
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function getCountryISO(name: string): string | null {
  const n = normalizar(name);
  const country = countries.find(c => normalizar(c.name) === n);
  return country ? country.id.toUpperCase() : null;
}

export async function POST(request: Request) {
  try {
    const { userId, countryName, serviceName, planDays, priceUSD } = await request.json();

    // 1. Verificar Saldo do Utilizador
    const { data: profile } = await supabaseAdmin.from('profiles').select('saldo').eq('id', userId).single();
    if (!profile) return NextResponse.json({ error: 'Utilizador não encontrado.' }, { status: 404 });

    const saldoAtual = parseFloat(profile.saldo) || 0;
    const valorCompra = parseFloat(priceUSD);

    if (saldoAtual < valorCompra) {
      return NextResponse.json({ error: 'Saldo insuficiente para alugar este número.' }, { status: 400 });
    }

    // 2. TRADUZIR NOMES PARA CÓDIGOS DA VIRTUALSMS
    const countryISO = getCountryISO(countryName);
    if (!countryISO) {
      return NextResponse.json({ error: `País '${countryName}' não suportado para números permanentes.` }, { status: 400 });
    }

    const serviceKey = normalizar(serviceName).replace(' (permanente)', '').replace('(permanente)', '').trim();
    const serviceCode = mapaServicos[serviceKey];

    if (!serviceCode) {
      return NextResponse.json({ error: `Serviço '${serviceName}' não mapeado.` }, { status: 400 });
    }

    // 3. VALIDAR DURAÇÃO (em dias) e CONVERTER PARA HORAS
    const durationDays = Number(planDays);
    if (![7, 30, 90].includes(durationDays)) {
      return NextResponse.json({ error: 'Plano de duração inválido. Use 7, 30 ou 90 dias.' }, { status: 400 });
    }
    const durationHours = (durationDays * 24) as RentalDuration;

    // 4. COMPRAR O NÚMERO NA VIRTUALSMS
    let heroData;
    try {
      heroData = await VirtualSMS.createRental(serviceCode, countryISO, durationHours);
    } catch (error) {
      const mensagemErro = error instanceof Error ? error.message : 'Erro ao contactar a VirtualSMS';
      return NextResponse.json({ error: `Erro no fornecedor: ${mensagemErro}` }, { status: 500 });
    }

    if (!heroData.phoneNumber || !heroData.activationId) {
      return NextResponse.json({ error: 'O fornecedor não devolveu os dados do número.' }, { status: 500 });
    }

    // 5. Deduzir Saldo (Só depois de ter o número em mãos)
    const novoSaldo = saldoAtual - valorCompra;
    await supabaseAdmin.from('profiles').update({ saldo: novoSaldo }).eq('id', userId);

    // 6. Calcular Data de Expiração
    const expiresAt = heroData.expiresAt
      ? new Date(heroData.expiresAt)
      : new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

    // 7. Gravar o Aluguer na Base de Dados (plan_days fica em dias)
    const { data: rental, error } = await supabaseAdmin
      .from('rentals')
      .insert({
        user_id: userId,
        provider_name: 'virtualsms',
        provider_order_id: heroData.activationId,
        phone_number: heroData.phoneNumber,
        country: countryName,
        service: serviceName,
        plan_days: durationDays,
        price_paid_usd: valorCompra,
        expires_at: expiresAt.toISOString(),
        auto_renew: true,
        status: 'active'
      })
      .select().single();

    if (error) {
      console.error('Erro ao guardar rental:', error);
      await supabaseAdmin.from('profiles').update({ saldo: saldoAtual }).eq('id', userId);
      return NextResponse.json({ error: 'Erro interno ao registar o aluguer. O seu saldo foi devolvido.' }, { status: 500 });
    }

    // 8. Registar Transação
    await supabaseAdmin.from('transactions').insert({
      user_id: userId,
      tipo: 'Aluguer',
      valor: -valorCompra,
      metodo: serviceName,
      status: 'Aprovado'
    });

    return NextResponse.json({ success: true, rental, novoSaldo });

  } catch (error) {
    console.error(error);
    const msg = error instanceof Error ? error.message : 'Erro interno';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}