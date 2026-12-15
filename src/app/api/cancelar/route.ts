// src/app/api/cancelar/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { HeroSMS } from '@/lib/hero-sms';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const orderId = body.pedidoId || body.orderId;
    const { userId } = body;

    if (!orderId || !userId) {
      return NextResponse.json({ error: 'Dados incompletos.' }, { status: 400 });
    }

    // 1. Procurar o pedido (com verificação de dono)
    const { data: pedido, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .eq('user_id', userId)
      .single();

    if (error || !pedido) {
      return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
    }

    // 2. Só pode cancelar pedidos 'Aguardando'
    if (pedido.status !== 'Aguardando') {
      return NextResponse.json({ error: `Este pedido já está '${pedido.status}' e não pode ser cancelado.` }, { status: 400 });
    }

    // 3. Cancelar na HeroSMS (recuperar dinheiro do fornecedor)
    if (pedido.provider_order_id) {
      try {
        await HeroSMS.cancelNumber(pedido.provider_order_id);
        console.log(`Ativação ${pedido.provider_order_id} cancelada na HeroSMS.`);
      } catch (cancelError) {
        console.error('Aviso: falha ao cancelar na HeroSMS (continua reembolso):', cancelError);
      }
    }

    // 4. Devolver saldo — 🐛 usando o valor da BD, NÃO do body
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('saldo')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      console.error('ERRO profile:', profileError);
      return NextResponse.json({ error: 'Utilizador não encontrado.' }, { status: 404 });
    }

    const saldoAtual = parseFloat(profile.saldo) || 0;
    const valorReembolso = parseFloat(pedido.valor) || 0;

    if (valorReembolso <= 0) {
      console.error(`Valor inválido no pedido ${orderId}: ${pedido.valor}`);
      return NextResponse.json({ error: 'Valor do pedido inválido para reembolso.' }, { status: 400 });
    }

    const { error: updateSaldoError } = await supabaseAdmin
      .from('profiles')
      .update({ saldo: saldoAtual + valorReembolso })
      .eq('id', userId);

    if (updateSaldoError) {
      console.error('ERRO AO DEVOLVER SALDO:', updateSaldoError);
      return NextResponse.json({ error: `Falha ao devolver saldo: ${updateSaldoError.message}` }, { status: 500 });
    }

    // 5. Atualizar status do pedido
    await supabaseAdmin
      .from('orders')
      .update({ status: 'Cancelado', sms_otp: 'Cancelado' })
      .eq('id', orderId);

    // 6. Registar transação de reembolso (com data_criacao)
    const { error: txError } = await supabaseAdmin.from('transactions').insert({
      user_id: userId,
      tipo: 'Reembolso',
      valor: valorReembolso,
      metodo: pedido.servico || 'Sistema',
      status: 'Aprovado',
      data_criacao: new Date().toISOString()
    });
    if (txError) console.error('ERRO transação reembolso:', txError);

    return NextResponse.json({
      success: true,
      mensagem: `Pedido cancelado! ${valorReembolso.toFixed(2)} devolvidos.`,
      novoSaldo: saldoAtual + valorReembolso
    });

  } catch (error) {
    console.error('Erro ao processar cancelamento:', error);
    return NextResponse.json({ error: 'Erro interno ao processar o cancelamento.' }, { status: 500 });
  }
}