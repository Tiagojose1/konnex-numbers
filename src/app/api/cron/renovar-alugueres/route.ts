// src/app/api/cron/renovar-alugueres/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { VirtualSMS, RentalDuration } from '@/lib/virtualsms';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const daquiADoisDias = new Date();
    daquiADoisDias.setDate(daquiADoisDias.getDate() + 2);

    const { data: expirando } = await supabaseAdmin
      .from('rentals')
      .select('*')
      .eq('status', 'active')
      .eq('auto_renew', true)
      .lt('expires_at', daquiADoisDias.toISOString());

    if (!expirando || expirando.length === 0) {
      return NextResponse.json({ mensagem: 'Nenhum aluguer a expirar.', renovados: 0 });
    }

    let renovados = 0;

    for (const rental of expirando) {
      const { data: profile } = await supabaseAdmin.from('profiles').select('saldo').eq('id', rental.user_id).single();
      const saldoAtual = parseFloat(profile?.saldo) || 0;
      const precoRenovacao = parseFloat(rental.price_paid_usd) || 0;

      const rentalExternalId = rental.provider_order_id || rental.activation_id;

      if (!rentalExternalId) {
        console.error(`Rental ${rental.id} sem provider_order_id/activation_id. A ignorar.`);
        continue;
      }

      if (saldoAtual >= precoRenovacao) {
        try {
          const durationHours = (Number(rental.plan_days) * 24) as RentalDuration;
          await VirtualSMS.extendRental(rentalExternalId, durationHours);

          await supabaseAdmin.from('profiles').update({ saldo: saldoAtual - precoRenovacao }).eq('id', rental.user_id);

          const novaData = new Date(rental.expires_at);
          novaData.setDate(novaData.getDate() + rental.plan_days);

          await supabaseAdmin.from('rentals').update({ expires_at: novaData.toISOString() }).eq('id', rental.id);

          // Transação (com data_criacao)
          const { error: txErr } = await supabaseAdmin.from('transactions').insert({
            user_id: rental.user_id,
            tipo: 'Renovação Automática',
            valor: -precoRenovacao,
            metodo: rental.service,
            status: 'Aprovado',
            data_criacao: new Date().toISOString()
          });
          if (txErr) console.error('ERRO transação renovação:', txErr);

          renovados++;
        } catch (error) {
          console.error(`Erro ao renovar número ${rental.phone_number}:`, error);
        }
      } else {
        await supabaseAdmin.from('rentals').update({ status: 'expired' }).eq('id', rental.id);
        await supabaseAdmin.from('notifications').insert({
          user_id: rental.user_id,
          title: 'Número Expirado',
          message: `O seu número ${rental.phone_number} expirou por falta de saldo para renovação automática.`,
          is_read: false
        });
      }
    }

    return NextResponse.json({ mensagem: 'Processo concluído.', renovados });
  } catch (error) {
    console.error('Erro no cron:', error);
    return NextResponse.json({ error: 'Erro no cron' }, { status: 500 });
  }
}