// src/app/api/comprar/route.ts
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { HeroSMS } from '@/lib/hero-sms';
import { mapaServicos, mapaPaises } from '@/data/hero-sms-mappings';
import { countries, Country } from '@/data/countries';

export const maxDuration = 60;

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function normalizar(texto: string) {
  if (!texto) return '';
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function apenasDigitos(texto: string) {
  return (texto || '').replace(/\D/g, '');
}

async function tentarCancelarHeroSMS(activationId: string | number | null | undefined) {
  if (activationId === null || activationId === undefined || activationId === '') return;
  const id = String(activationId);

  try {
    const heroAny = HeroSMS as unknown as Record<string, unknown>;
    const metodos = ['cancelNumber', 'cancel', 'cancelActivation', 'setStatus'];

    for (const metodo of metodos) {
      const fn = heroAny[metodo];
      if (typeof fn === 'function') {
        if (metodo === 'setStatus') {
          // 8 = cancelar na SMS-Activate / HeroSMS
          await (fn as (a: string, b: number) => Promise<unknown>)(id, 8);
        } else {
          await (fn as (a: string) => Promise<unknown>)(id);
        }
        return;
      }
    }
  } catch (e) {
    console.warn('Não foi possível cancelar ativação HeroSMS:', e);
  }
}

function resolverPais(paisName: string, paisIdBody?: string, paisCode?: string): Country | undefined {
  const idNorm = normalizar(String(paisIdBody || ''));
  const nameNorm = normalizar(paisName || '');
  const codeDigits = apenasDigitos(String(paisCode || ''));

  // 1. Por ID (mais fiável, resolve países com código partilhado: +1, +7, +44, etc.)
  if (idNorm) {
    const porId = countries.find((c) => normalizar(c.id) === idNorm);
    if (porId) return porId;
  }

  // 2. Por nome
  if (nameNorm) {
    const porNome = countries.find((c) => normalizar(c.name) === nameNorm);
    if (porNome) return porNome;
  }

  // 3. Por código (fallback)
  if (codeDigits) {
    const porCodigo = countries.find((c) => apenasDigitos(c.code) === codeDigits);
    if (porCodigo) return porCodigo;
  }

  return undefined;
}

function separarNumero(numeroVirtual: string, countryDigits: string) {
  let digits = apenasDigitos(numeroVirtual);

  // Remove prefixo internacional 00 (ex.: 0055...)
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  // Evita cortar o código do país quando ele tem 1 dígito (+1, +7) e o número nacional
  // também começa por esse dígito. Para +1/+7, o número internacional completo tem 11 dígitos.
  const pareceIncluirCodigoPais =
    !!countryDigits &&
    digits.startsWith(countryDigits) &&
    (countryDigits.length >= 2 || digits.length >= 11);

  if (pareceIncluirCodigoPais) {
    return {
      digits,
      national: digits.slice(countryDigits.length),
      tinhaCodigoPais: true,
    };
  }

  return {
    digits,
    national: digits,
    tinhaCodigoPais: false,
  };
}

function numeroBateDDD(national: string, ddd: string) {
  const dddLimpo = apenasDigitos(ddd);
  const nationalLimpo = apenasDigitos(national);

  if (!dddLimpo) return true;

  // Caso normal: nacional começa exatamente pelo DDD (11..., 82..., 261..., 5...)
  if (nationalLimpo.startsWith(dddLimpo)) return true;

  // Caso venha com zero à frente (trunk prefix) e o DDD não comece por zero
  if (nationalLimpo.startsWith('0') && !dddLimpo.startsWith('0')) {
    if (nationalLimpo.replace(/^0+/, '').startsWith(dddLimpo)) return true;
  }

  // Caso o DDD em countries.ts tenha zero à frente (ex.: '05') e venha sem zero
  if (dddLimpo.startsWith('0')) {
    if (nationalLimpo.startsWith(dddLimpo.replace(/^0+/, ''))) return true;
  }

  return false;
}

function montarNumeroFinal(national: string, countryDigits: string, ddd?: string | null) {
  let nac = apenasDigitos(national);
  const dddLimpo = ddd ? apenasDigitos(ddd) : '';

  // Remove apenas zero de tronco quando o DDD não começa por zero.
  // Países como Congo (+242 05...) precisam de manter o zero.
  if (nac.startsWith('0') && !dddLimpo.startsWith('0')) {
    nac = nac.replace(/^0+/, '');
  }

  return `${countryDigits}${nac}`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      userId,
      servico,
      pais,
      paisId: paisIdBody,
      paisCode,
      preco,
      isCustom,
      ddd,
      tipoNumero,
      idempotencyKey,
    } = body || {};

    const keyHeader = request.headers.get('Idempotency-Key');
    const chaveIdempotencia = idempotencyKey || keyHeader || null;

    if (!userId) {
      return NextResponse.json({ error: 'Utilizador inválido.' }, { status: 400 });
    }

    const servicoKey = normalizar(servico);
    const paisKey = normalizar(pais);

    // 1. IDEMPOTÊNCIA / RECUPERAÇÃO DE PEDIDO RECENTE
    const doisMinutosAtras = new Date(Date.now() - 120000).toISOString();
    const { data: pedidosRecentes } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('user_id', userId)
      .gte('data_criacao', doisMinutosAtras)
      .order('data_criacao', { ascending: false })
      .limit(1);

    if (pedidosRecentes && pedidosRecentes.length > 0) {
      const pedidoRecente = pedidosRecentes[0];
      const mesmoServico = normalizar(pedidoRecente.servico) === servicoKey;
      const mesmoPais = normalizar(pedidoRecente.pais) === paisKey;
      const mesmoTipo = !!pedidoRecente.is_custom === !!isCustom;

      if (mesmoServico && mesmoPais && mesmoTipo) {
        const { data: profileAtual } = await supabaseAdmin
          .from('profiles')
          .select('saldo')
          .eq('id', userId)
          .single();

        return NextResponse.json({
          sucesso: true,
          mensagem: 'Pedido recuperado com sucesso (já tinha sido processado).',
          pedido: pedidoRecente,
          numero: pedidoRecente.numero,
          numeroFormatado: pedidoRecente.numero
            ? (String(pedidoRecente.numero).startsWith('+')
                ? pedidoRecente.numero
                : `+${pedidoRecente.numero}`)
            : pedidoRecente.numero,
          novoSaldo: parseFloat(profileAtual?.saldo) || 0,
        });
      }

      return NextResponse.json(
        { error: 'Aguarde 1 minuto antes de fazer uma nova compra.' },
        { status: 429 }
      );
    }

    // 2. Verificar saldo
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('saldo')
      .eq('id', userId)
      .single();

    if (!profile) {
      return NextResponse.json({ error: 'Utilizador não encontrado.' }, { status: 404 });
    }

    const saldoAtual = parseFloat(profile.saldo) || 0;
    const valorCompra = parseFloat(preco) || 0;

    if (saldoAtual < valorCompra) {
      return NextResponse.json({ error: 'Saldo insuficiente.' }, { status: 400 });
    }

    // 3. Resolver país selecionado (funciona para TODOS os países)
    const countryInfo = resolverPais(pais, paisIdBody, paisCode);
    const countryDigits = countryInfo ? apenasDigitos(countryInfo.code) : apenasDigitos(String(paisCode || ''));

    const dddStr = ddd ? String(ddd).trim() : null;

    // Validação de DDD para VIP/Personalizado
    if (isCustom) {
      if (!dddStr) {
        return NextResponse.json(
          { error: 'Escolha um DDD válido antes de comprar o número VIP.' },
          { status: 400 }
        );
      }

      if (
        countryInfo &&
        countryInfo.ddis &&
        countryInfo.ddis.length > 0 &&
        !countryInfo.ddis.includes(dddStr)
      ) {
        return NextResponse.json(
          { error: `O DDD ${dddStr} não pertence ao país ${countryInfo.name}.` },
          { status: 400 }
        );
      }
    }

    // 4. Traduzir para HeroSMS
    let servicoCode = mapaServicos[servicoKey];

    if (servicoKey === 'whatsapp' || servicoKey.includes('whatsapp')) {
      servicoCode = 'wa';
    }

    let paisId = mapaPaises[paisKey];

    if (paisId === undefined && countryInfo) {
      paisId = mapaPaises[normalizar(countryInfo.name)] ?? mapaPaises[normalizar(countryInfo.id)];
    }

    if (paisId === undefined && paisIdBody) {
      paisId = mapaPaises[normalizar(String(paisIdBody))];
    }

    if (!servicoCode) {
      return NextResponse.json(
        { error: `Serviço '${servico}' não suportado no momento.` },
        { status: 400 }
      );
    }

    if (paisId === undefined) {
      return NextResponse.json(
        { error: `País '${pais}' não suportado no momento.` },
        { status: 400 }
      );
    }

    // 5. Comprar na HeroSMS com validação universal de país + DDD
    let numeroVirtual = '';
    let numeroCompleto = '';
    let activationId: string | number | null = null;

    const MAX_TENTATIVAS = isCustom && dddStr ? 8 : 1;

    for (let tentativa = 1; tentativa <= MAX_TENTATIVAS; tentativa++) {
      try {
        const heroData = await HeroSMS.getNumber(servicoCode, paisId);
        const candidato: string = heroData.phoneNumber;
        const candidatoActivation = heroData.activationId;

        const { national, tinhaCodigoPais } = separarNumero(candidato, countryDigits);

        // Se o fornecedor devolveu código de país e não corresponde ao país escolhido, cancela
        if (countryDigits && tinhaCodigoPais && !apenasDigitos(candidato).startsWith(countryDigits)) {
          console.warn(`[PAÍS ERRADO] Pedido ${countryDigits}, recebido ${candidato}. A cancelar.`);
          await tentarCancelarHeroSMS(candidatoActivation);
          continue;
        }

        // Validação do DDD exato para VIP/Personalizado (qualquer país)
        if (isCustom && dddStr) {
          const bate = numeroBateDDD(national, dddStr);

          if (!bate) {
            console.warn(
              `[DDD ERRADO] Tentativa ${tentativa}/${MAX_TENTATIVAS} | País ${countryInfo?.name || pais} (${countryDigits}) | Pedido DDD ${dddStr} | Recebido ${candidato} (nacional: ${national}). A cancelar.`
            );
            await tentarCancelarHeroSMS(candidatoActivation);
            await new Promise((r) => setTimeout(r, 200));
            continue;
          }
        }

        numeroVirtual = candidato;
        activationId = candidatoActivation;
        numeroCompleto = montarNumeroFinal(national, countryDigits, dddStr);
        break;
      } catch (error) {
        const mensagemErro = error instanceof Error ? error.message : String(error);

        if (tentativa === MAX_TENTATIVAS) {
          return NextResponse.json(
            { error: `Erro no fornecedor: ${mensagemErro}` },
            { status: 500 }
          );
        }

        await new Promise((r) => setTimeout(r, 500));
      }
    }

    if (!numeroVirtual || !numeroCompleto || activationId === null) {
      return NextResponse.json(
        {
          error: dddStr
            ? `Sem números disponíveis com o DDD ${dddStr} para ${countryInfo?.name || pais} no momento. O seu saldo não foi cobrado. Tente outro DDD.`
            : 'Não foi possível obter um número no momento. Tente novamente.',
        },
        { status: 409 }
      );
    }

    // 6. Debitar saldo com proteção contra concorrência
    const novoSaldo = saldoAtual - valorCompra;
    const { data: perfilAtualizado, error: saldoError } = await supabaseAdmin
      .from('profiles')
      .update({ saldo: novoSaldo })
      .eq('id', userId)
      .eq('saldo', profile.saldo)
      .select('saldo')
      .single();

    if (saldoError || !perfilAtualizado) {
      await tentarCancelarHeroSMS(activationId);
      return NextResponse.json(
        { error: 'O saldo foi alterado entretanto. Tente novamente.' },
        { status: 409 }
      );
    }

    // 7. Criar pedido
    const { data: pedido, error: pedidoError } = await supabaseAdmin
      .from('orders')
      .insert({
        user_id: userId,
        numero: numeroCompleto,
        status: 'Aguardando',
        sms_otp: 'Pendente',
        pais: pais,
        servico: servico,
        valor: valorCompra,
        provider_order_id: activationId,
        provider_name: 'herosms',
        is_custom: !!isCustom,
      })
      .select()
      .single();

    if (pedidoError) {
      console.error('ERRO CRÍTICO AO GUARDAR PEDIDO. A DEVOLVER SALDO:', pedidoError);
      await tentarCancelarHeroSMS(activationId);
      await supabaseAdmin.from('profiles').update({ saldo: saldoAtual }).eq('id', userId);

      return NextResponse.json(
        {
          error:
            'Ocorreu um erro interno ao registar o seu pedido. O seu saldo foi devolvido e o número não foi cobrado.',
        },
        { status: 500 }
      );
    }

    // 8. Registar transação
    const { error: txError } = await supabaseAdmin.from('transactions').insert({
      user_id: userId,
      tipo: 'Compra',
      valor: -valorCompra,
      metodo: servico,
      status: 'Aprovado',
      data_criacao: new Date().toISOString(),
    });

    if (txError) console.error('ERRO transação compra:', txError);

    const numeroFormatado = `+${numeroCompleto}`;

    return NextResponse.json({
      sucesso: true,
      mensagem: dddStr
        ? `Número VIP com DDD ${dddStr} (${countryInfo?.name || pais}) obtido com sucesso!`
        : 'Número real obtido via HeroSMS!',
      pedido,
      numero: numeroCompleto,
      numeroFormatado,
      ddd: dddStr || null,
      tipoNumero: tipoNumero || (isCustom ? 'vip' : 'normal'),
      novoSaldo,
    });
  } catch (error) {
    console.error(error);
    const mensagemErro = error instanceof Error ? error.message : 'Erro interno do servidor.';
    return NextResponse.json({ error: mensagemErro }, { status: 500 });
  }
}