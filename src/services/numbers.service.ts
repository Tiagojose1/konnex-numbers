
// src/services/numbers.service.ts

import { createClient } from '@supabase/supabase-js';
import { HeroSMS } from '@/lib/hero-sms';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
  throw new Error('As credenciais administrativas do Supabase não estão configuradas.');
}

// Este cliente deve ser utilizado exclusivamente no servidor.
const supabaseAdmin = createClient(
  supabaseUrl,
  supabaseServiceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

export const NumbersService = {
  /**
   * Compra um número descartável.
   */
  async buyDisposableNumber(
    userId: string,
    serviceCode: string,
    countryCode: string
  ) {
    let heroData: Awaited<ReturnType<typeof HeroSMS.getNumber>> | null = null;
    let balanceDebited = false;
    let priceToCharge = 0;

    try {
      if (!userId || !serviceCode || !countryCode) {
        throw new Error('Dados da compra incompletos.');
      }

      // 1. Verificar se o utilizador existe e consultar o saldo.
      const { data: profile, error: profileError } = await supabaseAdmin
        .from('profiles')
        .select('saldo')
        .eq('id', userId)
        .single();

      if (profileError || !profile) {
        throw new Error('Utilizador não encontrado.');
      }

      const currentBalance = Number(profile.saldo);

      if (!Number.isFinite(currentBalance) || currentBalance < 0) {
        throw new Error('Saldo da conta inválido.');
      }

      // 2. Obter o número na HeroSMS.
      heroData = await HeroSMS.getNumber(serviceCode, countryCode);

      const providerCost = Number(heroData.cost);

      if (!heroData.activationId || !heroData.phoneNumber) {
        throw new Error('O fornecedor não devolveu os dados necessários do número.');
      }

      if (!Number.isFinite(providerCost) || providerCost <= 0) {
        throw new Error('O preço recebido do fornecedor é inválido.');
      }

      // 3. Calcular o preço de venda.
      priceToCharge = Number((providerCost * 1.5).toFixed(2));

      if (currentBalance < priceToCharge) {
        // Tentar cancelar a ativação para não deixar uma compra sem pagamento.
        try {
          await HeroSMS.cancelNumber(heroData.activationId);
        } catch (cancelError) {
          console.error('Não foi possível cancelar a ativação:', cancelError);
        }

        throw new Error('Saldo insuficiente para concluir esta compra.');
      }

      // 4. Debitar saldo.
      // IMPORTANTE: esta atualização ainda não é atómica.
      // A versão definitiva deve utilizar uma função RPC no Supabase.
      const { data: updatedProfile, error: updateError } = await supabaseAdmin
        .from('profiles')
        .update({
          saldo: Number((currentBalance - priceToCharge).toFixed(2)),
        })
        .eq('id', userId)
        .eq('saldo', profile.saldo)
        .select('id')
        .maybeSingle();

      if (updateError || !updatedProfile) {
        throw new Error('Não foi possível debitar o saldo. Tente novamente.');
      }

      balanceDebited = true;

      // 5. Utilizar a validade devolvida pelo fornecedor, se disponível.
      // Caso contrário, utilizar 20 minutos como validade provisória.
      const expiresAt = heroData.expiresAt
        ? new Date(heroData.expiresAt)
        : new Date(Date.now() + 20 * 60 * 1000);

      if (Number.isNaN(expiresAt.getTime())) {
        throw new Error('A validade recebida do fornecedor é inválida.');
      }

      // 6. Registar o número.
      const { data: rental, error: rentalError } = await supabaseAdmin
        .from('rentals')
        .insert({
          user_id: userId,
          phone_number: heroData.phoneNumber,
          country: countryCode,
          service: serviceCode,
          status: 'active',
          expires_at: expiresAt.toISOString(),
          activation_id: heroData.activationId,
          type: 'disposable',
        })
        .select()
        .single();

      if (rentalError || !rental) {
        throw new Error('O número foi adquirido, mas não foi possível registá-lo.');
      }

      // 7. Registar a transação financeira.
      const { error: transactionError } = await supabaseAdmin
        .from('transactions')
        .insert({
          user_id: userId,
          tipo: 'Compra de Número (SMS)',
          metodo: 'Saldo Konnex',
          valor: -priceToCharge,
          status: 'Aprovado',
        });

      if (transactionError) {
        // Não devolver sucesso se o histórico financeiro falhar.
        throw new Error('Número registado, mas o histórico financeiro falhou.');
      }

      return {
        ...rental,
        price: priceToCharge,
      };

    } catch (error: unknown) {
      console.error('Erro na compra de número:', error);

      // Se o débito ocorreu, mas a operação falhou, tentar devolver o saldo.
      // Esta compensação é provisória; a solução correta é uma transação RPC.
      if (balanceDebited) {
        try {
          const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('saldo')
            .eq('id', userId)
            .single();

          if (profile) {
            await supabaseAdmin
              .from('profiles')
              .update({
                saldo: Number(
                  (Number(profile.saldo) + priceToCharge).toFixed(2)
                ),
              })
              .eq('id', userId);
          }
        } catch (refundError) {
          console.error('ERRO CRÍTICO: Falha ao devolver o saldo:', refundError);
        }
      }

      // Se o número foi adquirido, tentar cancelar em caso de falha.
      if (heroData?.activationId) {
        try {
          await HeroSMS.cancelNumber(heroData.activationId);
        } catch (cancelError) {
          console.error('Falha ao cancelar número no fornecedor:', cancelError);
        }
      }

      throw new Error(
        error instanceof Error
          ? error.message
          : 'Erro inesperado ao processar a compra.'
      );
    }
  },

  /**
   * Verifica o estado de uma ativação e procura o SMS.
   */
  async checkSmsStatus(rentalId: string, userId: string) {
    if (!rentalId || !userId) {
      throw new Error('Dados de consulta inválidos.');
    }

    // 1. Procurar o número pertencente ao utilizador autenticado.
    const { data: rental, error } = await supabaseAdmin
      .from('rentals')
      .select('*')
      .eq('id', rentalId)
      .eq('user_id', userId)
      .single();

    if (error || !rental) {
      throw new Error('Número não encontrado ou sem autorização.');
    }

    // 2. Confirmar que é uma ativação descartável.
    if (rental.type !== 'disposable' || !rental.activation_id) {
      return {
        status: 'WAIT',
        smsCode: null,
      };
    }

    // 3. Verificar se o número já expirou.
    if (
      rental.expires_at &&
      new Date(rental.expires_at).getTime() <= Date.now()
    ) {
      return {
        status: 'EXPIRED',
        smsCode: null,
      };
    }

    // 4. Consultar o SMS no fornecedor.
    const smsData = await HeroSMS.getSmsCode(
      rental.activation_id
    );

    return smsData;
  },
};
