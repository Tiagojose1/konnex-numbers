// src/app/api/cron/renovar-alugueres/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { HeroSMS, RentDuration } from '@/lib/hero-sms';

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
    // 2. Procura números que expiram nos próximos 2 dias e têm auto_renovação ativa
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
      // 3. Verificar saldo do cliente
      const { data: profile } = await supabaseAdmin.from('profiles').select('saldo').eq('id', rental.user_id).single();
      const saldoAtual = parseFloat(profile?.saldo) || 0;
      const precoRenovacao = parseFloat(rental.price_paid_usd) || 0;

      if (saldoAtual >= precoRenovacao) {
        try {
          // 4. CHAMAR A HEROSMS PARA RENOVAR
          // Converte os dias do plano para horas (ex: 7 dias = 168h)
          const duracaoHoras = (rental.plan_days * 24) as RentDuration;
          
          if (rental.activation_id) {
            await HeroSMS.prolongNumber(rental.activation_id, duracaoHoras);
          }

          // 5. Deduzir saldo ao cliente
          await supabaseAdmin.from('profiles').update({ saldo: saldoAtual - precoRenovacao }).eq('id', rental.user_id);

          // 6. Atualizar a data de expiração no banco de dados
          const novaData = new Date(rental.expires_at);
          novaData.setDate(novaData.getDate() + rental.plan_days);

          await supabaseAdmin.from('rentals').update({ expires_at: novaData.toISOString() }).eq('id', rental.id);
          
          // 7. Registar a transação
          await supabaseAdmin.from('transactions').insert({
            user_id: rental.user_id, tipo: 'Renovação Automática', valor: -precoRenovacao, metodo: rental.service, status: 'Aprovado'
          });

          renovados++;
        } catch (error) {
          console.error(`Erro ao renovar número ${rental.phone_number}:`, error);
        }
      } else {
        // 8. Se não tiver saldo -> Marca como expirado e avisa o cliente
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