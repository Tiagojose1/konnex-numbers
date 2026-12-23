// src/lib/hero-sms.ts
import { countries } from '@/data/countries';
import {
  WHATSAPP_SERVICE_CODE,
  obterCodigoServico,
  obterPaisId,
} from '@/data/hero-sms-mappings';

const API_KEY = process.env.SMSHERO_API_KEY?.trim();
const BASE_URL = (process.env.SMSHERO_API_URL || 'https://hero-sms.com/api/v1').replace(/\/+$/, '');

type VerificationType = 'sms' | 'call';
export type RentDuration = 24 | 72 | 168 | 336 | 720 | 1440 | 2160 | 4320;

export interface HeroNumberOptions {
  maxPrice?: number;
  operator?: string;
  proxy?: string;
  verificationType?: VerificationType;
  duration?: RentDuration;
  ddd?: string;
  preferRealSim?: boolean;
}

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

class HeroSmsError extends Error {
  status?: number;
  details?: string;

  constructor(message: string, status?: number, details?: string) {
    super(message);
    this.name = 'HeroSmsError';
    this.status = status;
    this.details = details;
  }
}

async function callHeroSmsApi<T = any>(
  endpoint: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<HeroApiResponse<T> | null> {
  if (!API_KEY) {
    throw new Error('SMSHERO_API_KEY não está configurada no ambiente.');
  }

  const { timeoutMs = 20000, ...fetchOptions } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${BASE_URL}${endpoint}`, {
      ...fetchOptions,
      headers: {
        Authorization: `ApiKey ${API_KEY}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'KonnexNumbers/1.0',
        ...((fetchOptions.headers as Record<string, string>) || {}),
      },
      cache: 'no-store',
      signal: fetchOptions.signal ?? controller.signal,
    });

    if (response.status === 204) {
      if (!response.ok) throw new HeroSmsError(`HeroSMS HTTP ${response.status}`, response.status);
      return null;
    }

    const raw = await response.text();
    let data: any = {};

    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch {
        throw new HeroSmsError(`Resposta inválida do HeroSMS: ${raw.slice(0, 200)}`, response.status);
      }
    }

    if (!response.ok) {
      const errorMessage =
        data?.details ||
        data?.message ||
        data?.title ||
        data?.error ||
        `Erro HeroSMS HTTP ${response.status}`;
      throw new HeroSmsError(errorMessage, response.status, data?.details);
    }

    return data;
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new HeroSmsError('Timeout ao comunicar com o HeroSMS.', 408);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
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

function resolverServico(service: string): string {
  if (!service) throw new Error('Serviço não informado.');
  const mapped = obterCodigoServico(service);
  if (mapped) return mapped;
  const norm = String(service).trim().toLowerCase();
  if (/^[a-z0-9]{1,5}$/.test(norm)) return norm;
  throw new Error(`Serviço '${service}' não mapeado no HeroSMS.`);
}

function resolverPaisId(country: string | number): number {
  const direto = obterPaisId(country);
  if (direto !== undefined) return direto;

  if (typeof country === 'string') {
    const termo = country.trim().toLowerCase();
    const c = countries.find(
      (pais) => pais.id.toLowerCase() === termo || pais.code === country
    );
    if (c) {
      const porNome = obterPaisId(c.name);
      if (porNome !== undefined) return porNome;
    }
  }

  throw new Error(`País '${country}' não mapeado no HeroSMS.`);
}

function obterOperadorConfigurado(paisId: number, ddd?: string): string | undefined {
  const env = process.env;

  if (ddd) {
    const porDdd = env[`HERO_SMS_OPERATOR_${paisId}_${ddd}`];
    if (porDdd && porDdd.trim()) return porDdd.trim();
  }

  const porPais = env[`HERO_SMS_OPERATOR_${paisId}`];
  if (porPais && porPais.trim()) return porPais.trim();

  const global = env.HERO_SMS_DEFAULT_OPERATOR;
  if (global && global.trim()) return global.trim();

  return undefined;
}

function construirPayloadAtivacao(params: {
  serviceCode: string;
  countryId: number;
  options: HeroNumberOptions;
  duration?: RentDuration;
}) {
  const { serviceCode, countryId, options, duration } = params;

  const payload: Record<string, any> = {
    service: serviceCode,
    country: countryId,
    amount: 1,
    verificationType: options.verificationType || 'sms',
  };

  if (options.maxPrice !== undefined) payload.maxPrice = options.maxPrice;

  let operador = options.operator?.trim();
  let operadorAutomatico = false;

  if (!operador) {
    operador = obterOperadorConfigurado(countryId, options.ddd);
  }

  if (!operador && options.ddd && process.env.HERO_SMS_OPERATOR_AS_DDD === 'true') {
    operador = String(options.ddd).trim();
    operadorAutomatico = true;
  }

  if (operador) payload.operator = operador;

  if (options.proxy) payload.proxy = options.proxy;
  if (duration) payload.duration = duration;

  // preferRealSim: quando true, deve ser combinado com HERO_SMS_OPERATOR_<PAISID>
  // ou HERO_SMS_OPERATOR_<PAISID>_<DDD> para forçar operadora real (não-VoIP).
  if (options.preferRealSim && !payload.operator) {
    // Mantém sms; não inventa operador inválido.
  }

  return { payload, operadorAutomatico };
}

