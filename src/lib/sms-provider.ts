// src/lib/sms-provider.ts
import { HeroSMS } from './hero-sms';
import { VirtualSMSProvider, RentalDuration } from './virtualsms';
import { countries } from '@/data/countries';
import { mapaServicos, mapaPaises } from '@/data/hero-sms-mappings';

function normalizar(texto: string): string {
  if (!texto) return '';
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function getCountryISO(name: string): string | null {
  const n = normalizar(name);
  const country = countries.find(c => normalizar(c.name) === n);
  return country ? country.id.toUpperCase() : null;
}

export const SMS = {
  // ==========================================
  // NÚMEROS DEScartáveis (HeroSMS)
  // ==========================================
  async getDisposableNumber(serviceName: string, countryName: string) {
    const serviceCode = mapaServicos[normalizar(serviceName)];
    if (!serviceCode) throw new Error(`Serviço "${serviceName}" não mapeado.`);

    const paisId = mapaPaises[normalizar(countryName)];
    if (!paisId) throw new Error(`País "${countryName}" não mapeado.`);

    return await HeroSMS.getNumber(serviceCode, paisId);
  },

  // ==========================================
  // NÚMEROS PERMANENTES (VirtualSMS)
  // ==========================================
  async rentPermanentNumber(serviceName: string, countryName: string, durationDays: number) {
    const serviceCode = mapaServicos[normalizar(serviceName)];
    if (!serviceCode) throw new Error(`Serviço "${serviceName}" não mapeado.`);

    const countryISO = getCountryISO(countryName);
    if (!countryISO) throw new Error(`País "${countryName}" não encontrado.`);

    // A API VirtualSMS recebe horas; convertemos dias → horas com cast para o tipo literal
    const durationHours = (durationDays * 24) as RentalDuration;
    return await VirtualSMSProvider.createRental(serviceCode, countryISO, durationHours);
  },

  async extendPermanentNumber(activationId: string, durationDays: number) {
    const durationHours = (durationDays * 24) as RentalDuration;
    return await VirtualSMSProvider.extendRental(activationId, durationHours);
  },

  async cancelPermanentNumber(activationId: string) {
    return await VirtualSMSProvider.cancelRental(activationId);
  },
};