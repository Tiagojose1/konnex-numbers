// src/app/api/rentals/sms/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const smsActivateKey = process.env.SMS_ACTIVATE_API_KEY?.trim();

export async function POST(request: Request) {
  try {
    const { rentalId } = await request.json();

    // 1. Buscar o aluguer na base de dados
    const { data: rental } = await supabaseAdmin.from('rentals').select('*').eq('id', rentalId).single();
    if (!rental) return NextResponse.json({ error: 'Aluguer não encontrado.' }, { status: 404 });

    // 2. Chamar a API da SMS-Activate para ver se há SMS novos
    // action=getRentStatus é usado para verificar o status do aluguer e SMS
    const res = await fetch(`https://api.sms-activate.org/stubs/handler_api.php?api_key=${smsActivateKey}&action=getRentStatus&id=${rental.provider_order_id}`);
    const data = await res.json();

    // A SMS-Activate devolve uma lista de SMS recebidos. 
    // Se houver SMS, devolvemos a lista.
    const mensagens = data.sms || []; 
    
    return NextResponse.json({ success: true, mensagens });
  } catch (error) {
    return NextResponse.json({ error: 'Erro ao verificar SMS.' }, { status: 500 });
  }
}