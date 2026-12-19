// src/app/api/comprar/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { HeroSMS } from '@/lib/hero-sms';
import { mapaServicos, mapaPaises } from '@/data/hero-sms-mappings';
import { countries } from '@/data/countries';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function normalizar(texto: string) {
  if (!texto) return '';
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function apenasDigitos(texto: string) {
  return (texto || '').replace(/\D/g, '');
}

async function tentarCancelarHeroSMS(activationId: string | null) {
  if (!activationId) return;
  try {
    const heroAny = HeroSMS as unknown as {
      cancelNumber?: (id: string) => Promise<unknown>;
      cancel?: (id: string) => Promise<unknown>;
    };
    if (typeof heroAny.cancelNumber === 'function') {
      await heroAny.cancelNumber(activationId);
    } else if (typeof heroAny.cancel === 'function') {
      await heroAny.cancel(activationId);
    }
  } catch (e) {
    console.warn('Não foi possível cancelar ativação HeroSMS:', e);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      userId,
      servico,
      pais,
      paisId: paisIdBody,
      paisCode,
      preco,
      isCustom,
      ddd,
      tipoNumero,
      idempotencyKey,
    } = body || {};

    const keyHeader = request.headers.get('Idempotency-Key');
    const chaveIdempotencia = idempotencyKey || keyHeader || null;

    if (!userId) {
      return NextResponse.json({ error: 'Utilizador inválido.' }, { status: 400 });
    }

    const servicoKey = normalizar(servico);
    const paisKey = normalizar(pais);

    // 1. IDEMPOTÊNCIA / RECUPERAÇÃO DE PEDIDO RECENTE (evita cobrar duas vezes quando dá erro/timeout)
    const doisMinutosAtras = new Date(Date.now() - 120000).toISOString();
    const { data: pedidosRecentes } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .gte('data_criacao', doisMinutosAtras)
      .order('data_criacao', { ascending: false })
      .limit(1);

    if (pedidosRecentes && pedidosRecentes.length > 0) {
      const pedidoRecente = pedidosRecentes[0];
      const mesmoServico = normalizar(pedidoRecente.servico) === servicoKey;
      const mesmoPais = normalizar(pedidoRecente.pais) === paisKey;
      const mesmoTipo = !!pedidoRecente.is_custom === !!isCustom;

      if (mesmoServico && mesmoPais && mesmoTipo) {
        const { data: profileAtual } = await supabaseAdmin
          .from('profiles')
          .select('saldo')
          .eq('id', userId)
          .single();

        return NextResponse.json({
          sucesso: true,
          mensagem: 'Pedido recuperado com sucesso (já tinha sido processado).',
          pedido: pedidoRecente,
          numero: pedidoRecente.numero,
          numeroFormatado: pedidoRecente.numero
            ? (String(pedidoRecente.numero).startsWith('+') ? pedidoRecente.numero : `+${pedidoRecente.numero}`)
            : pedidoRecente.numero,
          novoSaldo: parseFloat(profileAtual?.saldo) || 0,
        });
      }

      return NextResponse.json(
        { error: 'Aguarde 1 minuto antes de fazer uma nova compra.' },
        { status: 429 }
      );
    }

    // 2. Verificar Saldo
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('saldo')
      .eq('id', userId)
      .single();

    if (!profile) {
      return NextResponse.json({ error: 'Utilizador não encontrado.' }, { status: 404 });
    }

    const saldoAtual = parseFloat(profile.saldo) || 0;
    const valorCompra = parseFloat(preco) || 0;

    if (saldoAtual < valorCompra) {
      return NextResponse.json({ error: 'Saldo insuficiente.' }, { status: 400 });
    }

    // 3. Traduzir nomes
    let servicoCode = mapaServicos[servicoKey];

    // Correção WhatsApp: HeroSMS usa 'wa' para WhatsApp
    if (servicoKey === 'whatsapp' || servicoKey.includes('whatsapp')) {
      servicoCode = 'wa';
    }

    let paisId = mapaPaises[paisKey];

    // Fallback de país pelo ID/código enviado do frontend (countries.ts)
    if (paisId === undefined) {
      const countryFallback = countries.find(
        (c) =>
          normalizar(c.id) === normalizar(String(paisIdBody || '')) ||
          normalizar(c.name) === paisKey ||
          apenasDigitos(c.code) === apenasDigitos(String(paisCode || ''))
      );
      if (countryFallback) {
        paisId = mapaPaises[normalizar(countryFallback.name)] ?? mapaPaises[normalizar(countryFallback.id)];
      }
    }

    if (!servicoCode) {
      return NextResponse.json(
        { error: `Serviço '${servico}' não suportado no momento.` },
        { status: 400 }
      );
    }

    if (paisId === undefined) {
      return NextResponse.json(
        { error: `País '${pais}' não suportado no momento.` },
        { status: 400 }
      );
    }

    // 4. Comprar na HeroSMS
    let numeroVirtual = '';
    let activationId = null;

    try {
      const heroData = await HeroSMS.getNumber(servicoCode, paisId);
      numeroVirtual = heroData.phoneNumber;
      activationId = heroData.activationId;
    } catch (error) {
      const mensagemErro = error instanceof Error ? error.message : String(error);
      return NextResponse.json({ error: `Erro no fornecedor: ${mensagemErro}` }, { status: 500 });
    }

    // 4.1 Validar se o número pertence realmente ao país selecionado (evita WhatsApp inválido / país errado)
    const countryInfo = countries.find(
      (c) =>
        normalizar(c.name) === paisKey ||
        normalizar(c.id) === normalizar(String(paisIdBody || '')) ||
        apenasDigitos(c.code) === apenasDigitos(String(paisCode || ''))
    );

    if (countryInfo) {
      const codeEsperado = apenasDigitos(countryInfo.code); // ex: 27, 55, 258, 1264
      const numeroDigitos = apenasDigitos(numeroVirtual);
      if (codeEsperado && !numeroDigitos.startsWith(codeEsperado)) {
        await tentarCancelarHeroSMS(activationId);
        return NextResponse.json(
          {
            error: `O fornecedor devolveu um número fora do país selecionado (${countryInfo.name}). O saldo não foi cobrado.`,
          },
          { status: 502 }
        );
      }
    }

    // 5. Debitar saldo com proteção contra concorrência
    const novoSaldo = saldoAtual - valorCompra;
    const { data: perfilAtualizado, error: saldoError } = await supabaseAdmin
      .from('profiles')
      .update({ saldo: novoSaldo })
      .eq('id', userId)
      .eq('saldo', profile.saldo)
      .select('saldo')
      .single();

    if (saldoError || !perfilAtualizado) {
      await tentarCancelarHeroSMS(activationId);
      return NextResponse.json(
        { error: 'O saldo foi alterado entretanto. Tente novamente.' },
        { status: 409 }
      );
    }

    // 6. Criar pedido (mantendo exatamente as colunas existentes)
    const { data: pedido, error: pedidoError } = await supabaseAdmin
      .from('orders')
      .insert({
        user_id: userId,
        numero: numeroVirtual,
        status: 'Aguardando',
        sms_otp: 'Pendente',
        pais: pais,
        servico: servico,
        valor: valorCompra,
        provider_order_id: activationId,
        provider_name: 'herosms',
        is_custom: !!isCustom,
      })
      .select()
      .single();

    if (pedidoError) {
      console.error('ERRO CRÍTICO AO GUARDAR PEDIDO. A DEVOLVER SALDO:', pedidoError);
      await tentarCancelarHeroSMS(activationId);
      await supabaseAdmin.from('profiles').update({ saldo: saldoAtual }).eq('id', userId);
      return NextResponse.json(
        {
          error: 'Ocorreu um erro interno ao registar o seu pedido. O seu saldo foi devolvido e o número não foi cobrado.',
        },
        { status: 500 }
      );
    }

    // 7. Registar Transação
    const { error: txError } = await supabaseAdmin.from('transactions').insert({
      user_id: userId,
      tipo: 'Compra',
      valor: -valorCompra,
      metodo: servico,
      status: 'Aprovado',
      data_criacao: new Date().toISOString(),
    });
    if (txError) console.error('ERRO transação compra:', txError);

    const numeroFormatado = numeroVirtual.startsWith('+') ? numeroVirtual : `+${numeroVirtual}`;

    return NextResponse.json({
      sucesso: true,
      mensagem: 'Número real obtido via HeroSMS!',
      pedido,
      numero: numeroVirtual,
      numeroFormatado,
      ddd: ddd || null,
      tipoNumero: tipoNumero || (isCustom ? 'vip' : 'normal'),
      novoSaldo,
    });
  } catch (error) {
    console.error(error);
    const mensagemErro = error instanceof Error ? error.message : 'Erro interno do servidor.';
    return NextResponse.json({ error: mensagemErro }, { status: 500 });
  }
}