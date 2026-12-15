// src/lib/sms-provider.ts
import { HeroSMS } from './hero-sms';
import { VirtualSMSProvider } from './virtualsms';
import { countries } from '@/data/countries';
import { mapaServicos, mapaPaises } from '@/data/hero-sms-mappings';

/**
 * Obtém o código ISO de 2 letras (ex: 'MZ') a partir do nome do país.
 */
function getCountryISO(name: string): string | null {
  const country = countries.find(c => c.name.toLowerCase() === name.toLowerCase());
  return country ? country.id.toUpperCase() : null;
}

export const SMS = {
  // ==========================================
  // NÚMEROS DEScartáveis (HeroSMS)
  // ==========================================
  async getDisposableNumber(serviceName: string, countryName: string) {
    const serviceCode = mapaServicos[serviceName.toLowerCase()];
    if (!serviceCode) throw new Error(`Serviço "${serviceName}" não mapeado.`);

    const paisId = mapaPaises[countryName.toLowerCase()];
    if (!paisId) throw new Error(`País "${countryName}" não mapeado.`);

    return await HeroSMS.getNumber(serviceCode, paisId);
  },

  // ==========================================
  // NÚMEROS PERMANENTES (VirtualSMS)
  // ==========================================
  async rentPermanentNumber(serviceName: string, countryName: string, durationDays: number) {
    const serviceCode = mapaServicos[serviceName.toLowerCase()];
    if (!serviceCode) throw new Error(`Serviço "${serviceName}" não mapeado.`);

    const countryISO = getCountryISO(countryName);
    if (!countryISO) throw new Error(`País "${countryName}" não encontrado.`);

    const durationHours = durationDays * 24;
    return await VirtualSMSProvider.createRental(serviceCode, countryISO, durationHours);
  },

  async extendPermanentNumber(activationId: string, durationDays: number) {
    const durationHours = durationDays * 24;
    return await VirtualSMSProvider.extendRental(activationId, durationHours);
  },

  async cancelPermanentNumber(activationId: string) {
    return await VirtualSMSProvider.cancelRental(activationId);
  },
};