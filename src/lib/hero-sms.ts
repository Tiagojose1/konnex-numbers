// src/lib/hero-sms.ts

// ✅ A MÁGICA ESTÁ AQUI: O .trim() remove espaços ou quebras de linha invisíveis do .env
const API_KEY = process.env.SMSHERO_API_KEY?.trim(); 

const BASE_URL = (process.env.SMSHERO_API_URL || 'https://hero-sms.com/api/v1').replace(/\/+$/, '');

type VerificationType = 'sms' | 'call';
export type RentDuration = 24 | 72 | 168 | 336 | 720 | 1440 | 2160 | 4320;

interface HeroActivation {
  id: string | number;
  phone: string | number;
  price?: number;
  status?: number;
  expiredAt?: string;
  createdAt?: string;
  otpLast?: {
    smsCode?: string;
    smsText?: string;
    receivedAt?: string;
  } | null;
}

interface HeroApiResponse<T> {
  data: T;
  message?: string;
  title?: string;
  details?: string;
  error?: string;
}

async function callHeroSmsApi<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<HeroApiResponse<T> | null> {
  if (!API_KEY) {
    throw new Error('SMSHERO_API_KEY não está configurada no ambiente.');
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `ApiKey ${API_KEY}`, // Formato correto confirmado na documentação
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'KonnexNumbers/1.0',
      ...options.headers,
    },
    cache: 'no-store',
  });

  if (response.status === 204) {
    if (!response.ok) throw new Error(`HeroSMS HTTP ${response.status}`);
    return null;
  }

  const raw = await response.text();
  let data: any = {};

  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(`Resposta inválida do HeroSMS: ${raw.slice(0, 200)}`);
    }
  }

  if (!response.ok) {
    const errorMessage =
      data?.details ||
      data?.message ||
      data?.title ||
      data?.error ||
      `Erro HeroSMS HTTP ${response.status}`;
    throw new Error(errorMessage);
  }

  return data;
}

function normalizeActivation(
  response: HeroApiResponse<HeroActivation[] | HeroActivation> | null
): HeroActivation {
  const result = response?.data;
  const activation = Array.isArray(result) ? result[0] : result;

  if (!activation || !activation.id || !activation.phone) {
    throw new Error('Resposta inválida do HeroSMS: ativação ou número não encontrado.');
  }
  return activation;
}

