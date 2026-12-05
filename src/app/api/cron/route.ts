// src/app/api/cron/renovar-alugueres/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const smsActivateKey = process.env.SMS_ACTIVATE_API_KEY?.trim();

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const hoje = new Date();
    const doisDiasAtras = new Date();
    doisDiasAtras.setDate(hoje.getDate() + 2); // Renova 2 dias antes de expirar

    // 1. Buscar alugueres a expirar
    const { data: expirando } = await supabaseAdmin
      .from('rentals')
      .select('*')
      .eq('status', 'active')
      .eq('auto_renew', true)
      .lt('expires_at', doisDiasAtras.toISOString());

    if (!expirando || expirando.length === 0) {
      return NextResponse.json({ mensagem: 'Nenhum aluguer a expirar.', renovados: 0 });
    }

    let renovados = 0;

    for (const rental of expirando) {
      // 2. Verificar saldo do cliente
      const { data: profile } = await supabaseAdmin.from('profiles').select('saldo').eq('id', rental.user_id).single();
      const saldoAtual = parseFloat(profile?.saldo) || 0;
      const precoRenovacao = rental.price_paid_usd; // Ex: 8.00

      if (saldoAtual >= precoRenovacao) {
        // 3. Chamar API para renovar (simulado)
        // const res = await fetch(`...action=prolongRent...`);
        
        // 4. Deduzir saldo
        await supabaseAdmin.from('profiles').update({ saldo: saldoAtual - precoRenovacao }).eq('id', rental.user_id);

        // 5. Atualizar data de expiração
        const novaData = new Date(rental.expires_at);
        novaData.setDate(novaData.getDate() + rental.plan_days);

        await supabaseAdmin.from('rentals').update({ expires_at: novaData.toISOString() }).eq('id', rental.id);
        await supabaseAdmin.from('transactions').insert({
          user_id: rental.user_id, tipo: 'Renovação', valor: -precoRenovacao, metodo: rental.service, status: 'Aprovado'
        });
        renovados++;
      } else {
        // Não tem saldo -> Expira e notifica
        await supabaseAdmin.from('rentals').update({ status: 'expired' }).eq('id', rental.id);
        await supabaseAdmin.from('notifications').insert({
          user_id: rental.user_id,
          title: 'Número Expirado',
          message: `O seu número ${rental.phone_number} expirou por falta de saldo.`,
          is_read: false
        });
      }
    }

    return NextResponse.json({ mensagem: 'Processo concluído.', renovados });
  } catch (error) {
    return NextResponse.json({ error: 'Erro no cron' }, { status: 500 });
  }
}