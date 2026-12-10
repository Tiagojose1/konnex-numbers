// src/app/api/esim/order/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { Database } from '@/types/supabase'; // Se tiver os tipos gerados

// Cliente Supabase com Service Role (para ignorar RLS ao debitar saldo)
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  try {
    const { userId, planId, price, destinationName, planLabel } = await req.json();

    if (!userId || !planId || !price) {
      return NextResponse.json({ error: 'Dados incompletos.' }, { status: 400 });
    }

    // 1. Verificar Saldo do Utilizador
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('saldo')
      .eq('id', userId)
      .single();

    if (profileError || !profile) throw new Error('Utilizador não encontrado.');

    if (profile.saldo < price) {
      return NextResponse.json({ error: 'Saldo insuficiente para comprar o eSIM.' }, { status: 400 });
    }

    // 2. Debitar Saldo
    const { error: updateError } = await supabaseAdmin
      .from('profiles')
      .update({ saldo: profile.saldo - price })
      .eq('id', userId);

    if (updateError) throw new Error('Erro ao debitar saldo.');

    // 3. Simular a geração do eSIM (Aqui ligarias a API real: Airalo, eSIM Access, etc)
    const uniqueSuffix = Date.now().toString().slice(-8);
    const iccid = `892580000000${uniqueSuffix}`;
    const qrCodeData = `LPA:1$esim.konnexnumbers.local$ACT-${uniqueSuffix}`;

    // 4. Registar o eSIM na conta do Utilizador
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // Padrão de 30 dias

    const { data: esimData, error: esimError } = await supabaseAdmin
      .from('user_esims')
      .insert({
        user_id: userId,
        destination_name: destinationName,
        plan_label: planLabel,
        iccid,
        qr_code_data: qrCodeData,
        status: 'ready_to_install',
        expires_at: expiresAt.toISOString()
      })
      .select()
      .single();

    if (esimError) throw new Error('Erro ao criar registo de eSIM.');

    // 5. Registar no Histórico Financeiro
    await supabaseAdmin.from('transactions').insert({
      user_id: userId,
      tipo: 'Compra de eSIM',
      metodo: 'Saldo Konnex',
      valor: -price, // Negativo porque é saída
      status: 'Aprovado'
    });

    return NextResponse.json({ 
      success: true, 
      esim: esimData,
      message: 'eSIM emitido com sucesso!' 
    });

  } catch (error: any) {
    console.error('Erro na compra do eSIM:', error);
    return NextResponse.json({ error: error.message || 'Erro interno.' }, { status: 500 });
  }
}