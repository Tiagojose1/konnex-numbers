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
    // 🆕 Aceita tanto 'orderId' como 'pedidoId' para não quebrar o frontend
    const body = await request.json();
    const orderId = body.orderId || body.pedidoId; 
    const { userId } = body;

    if (!orderId || !userId) {
      return NextResponse.json({ error: 'Dados incompletos.' }, { status: 400 });
    }

    // 1. BUSCAR O PEDIDO (Com proteção: Só o dono do pedido pode ver)
    const { data: pedido, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .eq('user_id', userId) // 🔒 Segurança: O pedido tem de ser deste utilizador
      .single();

    if (error || !pedido) {
      return NextResponse.json({ error: 'Pedido não encontrado ou acesso negado.' }, { status: 404 });
    }

    // Se já tiver o SMS, já foi cancelado, ou já expirou, devolve o estado logo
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

    // 🕒 VERIFICAÇÃO DE TEMPO (Reembolso Automático após 15 minutos)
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
        await supabaseAdmin.from('profiles')
          .update({ saldo: parseFloat(profile.saldo) + parseFloat(pedido.valor) })
          .eq('id', userId);
      }

      // Registar o reembolso no histórico
      await supabaseAdmin.from('transactions').insert({
        user_id: userId, tipo: 'Reembolso', valor: pedido.valor, metodo: pedido.servico, status: 'Aprovado'
      });

      // Atualizar pedido
      await supabaseAdmin.from('orders')
        .update({ status: 'Reembolsado', sms_otp: 'Tempo Esgotado' })
        .eq('id', orderId);

      return NextResponse.json({ success: false, status: 'Reembolsado', message: 'O tempo expirou. O seu saldo foi devolvido.' });
    }

    // 2. SE AINDA ESTIVER DENTRO DO TEMPO, VERIFICA NA HEROSMS
    const smsData = await HeroSMS.getSmsCode(pedido.provider_order_id);

    if (smsData.status === 'OK' && smsData.smsCode) {
      // O código chegou! Atualiza o pedido
      await supabaseAdmin.from('orders')
        .update({ 
          sms_otp: smsData.smsCode, 
          status: 'Concluído',
          codigo_recebido: smsData.smsCode // Atualiza a coluna antiga também por precaução
        })
        .eq('id', orderId);
        
      try { 
        await HeroSMS.finishActivation(pedido.provider_order_id); 
      } catch (e) {
        console.error('Erro ao finalizar ativação na HeroSMS:', e);
      }
      
      return NextResponse.json({ success: true, codigo: smsData.smsCode, status: 'Recebido' });
    }

    // Ainda a aguardar o SMS
    return NextResponse.json({ success: false, codigo: null, status: 'Aguardando', message: 'O SMS ainda não chegou.' });

  } catch (error) {
    console.error('Erro ao verificar SMS:', error);
    return NextResponse.json({ error: 'Erro interno ao verificar o SMS.' }, { status: 500 });
  }
}