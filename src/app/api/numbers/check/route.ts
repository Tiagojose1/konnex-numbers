// src/app/api/numbers/check/route.ts
import { NextResponse } from 'next/server';
import { NumbersService } from '@/services/numbers.service';

export async function POST(req: Request) {
  try {
    // 🆕 Agora extraímos também o userId
    const { rentalId, userId } = await req.json();

    if (!rentalId || !userId) {
      return NextResponse.json({ error: 'Dados incompletos (rentalId e userId são obrigatórios).' }, { status: 400 });
    }
    
    // 🆕 Passamos os dois argumentos que a função exige
    const smsData = await NumbersService.checkSmsStatus(rentalId, userId);

    return NextResponse.json({ success: true, ...smsData });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Erro interno' }, { status: 400 });
  }
}