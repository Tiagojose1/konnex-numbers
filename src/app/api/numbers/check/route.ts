// src/app/api/numbers/check/route.ts
import { NextResponse } from 'next/server';
import { NumbersService } from '@/services/numbers.service';

export async function POST(req: Request) {
  try {
    const { rentalId } = await req.json();
    
    // Vai à HeroSMS ver se o SMS já chegou
    const smsData = await NumbersService.checkSmsStatus(rentalId);

    return NextResponse.json({ success: true, ...smsData });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}