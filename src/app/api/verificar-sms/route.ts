// src/app/api/verificar-sms/route.ts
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
    const orderId = body.orderId || body.pedidoId;
    const { userId } = body;

    if (!orderId || !userId) {
      return NextResponse.json({ error: 'Dados incompletos.' }, { status: 400 });
    }

    const { data: pedido, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .eq('user_id', userId)
      .single();

    if (error || !pedido) {
      return NextResponse.json({ error: 'Pedido não encontrado ou acesso negado.' }, { status: 404 });
    }

    if (pedido.status !== 'Aguardando' || (pedido.sms_otp && pedido.sms_otp !== 'Pendente')) {
      return NextResponse.json({
        success: true,
        codigo: pedido.sms_otp === 'Pendente' ? null : pedido.sms_otp,
        status: pedido.status
      });
    }

    if (!pedido.provider_order_id) {
      return NextResponse.json({ error: 'ID de ativação inválido.' }, { status: 400 });
    }

    // Verificação de tempo — reembolso automático após 15 minutos
    const dataCriacao = new Date(pedido.data_criacao).getTime();
    const agora = new Date().getTime();
    const minutosPassados = (agora - dataCriacao) / 1000 / 60;

    if (minutosPassados > 15) {
      console.log(`Pedido ${orderId} expirou (15 min). A processar reembolso automático...`);

      try {
        await HeroSMS.cancelNumber(pedido.provider_order_id);
      } catch (e) {
        console.error('Erro ao cancelar na HeroSMS (pode já ter expirado lá):', e);
      }

      // Devolver saldo ao utilizador
      const { data: profile } = await supabaseAdmin.from('profiles').select('saldo').eq('id', userId).single();
      if (profile) {
        const saldoAtual = parseFloat(profile.saldo) || 0;
        const valorReembolso = parseFloat(pedido.valor) || 0;

        const { error: updErr } = await supabaseAdmin.from('profiles')
          .update({ saldo: saldoAtual + valorReembolso })
          .eq('id', userId);
        if (updErr) console.error('ERRO ao devolver saldo (auto):', updErr);
      }

      // Transação (com data_criacao)
      const { error: txErr } = await supabaseAdmin.from('transactions').insert({
        user_id: userId,
        tipo: 'Reembolso',
        valor: pedido.valor,
        metodo: pedido.servico,
        status: 'Aprovado',
        data_criacao: new Date().toISOString()
      });
      if (txErr) console.error('ERRO transação reembolso (auto):', txErr);

      await supabaseAdmin.from('orders')
        .update({ status: 'Reembolsado', sms_otp: 'Tempo Esgotado' })
        .eq('id', orderId);

      return NextResponse.json({ success: false, status: 'Reembolsado', message: 'O tempo expirou. O seu saldo foi devolvido.' });
    }

    // Ainda dentro do tempo — verifica na HeroSMS
    const smsData = await HeroSMS.getSmsCode(pedido.provider_order_id);

    if (smsData.status === 'OK' && smsData.smsCode) {
      await supabaseAdmin.from('orders')
        .update({
          sms_otp: smsData.smsCode,
          status: 'Concluído',
          codigo_recebido: smsData.smsCode
        })
        .eq('id', orderId);

      try {
        await HeroSMS.finishActivation(pedido.provider_order_id);
      } catch (e) {
        console.error('Erro ao finalizar ativação na HeroSMS:', e);
      }

      return NextResponse.json({ success: true, codigo: smsData.smsCode, status: 'Recebido' });
    }

    return NextResponse.json({ success: false, codigo: null, status: 'Aguardando', message: 'O SMS ainda não chegou.' });

  } catch (error) {
    console.error('Erro ao verificar SMS:', error);
    return NextResponse.json({ error: 'Erro interno ao verificar o SMS.' }, { status: 500 });
  }
}