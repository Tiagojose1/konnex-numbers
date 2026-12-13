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
    // Aceita tanto 'pedidoId' como 'orderId' para não quebrar o teu frontend atual
    const body = await request.json();
    const orderId = body.pedidoId || body.orderId;
    const { userId } = body;

    if (!orderId || !userId) {
      return NextResponse.json({ error: 'Dados incompletos.' }, { status: 400 });
    }

    // 1. Procurar o pedido
    const { data: pedido, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .eq('user_id', userId)
      .single();

    if (error || !pedido) {
      return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });
    }

    // 2. Verificar se já foi reembolsado ou concluído
    if (pedido.status === 'Reembolsado' || pedido.status === 'Cancelado') {
      return NextResponse.json({ error: 'Este pedido já foi cancelado/reembolsado.' }, { status: 400 });
    }
    if (pedido.status === 'Concluído') {
      return NextResponse.json({ error: 'Não é possível cancelar um pedido que já recebeu o SMS.' }, { status: 400 });
    }

    // 3. CANCELAR NA HEROSMS (A parte mais importante!)
    if (pedido.provider_order_id) {
      try {
        await HeroSMS.cancelNumber(pedido.provider_order_id);
        console.log(`Ativação ${pedido.provider_order_id} cancelada na HeroSMS com sucesso.`);
      } catch (cancelError) {
        // Se a HeroSMS disser que já expirou, nós continuamos e reembolsamos o utilizador na mesma
        console.error('Aviso: Não foi possível cancelar na HeroSMS (talvez já tenha expirado):', cancelError);
      }
    }

    // 4. Devolver o saldo ao utilizador (Seguro e blindado)
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('saldo')
      .eq('id', userId)
      .single();

    if (!profile) {
      return NextResponse.json({ error: 'Utilizador não encontrado.' }, { status: 404 });
    }

    const saldoAtual = parseFloat(profile.saldo) || 0;
    const valorReembolso = parseFloat(pedido.valor) || 0;
    const novoSaldo = saldoAtual + valorReembolso;

    await supabaseAdmin
      .from('profiles')
      .update({ saldo: novoSaldo })
      .eq('id', userId);

    // 5. Atualizar o status do pedido
    await supabaseAdmin
      .from('orders')
      .update({ status: 'Cancelado', sms_otp: 'Cancelado' })
      .eq('id', orderId);

    // 6. Registar o reembolso no histórico
    await supabaseAdmin.from('transactions').insert({
      user_id: userId, 
      tipo: 'Reembolso', 
      valor: valorReembolso, 
      metodo: pedido.servico || 'Sistema', 
      status: 'Aprovado'
    });

    return NextResponse.json({ 
      success: true, 
      mensagem: `Pedido cancelado! ${valorReembolso.toFixed(2)} devolvidos.`,
      novoSaldo: novoSaldo 
    });

  } catch (error) {
    console.error('Erro ao processar cancelamento:', error);
    return NextResponse.json({ error: 'Erro interno ao processar o cancelamento.' }, { status: 500 });
  }
}