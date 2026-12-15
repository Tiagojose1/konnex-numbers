// src/lib/virtualsms.ts
// ==========================================
// INTEGRAÇÃO COM A API DA VIRTUALSMS
// Base: https://virtualsms.io/api/v1
// Auth: header x-api-key
// Usada APENAS para Números Permanentes
// ==========================================

const API_KEY = process.env.VIRTUALSMS_API_KEY?.trim();
const BASE_URL = (process.env.VIRTUALSMS_API_URL || 'https://virtualsms.io/api/v1').replace(/\/+$/, '');

// A API usa horas: 24h (1 dia), 168h (7 dias), 720h (30 dias), 2160h (90 dias)
export type RentalDuration = 24 | 72 | 168 | 336 | 720 | 2160;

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
  if (!API_KEY) {
    throw new Error('VIRTUALSMS_API_KEY não está configurada no ambiente.');
  }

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

  if (response.status === 204) {
    if (!response.ok) throw new Error(`VirtualSMS HTTP ${response.status}`);
    return {} as T;
  }

  const raw = await response.text();
  let data: any = {};

  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(`Resposta inválida da VirtualSMS: ${raw.slice(0, 200)}`);
    }
  }

  if (!response.ok) {
    const errorMessage =
      data?.details || data?.message || data?.title || data?.error ||
      `Erro VirtualSMS HTTP ${response.status}`;
    throw new Error(errorMessage);
  }

  return data as T;
}

function normalizeRental(rental: VirtualSmsRental | undefined): VirtualSmsRental {
  if (!rental || (!rental.id && !rental.rental_id)) {
    throw new Error('Resposta inválida da VirtualSMS: ID do aluguer não encontrado.');
  }
  return rental;
}

export const VirtualSMS = {
  /**
   * Cria um aluguer de número permanente.
   * @param service Código do serviço (ex: 'wa' para WhatsApp)
   * @param countryISO Código ISO do país (ex: 'MZ', 'BR', 'PT')
   * @param durationHours Duração em horas (168 = 7 dias, 720 = 30 dias, 2160 = 90 dias)
   */
  async createRental(
    service: string,
    countryISO: string,
    durationHours: RentalDuration
  ) {
    const payload = {
      service,
      country: countryISO,
      rental_type: 'full',
      duration_hours: durationHours,
      auto_renew: true,
    };

    const data = await callVirtualSms<any>('/rentals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const rental = normalizeRental(data?.rental || data?.data || data);

    const phoneNumber = rental.phone_number || rental.phone || '';
    const cost = Number(rental.cost ?? rental.price ?? 0);

    if (!phoneNumber) {
      throw new Error('A VirtualSMS não devolveu o número de telefone.');
    }

    return {
      activationId: String(rental.rental_id ?? rental.id),
      phoneNumber: String(phoneNumber),
      cost,
      expiresAt: rental.expires_at || rental.expiry || null,
      status: rental.status || 'active',
      type: 'rental' as const,
    };
  },

  /**
   * Estende um aluguer existente.
   */
  async extendRental(rentalId: string, durationHours: RentalDuration) {
    return await callVirtualSms(
      `/rentals/${encodeURIComponent(rentalId)}/extend`,
      {
        method: 'POST',
        body: JSON.stringify({ duration_hours: durationHours }),
      }
    );
  },

  /**
   * Cancela um aluguer.
   */
  async cancelRental(rentalId: string) {
    return await callVirtualSms(
      `/rentals/${encodeURIComponent(rentalId)}`,
      { method: 'DELETE' }
    );
  },

  /**
   * Obtém os detalhes de um aluguer.
   */
  async getRental(rentalId: string) {
    return await callVirtualSms(`/rentals/${encodeURIComponent(rentalId)}`);
  },

  /**
   * Consulta o último SMS recebido num aluguer.
   */
  async getSmsCode(rentalId: string) {
    const data = await callVirtualSms<any>(
      `/rentals/${encodeURIComponent(rentalId)}/sms/last`
    );

    const sms = data?.data || data;

    if (sms?.code || sms?.sms_code) {
      return {
        smsCode: sms.code || sms.sms_code,
        smsText: sms.text || sms.sms_text || null,
        status: 'OK',
      };
    }

    return { smsCode: null, smsText: null, status: 'WAITING' };
  },

  /**
   * Obtém o saldo da conta VirtualSMS.
   * O endpoint devolve: { balance: number, success: boolean }
   */
  async getBalance() {
    const data = await callVirtualSms<{ balance?: number; success?: boolean }>('/customer/balance');
    return Number(data?.balance ?? 0);
  },
};

// Alias para compatibilidade com sms-provider.ts (que importa VirtualSMSProvider)
export const VirtualSMSProvider = VirtualSMS;