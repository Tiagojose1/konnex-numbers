// src/app/api/cron/verificar-pedidos/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { HeroSMS } from '@/lib/hero-sms';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(request: Request) {
  // 1. Segurança: Verifica se é o Vercel a chamar esta rota
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // 2. Procura pedidos que estão "Aguardando" há mais de 20 minutos
    const vinteMinutosAtras = new Date(Date.now() - 20 * 60000).toISOString();

    const { data: pedidosExpirados } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('status', 'Aguardando')
      .lt('data_criacao', vinteMinutosAtras);

    if (!pedidosExpirados || pedidosExpirados.length === 0) {
      return NextResponse.json({ mensagem: 'Nenhum pedido expirado.', reembolsados: 0 });
    }

    let reembolsados = 0;

    for (const pedido of pedidosExpirados) {
      // 3. Tentar cancelar na HeroSMS para recuperar o dinheiro do fornecedor
      if (pedido.provider_order_id) {
        try {
          await HeroSMS.cancelNumber(pedido.provider_order_id);
        } catch (e) {
          console.error(`Erro ao cancelar na HeroSMS o pedido ${pedido.id}:`, e);
        }
      }

      // 4. Devolver o saldo ao utilizador
      const { data: profile } = await supabaseAdmin.from('profiles').select('saldo').eq('id', pedido.user_id).single();
      if (profile) {
        await supabaseAdmin
          .from('profiles')
          .update({ saldo: parseFloat(profile.saldo) + parseFloat(pedido.valor) })
          .eq('id', pedido.user_id);
      }

      // 5. Atualizar o pedido na base de dados
      await supabaseAdmin
        .from('orders')
        .update({ status: 'Reembolsado', sms_otp: 'Tempo Esgotado' })
        .eq('id', pedido.id);

      // 6. Registar a transação de estorno
      await supabaseAdmin.from('transactions').insert({
        user_id: pedido.user_id, 
        tipo: 'Reembolso Automático', 
        valor: pedido.valor, 
        metodo: pedido.servico, 
        status: 'Aprovado'
      });

      reembolsados++;
    }

    return NextResponse.json({ mensagem: 'Processo concluído.', reembolsados });
  } catch (error) {
    console.error('Erro no cron de verificação:', error);
    return NextResponse.json({ error: 'Erro no cron' }, { status: 500 });
  }
}