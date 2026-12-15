// src/lib/virtualsms.ts
// Base: https://virtualsms.io/api/v1
// Auth: header x-api-key

const API_KEY = process.env.VIRTUALSMS_API_KEY?.trim();
const BASE_URL = (process.env.VIRTUALSMS_API_URL || 'https://virtualsms.io/api/v1').replace(/\/+$/, '');

export type RentalDuration = 24 | 72 | 168 | 336 | 720 | 2160; // horas (API usa horas)

interface VirtualSmsRental {
  rental_id?: string | number;
  id?: string | number;
  phone_number?: string;
  phone?: string;
  cost?: number;
  price?: number;
  status?: string;
  expires_at?: string;
  expiry?: string;
}

async function callVirtualSms<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  if (!API_KEY) throw new Error('VIRTUALSMS_API_KEY não está configurada.');

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      'x-api-key': API_KEY,
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'KonnexNumbers/1.0',
      ...options.headers,
    },
    cache: 'no-store',
  });

  const raw = await response.text();
  let data: any = {};
  if (raw) {
    try { data = JSON.parse(raw); } catch {
      throw new Error(`Resposta inválida da VirtualSMS: ${raw.slice(0, 200)}`);
    }
  }

  if (!response.ok) {
    const msg = data?.message || data?.error || data?.details || `HTTP ${response.status}`;
    throw new Error(msg);
  }

  return data;
}

export const VirtualSMS = {
  /**
   * Cria um aluguer de número permanente.
   * A API usa horas: 24h (1 dia), 168h (7 dias), 720h (30 dias), 2160h (90 dias).
   */
  async createRental(service: string, countryISO: string, durationHours: RentalDuration) {
    const payload = {
      service,
      country: countryISO,
      rental_type: 'full',   // 'full' = acesso total, qualquer serviço
      duration_hours: durationHours,
      auto_renew: true,
    };

    const data = await callVirtualSms<{ rental?: VirtualSmsRental } & VirtualSmsRental>(
      '/rentals',
      { method: 'POST', body: JSON.stringify(payload) }
    );

    const rental = data.rental || data;
    const id = rental.rental_id ?? rental.id;
    const phone = rental.phone_number ?? rental.phone;

    if (!id || !phone) throw new Error('VirtualSMS não devolveu o número ou ID do aluguer.');

    return {
      activationId: String(id),
      phoneNumber: String(phone),
      cost: Number(rental.cost ?? rental.price ?? 0),
      expiresAt: rental.expires_at ?? rental.expiry ?? null,
      status: rental.status ?? 'active',
      type: 'rental' as const,
    };
  },

  async extendRental(rentalId: string, durationHours: RentalDuration) {
    return await callVirtualSms(
      `/rentals/${encodeURIComponent(rentalId)}/extend`,
      { method: 'POST', body: JSON.stringify({ duration_hours: durationHours }) }
    );
  },

  async cancelRental(rentalId: string) {
    return await callVirtualSms(`/rentals/${encodeURIComponent(rentalId)}`, {
      method: 'DELETE',
    });
  },

  async getRental(rentalId: string) {
    return await callVirtualSms(`/rentals/${encodeURIComponent(rentalId)}`);
  },

  async getSmsCode(rentalId: string) {
    const data = await callVirtualSms<any>(
      `/rentals/${encodeURIComponent(rentalId)}/sms/last`
    );
    const sms = data?.data || data;
    if (sms?.code || sms?.sms_code) {
      return { smsCode: sms.code || sms.sms_code, smsText: sms.text || null, status: 'OK' };
    }
    return { smsCode: null, smsText: null, status: 'WAITING' };
  },

  async getBalance() {
    const data = await callVirtualSms<{ balance?: number }>('/customer/balance');
    return Number(data?.balance ?? data?.data?.balance ?? 0);
  },
};