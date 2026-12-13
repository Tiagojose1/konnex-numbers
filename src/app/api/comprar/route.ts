// src/app/api/comprar/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { HeroSMS } from '@/lib/hero-sms';
import { mapaServicos, mapaPaises } from '@/data/hero-sms-mappings'; // 🆕 Importa os dicionários completos

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// 🆕 Função para remover acentos e deixar tudo minúsculo (Evita erros de digitação)
function normalizar(texto: string) {
  if (!texto) return '';
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

export async function POST(request: Request) {
  try {
    const { userId, servico, pais, preco } = await request.json();

    // 1. Rate Limiting
    const umMinutoAtras = new Date(Date.now() - 60000).toISOString();
    const { data: ultimoPedido } = await supabaseAdmin
      .from('orders').select('id').eq('user_id', userId).gte('data_criacao', umMinutoAtras).limit(1);

    if (ultimoPedido && ultimoPedido.length > 0) {
      return NextResponse.json({ error: 'Aguarde 1 minuto antes de fazer uma nova compra.' }, { status: 429 });
    }

    // 2. Verificar Saldo
    const { data: profile } = await supabaseAdmin.from('profiles').select('saldo').eq('id', userId).single();
    if (!profile) return NextResponse.json({ error: 'Utilizador não encontrado.' }, { status: 404 });

    const saldoAtual = parseFloat(profile.saldo) || 0;
    const valorCompra = parseFloat(preco) || 0;

    if (saldoAtual < valorCompra) {
      return NextResponse.json({ error: 'Saldo insuficiente.' }, { status: 400 });
    }

    // 3. TRADUZIR NOMES PARA CÓDIGOS DA HEROSMS (Usando a função normalizar)
    const servicoKey = normalizar(servico);
    const paisKey = normalizar(pais);

    const servicoCode = mapaServicos[servicoKey];
    const paisId = mapaPaises[paisKey];

    if (!servicoCode) {
      return NextResponse.json({ error: `Serviço '${servico}' não suportado no momento.` }, { status: 400 });
    }
    if (paisId === undefined) { // ID 0 é válido, por isso testamos undefined
      return NextResponse.json({ error: `País '${pais}' não suportado no momento.` }, { status: 400 });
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

    // 5. Só debita o saldo DEPOIS de ter o número em mãos
    const novoSaldo = saldoAtual - valorCompra;
    await supabaseAdmin.from('profiles').update({ saldo: novoSaldo }).eq('id', userId);

    // 6. Criar Pedido na Base de Dados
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
        provider_name: 'herosms'
      })
      .select().single();

    // 🆕 SE DER ERRO AO GUARDAR, DEVOLVE O DINHEIRO (Segurança Máxima)
    if (pedidoError) {
      console.error('ERRO CRÍTICO AO GUARDAR PEDIDO. A DEVOLVER SALDO:', pedidoError);
      
      // Devolve o dinheiro porque o pedido não ficou registado
      await supabaseAdmin.from('profiles').update({ saldo: saldoAtual }).eq('id', userId);
      
      return NextResponse.json({ 
        error: 'Ocorreu um erro interno ao registar o seu pedido. O seu saldo foi devolvido e o número não foi cobrado.' 
      }, { status: 500 });
    }

    // 7. Registar Transação
    await supabaseAdmin.from('transactions').insert({
      user_id: userId, tipo: 'Compra', valor: -valorCompra, metodo: servico, status: 'Aprovado'
    });

    return NextResponse.json({ sucesso: true, mensagem: 'Número real obtido via HeroSMS!', pedido, novoSaldo });

  } catch (error) {
    console.error(error);
    const mensagemErro = error instanceof Error ? error.message : 'Erro interno do servidor.';
    return NextResponse.json({ error: mensagemErro }, { status: 500 });
  }
}