async function criarAtivacao(
  service: string,
  country: string | number,
  options: HeroNumberOptions = {},
  duration?: RentDuration
) {
  const serviceCode = resolverServico(service);
  const countryId = resolverPaisId(country);
  const { payload, operadorAutomatico } = construirPayloadAtivacao({
    serviceCode,
    countryId,
    options,
    duration,
  });

  let response: HeroApiResponse<HeroActivation[]> | null = null;

  try {
    response = await callHeroSmsApi<HeroActivation[]>('/activations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (err) {
    const podeTentarSemOperador =
      operadorAutomatico &&
      payload.operator &&
      err instanceof HeroSmsError &&
      typeof err.status === 'number' &&
      err.status >= 400 &&
      err.status < 500 &&
      err.status !== 408 &&
      err.status !== 429;

    if (!podeTentarSemOperador) throw err;

    delete payload.operator;
    response = await callHeroSmsApi<HeroActivation[]>('/activations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  const activation = normalizeActivation(response);

  const base = {
    activationId: String(activation.id),
    phoneNumber: String(activation.phone),
    phoneDigits: String(activation.phone).replace(/\D/g, ''),
    cost: Number(activation.price || 0),
    expiresAt: activation.expiredAt || null,
    status: activation.status,
    type: duration ? ('rental' as const) : ('disposable' as const),
    serviceCode,
    countryId,
    operator: payload.operator || null,
  };

  return duration ? { ...base, duration } : base;
}

async function fetchOffers(
  verificationType: VerificationType = 'sms',
  services?: (string | number)[],
  countries?: (string | number)[]
) {
  const params = new URLSearchParams();

  if (services?.length) {
    const codes = services
      .map((s) => {
        try {
          return resolverServico(String(s));
        } catch {
          return String(s);
        }
      })
      .filter(Boolean);
    if (codes.length) params.set('services', codes.join(','));
  }

  if (countries?.length) {
    const ids = countries
      .map((c) => obterPaisId(c))
      .filter((n): n is number => n !== undefined);
    if (ids.length) params.set('countries', ids.join(','));
  }

  const query = params.toString();
  return await callHeroSmsApi(`/activations/offers/${verificationType}${query ? `?${query}` : ''}`);
}

export function getProxyUrlForCountry(country: string | number): string | undefined {
  let countryId: number | undefined;
  try {
    countryId = resolverPaisId(country);
  } catch {
    countryId = obterPaisId(country);
  }

  if (!countryId) return undefined;

  const json = process.env.HERO_SMS_PROXY_BY_COUNTRY;
  if (json) {
    try {
      const map = JSON.parse(json) as Record<string, string>;
      const found = map[String(countryId)] || map[String(country)];
      if (found) return found;
    } catch {
      // ignora JSON inválido
    }
  }

  return (
    process.env[`HERO_SMS_PROXY_${countryId}`] ||
    process.env.HERO_SMS_PROXY_URL ||
    process.env.DEFAULT_PROXY_URL
  );
}

export { WHATSAPP_SERVICE_CODE };

export const HeroSMS = {
  /**
   * Obtém o saldo (API legada SMS-Activate compatível).
   */
  async getBalance() {
    if (!API_KEY) throw new Error('SMSHERO_API_KEY não configurada.');

    const response = await fetch(
      `https://hero-sms.com/stubs/handler_api.php?api_key=${API_KEY}&action=getBalance`
    );
    const text = await response.text();

    if (text.startsWith('ACCESS_BALANCE:')) {
      return parseFloat(text.split(':')[1]);
    }
    throw new Error(`Erro ao buscar saldo: ${text}`);
  },

  /**
   * Compra um número descartável (ou aluguer se options.duration for indicado).
   */
  async getNumber(
    service: string,
    country: string | number,
    options: HeroNumberOptions = {}
  ) {
    return await criarAtivacao(service, country, options);
  },

  /**
   * Compra um número PERMANENTE (alugado por X horas).
   */
  async rentNumber(
    service: string,
    country: string | number,
    duration: RentDuration,
    options: HeroNumberOptions = {}
  ) {
    const allowedDurations: RentDuration[] = [24, 72, 168, 336, 720, 1440, 2160, 4320];
    if (!allowedDurations.includes(duration)) {
      throw new Error('Duração de aluguer não suportada pelo HeroSMS.');
    }
    return await criarAtivacao(service, country, options, duration);
  },

  /**
   * Atalho para WhatsApp, com preferência por número real (não-VoIP).
   */
  async getWhatsAppNumber(
    country: string | number,
    options: HeroNumberOptions = {}
  ) {
    return await criarAtivacao(WHATSAPP_SERVICE_CODE, country, {
      preferRealSim: true,
      ...options,
    });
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
   * Estende um aluguer existente.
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
    services?: (string | number)[],
    countries?: (string | number)[]
  ) {
    return await fetchOffers(verificationType, services, countries);
  },

  /**
   * Alias para consultar operadores/ofertas de um serviço/país.
   */
  async getOperators(
    service: string,
    country: string | number,
    verificationType: VerificationType = 'sms'
  ) {
    return await fetchOffers(verificationType, [service], [country]);
  },
};