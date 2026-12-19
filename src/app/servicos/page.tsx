/* eslint-disable @next/next/no-img-element */
// src/app/servicos/page.tsx
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner'; 
import { supabase } from '@/lib/supabase';
import { countries, getCountry, Country } from '@/data/countries';
import { services, Service } from '@/data/services';
import { getPrice } from '@/data/pricesByCountry';

export default function ServicosPage() {
  const router = useRouter();
  
  const [isMounted, setIsMounted] = useState(false);

  const [paisAberto, setPaisAberto] = useState<string | null>('mz'); 
  const [pesquisa, setPesquisa] = useState('');
  const [aProcessar, setAProcessar] = useState<string | null>(null);
  
  const [modalAberto, setModalAberto] = useState(false);
  const [servicoSelecionado, setServicoSelecionado] = useState<Service | null>(null);
  const [paisSelecionadoParaCompra, setPaisSelecionadoParaCompra] = useState<Country | null>(null);
  const [modalSaldoAberto, setModalSaldoAberto] = useState(false);

  // ESTADOS DO FLUXO VIP / PERSONALIZADO (escolha do DDD)
  const [modalDDDAberto, setModalDDDAberto] = useState(false);
  const [tipoCustom, setTipoCustom] = useState<'vip' | 'personalizado'>('vip');
  const [dddSelecionadoVIP, setDddSelecionadoVIP] = useState<string | null>(null);
  const [pesquisaDDDVIP, setPesquisaDDDVIP] = useState('');

  // PROTEÇÃO CONTRA COBRANÇA DUPLA
  const idempotencyKeyRef = useRef<string | null>(null);
  const aSubmeterRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  const gerarChaveIdempotencia = () => {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };

  const togglePais = (paisId: string) => {
    setPaisAberto(paisAberto === paisId ? null : paisId);
  };

  const abrirModalCompra = (servico: Service, paisId: string) => {
    const paisInfo = getCountry(paisId);
    if (!paisInfo) return;

    // Nova chave para cada nova intenção de compra
    idempotencyKeyRef.current = gerarChaveIdempotencia();

    setServicoSelecionado(servico);
    setPaisSelecionadoParaCompra(paisInfo);
    setModalAberto(true);
    setTipoCustom('vip');
    setDddSelecionadoVIP(null);
    setPesquisaDDDVIP('');
  };

  // CLIQUE EM "NÚMERO VIP" OU "PERSONALIZADO" → abre modal do DDD (NÃO compra ainda)
  const handleCustomClick = (tipo: 'vip' | 'personalizado' = 'vip') => {
    if (!paisSelecionadoParaCompra) {
      toast.error('País não selecionado.');
      return;
    }

    const ddis = paisSelecionadoParaCompra.ddis || [];

    // Se o país não tiver DDD, NÃO compra automaticamente
    if (ddis.length === 0) {
      toast.error('Este país não tem DDD disponível para número VIP/Personalizado.');
      return;
    }

    setTipoCustom(tipo);
    setModalAberto(false);
    setModalDDDAberto(true);
    setDddSelecionadoVIP(null);
    setPesquisaDDDVIP('');
  };

  // Mantido por compatibilidade caso exista alguma referência antiga
  const handleVIPClick = () => handleCustomClick('vip');

  // CONFIRMA O DDD → valida e só agora compra
  const confirmarDDD = async () => {
    if (!paisSelecionadoParaCompra || !dddSelecionadoVIP) {
      toast.error('Selecione um DDD.');
      return;
    }

    const ddisDoPais = paisSelecionadoParaCompra.ddis || [];
    if (!ddisDoPais.includes(dddSelecionadoVIP)) {
      toast.error('DDD inválido para o país selecionado.');
      return;
    }

    setModalDDDAberto(false);
    await efetuarCompra(true, dddSelecionadoVIP);
  };

  const efetuarCompra = async (isCustom: boolean, dddPref: string | null = null) => {
    if (!servicoSelecionado || !paisSelecionadoParaCompra) return;
    if (aSubmeterRef.current || aProcessar) return;

    aSubmeterRef.current = true;
    setAProcessar(servicoSelecionado.id);

    // PROTEÇÃO: VIP/Personalizado exige DDD válido do país selecionado
    if (isCustom) {
      if (!dddPref) {
        toast.error('Escolha um DDD antes de comprar.');
        aSubmeterRef.current = false;
        setAProcessar(null);
        return;
      }
      const ddisValidos = paisSelecionadoParaCompra.ddis || [];
      if (!ddisValidos.includes(dddPref)) {
        toast.error('DDD não pertence ao país selecionado.');
        aSubmeterRef.current = false;
        setAProcessar(null);
        return;
      }
    }

    // Garante chave de idempotência
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current = gerarChaveIdempotencia();
    }

    const variant = isCustom ? 'custom' : 'random';
    const precoInfo = getPrice(servicoSelecionado.id, paisSelecionadoParaCompra.id, variant);
    
    if (!precoInfo) {
      toast.error('Erro ao obter preço para este serviço.');
      aSubmeterRef.current = false;
      setAProcessar(null);
      return;
    }

    if (precoInfo.available === 0 && precoInfo.isDefault && !isCustom) {
      toast.error('Serviço sem stock confirmado no momento.');
      aSubmeterRef.current = false;
      setAProcessar(null);
      return;
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      toast.error('Sessão expirada. Faça login novamente.');
      aSubmeterRef.current = false;
      setAProcessar(null);
      return;
    }

    // VERIFICAÇÃO DE E-MAIL CONFIRMADO
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email_confirmed_at) {
      toast.error('Por favor, confirme o seu e-mail antes de fazer uma compra. Verifique a sua caixa de entrada.');
      aSubmeterRef.current = false;
      setAProcessar(null);
      return;
    }

    // VALIDAÇÃO DE SALDO
    const { data: profile } = await supabase
      .from('profiles')
      .select('saldo, currency')
      .eq('id', session.user.id)
      .single();

    if (!profile) {
      toast.error('Erro ao carregar o perfil.');
      aSubmeterRef.current = false;
      setAProcessar(null);
      return;
    }

    const saldoEmUSD = parseFloat(profile.saldo) || 0;
    const precoEmUSD = precoInfo.price || 0;

    if (saldoEmUSD < precoEmUSD) {
      setModalSaldoAberto(true);
      aSubmeterRef.current = false;
      setAProcessar(null);
      return;
    }

    const toastId = toast.loading('A processar o seu pedido...');

    try {
      const resposta = await fetch('/api/comprar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          idempotencyKey: idempotencyKeyRef.current,
          userId: session.user.id,
          servico: servicoSelecionado.name,
          servicoId: servicoSelecionado.id,
          pais: paisSelecionadoParaCompra.name,
          paisId: paisSelecionadoParaCompra.id,
          paisCode: paisSelecionadoParaCompra.code,
          preco: precoEmUSD,
          isCustom: isCustom,
          ddd: dddPref || null,
          tipoNumero: isCustom ? tipoCustom : 'normal',
        }),
      });

      const texto = await resposta.text();
      let dados: { error?: string; mensagem?: string; sucesso?: boolean } = {};
      try {
        dados = texto ? JSON.parse(texto) : {};
      } catch {
        dados = { error: 'Resposta inválida do servidor. Tente novamente.' };
      }

      if (!resposta.ok || dados.error) {
        toast.error(`Erro: ${dados.error || 'Falha ao comprar.'}`, { id: toastId });
      } else {
        // Limpa a chave apenas após sucesso confirmado
        idempotencyKeyRef.current = null;
        toast.success(dados.mensagem || 'Número comprado com sucesso!', { id: toastId });
        router.push('/pedidos'); 
      }
    } catch (err) {
      console.error('Erro na compra:', err);
      // NÃO limpa a chave: se tentar novamente, o servidor devolve o mesmo pedido sem cobrar duas vezes
      toast.error('Falha de rede. Tente novamente — o pedido não será cobrado duas vezes.', { id: toastId });
    } finally {
      aSubmeterRef.current = false;
      setAProcessar(null);
    }
  };

  const normalizeText = (text: string) => {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  };

  const paisesFiltrados = countries.filter(c => 
    normalizeText(c.name).includes(normalizeText(pesquisa)) || 
    c.code.includes(pesquisa)
  );

  const ddisFiltradosVIP = (paisSelecionadoParaCompra?.ddis || []).filter(
    (d) => d.includes(pesquisaDDDVIP.trim())
  );

  if (!isMounted) {
    return (
      <div className="min-h-screen bg-slate-900 flex justify-center items-center">
        <p className="text-blue-500 font-medium animate-pulse">A carregar serviços...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 pb-24">
      
      <header className="bg-slate-900 border-b border-slate-800 sticky top-0 z-50 px-4 py-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between mb-4">
          <h1 className="text-xl font-bold text-white">Escolha o Serviço</h1>
          <Link href="/dashboard" className="text-slate-400 hover:text-white text-2xl">&times;</Link>
        </div>

        <div className="max-w-2xl mx-auto relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">🔍</span>
          <input 
            type="text"
            placeholder="Pesquisar país... (ex: Mexico)"
            value={pesquisa}
            onChange={(e) => setPesquisa(e.target.value)}
            className="w-full bg-slate-800 text-white border border-slate-700 rounded-lg py-2 pl-10 pr-4 outline-none focus:border-blue-500 transition-colors"
          />
        </div>
      </header>

      <div className="max-w-2xl mx-auto p-4">
        <div className="space-y-2">
          {paisesFiltrados.length > 0 ? (
            paisesFiltrados.map((pais) => {
              const isAberto = paisAberto === pais.id;
              
              const servicosLocais = services.filter(s => s.category === 'bank' && getPrice(s.id, pais.id));
              const servicosGlobais = services.filter(s => s.category !== 'bank' && getPrice(s.id, pais.id));

              return (
                <div key={pais.id} className="bg-slate-800 rounded-lg overflow-hidden border border-slate-700">
                  <button 
                    onClick={() => togglePais(pais.id)}
                    className="w-full flex items-center justify-between p-4 bg-slate-800 hover:bg-slate-750 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{pais.flag}</span>
                      <span className="text-white font-bold text-lg">{pais.name}</span>
                      <span className="text-xs text-slate-400 border border-slate-600 px-2 py-0.5 rounded-full">{pais.code}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-400">
                      <span className={`transform transition-transform ${isAberto ? 'rotate-180' : ''}`}>▼</span>
                    </div>
                  </button>

                  {isAberto && (
                    <div className="bg-slate-900 border-t border-slate-700">
                      
                      {servicosLocais.length > 0 && (
                        <>
                          <div className="px-4 py-2 bg-slate-800/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Serviços Locais</div>
                          {servicosLocais.map((servico) => {
                            const precoInfo = getPrice(servico.id, pais.id);
                            if (!precoInfo) return null;
                            return (
                              <div key={servico.id} className="flex items-center justify-between p-4 border-b border-slate-800 last:border-0">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 bg-slate-800 rounded-lg flex items-center justify-center p-1">
                                    <img src={servico.logo} alt={servico.name} className="w-full h-full object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.parentElement!.innerHTML = `<span class="font-bold text-slate-400">${servico.name.charAt(0)}</span>`; }} />
                                  </div>
                                  <div>
                                    <h4 className="text-white font-semibold">{servico.name}</h4>
                                    <p className="text-slate-500 text-xs">Disponíveis: {precoInfo.available}</p>
                                  </div>
                                </div>
                                <div className="text-right flex items-center gap-4">
                                  <span className="text-yellow-400 font-bold whitespace-nowrap">$ {precoInfo.price?.toFixed(2)}</span>
                                  <button onClick={() => abrirModalCompra(servico, pais.id)} disabled={aProcessar === servico.id} className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold py-2 px-4 rounded transition-colors disabled:opacity-50">
                                    {aProcessar === servico.id ? '...' : 'OBTER'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </>
                      )}

                      {servicosGlobais.length > 0 && (
                        <>
                          <div className="px-4 py-2 bg-slate-800/50 text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">Serviços Globais</div>
                          {servicosGlobais.map((servico) => {
                            const precoInfo = getPrice(servico.id, pais.id);
                            if (!precoInfo) return null;
                            return (
                              <div key={servico.id} className="flex items-center justify-between p-4 border-b border-slate-800 last:border-0">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 bg-slate-800 rounded-lg flex items-center justify-center p-1">
                                    <img src={servico.logo} alt={servico.name} className="w-full h-full object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.parentElement!.innerHTML = `<span class="font-bold text-slate-400">${servico.name.charAt(0)}</span>`; }} />
                                  </div>
                                  <div>
                                    <h4 className="text-white font-semibold">{servico.name}</h4>
                                    <p className="text-slate-500 text-xs">Disponíveis: {precoInfo.available}</p>
                                  </div>
                                </div>
                                <div className="text-right flex items-center gap-4">
                                  <span className="text-yellow-400 font-bold whitespace-nowrap">$ {precoInfo.price?.toFixed(2)}</span>
                                  <button onClick={() => abrirModalCompra(servico, pais.id)} disabled={aProcessar === servico.id} className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold py-2 px-4 rounded transition-colors disabled:opacity-50">
                                    {aProcessar === servico.id ? '...' : 'OBTER'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </>
                      )}

                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="text-center py-10">
              <p className="text-slate-400">Nenhum país encontrado com &quot;{pesquisa}&quot;.</p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL DE ESCOLHA DO TIPO DE NÚMERO */}
      {modalAberto && servicoSelecionado && paisSelecionadoParaCompra && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-[100]">
          <div className="bg-slate-800 w-full max-w-sm rounded-2xl p-6 border border-slate-700 shadow-2xl">
            <h3 className="text-xl font-bold text-white text-center mb-1">Como deseja o número?</h3>
            <p className="text-slate-400 text-sm text-center mb-6">{servicoSelecionado.name} - {paisSelecionadoParaCompra.name}</p>
            
            <div className="space-y-3">
              <button
                onClick={() => { setModalAberto(false); efetuarCompra(false, null); }}
                disabled={!!aProcessar}
                className="w-full bg-slate-700 hover:bg-slate-600 text-white p-4 rounded-xl flex justify-between items-center transition-colors border border-slate-600 disabled:opacity-50"
              >
                <div className="text-left">
                  <span className="block font-bold">Número Normal</span>
                  <span className="text-xs text-slate-400">Gerado pelo sistema</span>
                </div>
                <span className="text-yellow-400 font-bold">$ {getPrice(servicoSelecionado.id, paisSelecionadoParaCompra.id, 'random')?.price?.toFixed(2)}</span>
              </button>

              <button
                onClick={() => handleCustomClick('vip')}
                disabled={!!aProcessar}
                className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white p-4 rounded-xl flex justify-between items-center transition-colors shadow-lg border border-purple-500 disabled:opacity-50"
              >
                <div className="text-left">
                  <span className="block font-bold">Número VIP</span>
                  <span className="text-xs text-purple-200">Escolha País + DDD antes de comprar</span>
                </div>
                <span className="text-yellow-300 font-bold">$ {getPrice(servicoSelecionado.id, paisSelecionadoParaCompra.id, 'custom')?.price?.toFixed(2)}</span>
              </button>
            </div>

            <button onClick={() => setModalAberto(false)} className="w-full text-center text-slate-400 mt-6 text-sm hover:text-white">Cancelar</button>
          </div>
        </div>
      )}

      {/* MODAL VIP / PERSONALIZADO: ESCOLHA DO PAÍS + DDD */}
      {modalDDDAberto && servicoSelecionado && paisSelecionadoParaCompra && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-[100]">
          <div className="bg-slate-800 w-full max-w-md rounded-2xl p-5 border border-slate-700 shadow-2xl max-h-[90vh] overflow-y-auto">
            
            {/* PASSO 1: PAÍS / REGIÃO */}
            <div className="mb-4">
              <h3 className="text-white font-bold text-lg flex items-center gap-2 mb-2">
                <span className="bg-cyan-500 text-white rounded-full w-6 h-6 inline-flex items-center justify-center text-xs font-bold">1</span>
                Escolha o País / Região
              </h3>
              <div className="bg-slate-900 border border-slate-700 rounded-xl p-3.5 flex items-center justify-between text-white font-bold">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{paisSelecionadoParaCompra.flag}</span>
                  <span>{paisSelecionadoParaCompra.name} ({paisSelecionadoParaCompra.code})</span>
                </div>
                <span className="text-slate-400 text-xs">▼</span>
              </div>
            </div>

            {/* PASSO 2: DDD */}
            <div>
              <h3 className="text-white font-bold text-lg flex items-center gap-2 mb-2">
                <span className="bg-cyan-500 text-white rounded-full w-6 h-6 inline-flex items-center justify-center text-xs font-bold">2</span>
                Escolha o DDD
              </h3>

              <div className="flex gap-2 mb-3">
                <div className="relative flex-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">🔍</span>
                  <input
                    type="text"
                    placeholder="Buscar DDD (ex.: 84, 82)"
                    value={pesquisaDDDVIP}
                    onChange={(e) => setPesquisaDDDVIP(e.target.value)}
                    className="w-full bg-slate-900 text-white border border-slate-700 rounded-lg py-2.5 pl-9 pr-3 outline-none focus:border-cyan-500 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPesquisaDDDVIP('')}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-3.5 text-slate-300 hover:text-white hover:border-cyan-500 transition-colors"
                  title="Limpar pesquisa"
                >
                  ↻
                </button>
              </div>

              <div className="max-h-[35vh] overflow-y-auto mb-4 pr-1">
                {ddisFiltradosVIP.length > 0 ? (
                  <div className="grid grid-cols-3 gap-2">
                    {ddisFiltradosVIP.map((ddd) => (
                      <button
                        key={ddd}
                        type="button"
                        onClick={() => setDddSelecionadoVIP(ddd)}
                        className={`p-3 rounded-xl border text-center transition-all ${
                          dddSelecionadoVIP === ddd
                            ? 'bg-cyan-600 border-cyan-400 text-white shadow-lg'
                            : 'bg-slate-900 border-slate-700 text-slate-200 hover:border-cyan-500'
                        }`}
                      >
                        <span className="block font-bold text-lg">{ddd}</span>
                        <span className="text-[10px] text-slate-400">disponível</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400 text-center py-4">
                    Nenhum DDD encontrado com &quot;{pesquisaDDDVIP}&quot;.
                  </p>
                )}
              </div>

              <div className="bg-yellow-500/10 border border-yellow-500/30 p-3 rounded-lg flex items-start gap-2 mb-4">
                <span className="text-yellow-400">⚠️</span>
                <p className="text-[11px] text-yellow-300 leading-tight">
                  A disponibilidade por DDD pode oscilar ao longo do dia, pois o estoque é dinâmico. Não garantimos a entrega de outro DDD fora do país selecionado.
                </p>
              </div>

              <button
                type="button"
                onClick={confirmarDDD}
                disabled={!dddSelecionadoVIP || aProcessar === servicoSelecionado.id}
                className={`w-full font-bold py-3 rounded-xl transition-all text-sm ${
                  !dddSelecionadoVIP || aProcessar === servicoSelecionado.id
                    ? 'bg-slate-600 text-slate-400 cursor-not-allowed'
                    : 'bg-gradient-to-r from-purple-600 to-blue-600 text-white hover:opacity-90'
                }`}
              >
                {aProcessar === servicoSelecionado.id
                  ? 'A processar...'
                  : dddSelecionadoVIP
                    ? `Confirmar e Comprar (${tipoCustom === 'vip' ? 'VIP' : 'Personalizado'} - DDD ${dddSelecionadoVIP})`
                    : 'Selecione um DDD'}
              </button>

              <button
                type="button"
                onClick={() => { setModalDDDAberto(false); setModalAberto(true); }}
                className="w-full text-center text-slate-400 mt-3 text-sm hover:text-white"
              >
                Voltar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE SALDO INSUFICIENTE */}
      {modalSaldoAberto && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-[100]">
          <div className="bg-slate-800 w-full max-w-sm rounded-2xl p-6 border border-red-500/30 shadow-2xl text-center">
            <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-4xl">💳</span>
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Saldo Insuficiente</h3>
            <p className="text-slate-400 text-sm mb-6">
              Não tem saldo suficiente para comprar este número. Por favor, adicione saldo à sua conta para continuar.
            </p>
            
            <Link href="/saldo" className="block w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 rounded-xl transition-colors mb-3">
              Depositar Agora
            </Link>
            <button onClick={() => setModalSaldoAberto(false)} className="w-full text-slate-400 text-sm hover:text-white">
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div className="fixed bottom-0 left-0 right-0 bg-slate-900 border-t border-slate-800 flex justify-around py-3 px-4 shadow-lg z-50">
        <Link href="/dashboard" className="flex flex-col items-center text-slate-400 hover:text-white transition-colors"><span className="text-xl">🏠</span><span className="text-xs font-medium mt-1">Início</span></Link>
        <Link href="/servicos" className="flex flex-col items-center text-blue-500"><span className="text-xl">🌐</span><span className="text-xs font-medium mt-1">Serviços</span></Link>
        <Link href="/saldo" className="flex flex-col items-center text-slate-400 hover:text-white transition-colors"><span className="text-xl">💰</span><span className="text-xs font-medium mt-1">Saldo</span></Link>
        <Link href="/perfil" className="flex flex-col items-center text-slate-400 hover:text-white transition-colors"><span className="text-xl">👤</span><span className="text-xs font-medium mt-1">Perfil</span></Link>
      </div>
    </div>
  );
}