export const HeroSMS = {
  /**
   * ✅ NOVO: Obtém o saldo. Usa a API legada para garantir compatibilidade e testar a chave.
   */
  async getBalance() {
    if (!API_KEY) throw new Error('SMSHERO_API_KEY não configurada.');
    
    // A API v1 não tem endpoint de saldo documentado, usamos a compatibilidade com SMS-Activate
    const response = await fetch(`https://hero-sms.com/stubs/handler_api.php?api_key=${API_KEY}&action=getBalance`);
    const text = await response.text();
    
    if (text.startsWith('ACCESS_BALANCE:')) {
      return parseFloat(text.split(':')[1]);
    }
    throw new Error(`Erro ao buscar saldo: ${text}`);
  },

  /**
   * Compra um número para uma ativação descartável (SMS rápido).
   */
  async getNumber(
    service: string,
    country: string | number,
    options: { maxPrice?: number; operator?: string; verificationType?: VerificationType } = {}
  ) {
    const payload: Record<string, any> = {
      service,
      country: Number(country),
      amount: 1,
      verificationType: options.verificationType || 'sms',
    };

    if (options.maxPrice !== undefined) payload.maxPrice = options.maxPrice;
    if (options.operator) payload.operator = options.operator;

    const response = await callHeroSmsApi<HeroActivation[]>('/activations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const activation = normalizeActivation(response);

    return {
      activationId: String(activation.id),
      phoneNumber: String(activation.phone),
      cost: Number(activation.price || 0),
      expiresAt: activation.expiredAt || null,
      status: activation.status,
      type: 'disposable',
    };
  },

  /**
   * Compra um número PERMANENTE (alugado por X horas).
   * 168 horas = 7 dias | 720 horas = 30 dias | 2160 horas = 90 dias
   */
  async rentNumber(
    service: string,
    country: string | number,
    duration: RentDuration,
    options: { maxPrice?: number; operator?: string } = {}
  ) {
    const allowedDurations: RentDuration[] = [24, 72, 168, 336, 720, 1440, 2160, 4320];

    if (!allowedDurations.includes(duration)) {
      throw new Error('Duração de aluguer não suportada pelo HeroSMS.');
    }

    const payload: Record<string, any> = {
      service,
      country: Number(country),
      amount: 1,
      duration,
      verificationType: 'sms',
    };

    if (options.maxPrice !== undefined) payload.maxPrice = options.maxPrice;
    if (options.operator) payload.operator = options.operator;

    const response = await callHeroSmsApi<HeroActivation[]>('/activations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const activation = normalizeActivation(response);

    return {
      activationId: String(activation.id),
      phoneNumber: String(activation.phone),
      cost: Number(activation.price || 0),
      expiresAt: activation.expiredAt || null,
      status: activation.status,
      duration,
      type: 'rental', // Permanente / Aluguer
    };
  },

  /**
   * Consulta o último SMS recebido.
   */
  async getSmsCode(activationId: string) {
    const response = await callHeroSmsApi<any>(
      `/activations/${encodeURIComponent(activationId)}/otp/last`
    );

    const result: any = response?.data;
    const sms = Array.isArray(result) ? result[0] : result;

    if (sms?.smsCode) {
      return {
        smsCode: sms.smsCode,
        smsText: sms.smsText || null,
        receivedAt: sms.receivedAt || null,
        status: 'OK',
      };
    }

    return { smsCode: null, smsText: null, receivedAt: null, status: 'WAITING' };
  },

  /**
   * Consulta os dados de uma ativação específica.
   */
  async getActivation(activationId: string) {
    return await callHeroSmsApi(`/activations?search=${encodeURIComponent(activationId)}`);
  },

  /**
   * Finaliza uma ativação com sucesso.
   */
  async finishActivation(activationId: string) {
    return await callHeroSmsApi(`/activations/${encodeURIComponent(activationId)}/finish`, {
      method: 'POST',
    });
  },

  /**
   * Cancela uma ativação quando elegível.
   */
  async cancelNumber(activationId: string) {
    return await callHeroSmsApi(`/activations/${encodeURIComponent(activationId)}`, {
      method: 'DELETE',
    });
  },

  /**
   * Consulta opções de extensão do aluguer.
   */
  async getProlongOptions(activationId: string) {
    return await callHeroSmsApi(`/activations/${encodeURIComponent(activationId)}/prolong/options`);
  },

  /**
   * Estende um aluguer existente (Renovação do Número Permanente).
   */
  async prolongNumber(activationId: string, duration: RentDuration) {
    const allowedDurations: RentDuration[] = [24, 72, 168, 336, 720, 1440, 2160, 4320];
    if (!allowedDurations.includes(duration)) {
      throw new Error('Duração de extensão não suportada.');
    }

    return await callHeroSmsApi(`/activations/${encodeURIComponent(activationId)}/prolong`, {
      method: 'POST',
      body: JSON.stringify({ duration }),
    });
  },

  /**
   * Consulta ofertas disponíveis por país e serviço.
   */
  async getOffers(
    verificationType: VerificationType = 'sms',
    services?: string[],
    countries?: number[]
  ) {
    const params = new URLSearchParams();
    if (services?.length) params.set('services', services.join(','));
    if (countries?.length) params.set('countries', countries.join(','));

    const query = params.toString();
    return await callHeroSmsApi(`/activations/offers/${verificationType}${query ? `?${query}` : ''}`);
  },
};