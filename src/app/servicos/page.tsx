/* eslint-disable @next/next/no-img-element */
// src/app/servicos/page.tsx
'use client';

import { useState, useEffect } from 'react';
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

  // 🆕 ESTADOS DO FLUXO VIP (escolha do DDD)
  const [modalDDDAberto, setModalDDDAberto] = useState(false);
  const [dddSelecionadoVIP, setDddSelecionadoVIP] = useState<string | null>(null);
  const [pesquisaDDDVIP, setPesquisaDDDVIP] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setIsMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  const togglePais = (paisId: string) => {
    setPaisAberto(paisAberto === paisId ? null : paisId);
  };

  const abrirModalCompra = (servico: Service, paisId: string) => {
    const paisInfo = getCountry(paisId);
    if (!paisInfo) return;
    setServicoSelecionado(servico);
    setPaisSelecionadoParaCompra(paisInfo);
    setModalAberto(true);
    setDddSelecionadoVIP(null);
    setPesquisaDDDVIP('');
  };

  // 🆕 CLIQUE EM "NÚMERO VIP" → abre modal do DDD (não compra ainda)
  const handleVIPClick = () => {
    const ddis = paisSelecionadoParaCompra?.ddis;
    if (!ddis || ddis.length === 0) {
      setModalAberto(false);
      efetuarCompra(true, null);
      return;
    }
    setModalAberto(false);
    setModalDDDAberto(true);
    setDddSelecionadoVIP(null);
    setPesquisaDDDVIP('');
  };

  // 🆕 CONFIRMA O DDD → agora sim compra
  const confirmarDDD = async () => {
    if (!dddSelecionadoVIP) {
      toast.error('Selecione um DDD.');
      return;
    }
    setModalDDDAberto(false);
    await efetuarCompra(true, dddSelecionadoVIP);
  };

  const efetuarCompra = async (isCustom: boolean, dddPref: string | null = null) => {
    if (!servicoSelecionado || !paisSelecionadoParaCompra) return;
    setAProcessar(servicoSelecionado.id);

    const variant = isCustom ? 'custom' : 'random';
    const precoInfo = getPrice(servicoSelecionado.id, paisSelecionadoParaCompra.id, variant);
    
    if (!precoInfo) {
        toast.error("Erro ao obter preço para este serviço.");
        setAProcessar(null);
        return;
    }

    if (precoInfo.available === 0 && precoInfo.isDefault && !isCustom) {
      toast.error("Serviço sem stock confirmado no momento.");
      setAProcessar(null);
      return;
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
        toast.error("Sessão expirada. Faça login novamente.");
        setAProcessar(null);
        return;
    }

    // VERIFICAÇÃO DE E-MAIL CONFIRMADO
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email_confirmed_at) {
      toast.error('Por favor, confirme o seu e-mail antes de fazer uma compra. Verifique a sua caixa de entrada.');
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
      toast.error("Erro ao carregar o perfil.");
      setAProcessar(null);
      return;
    }

    const saldoEmUSD = parseFloat(profile.saldo) || 0;
    const precoEmUSD = precoInfo.price || 0;

    if (saldoEmUSD < precoEmUSD) {
      setModalSaldoAberto(true);
      setAProcessar(null);
      return;
    }

    const toastId = toast.loading("A processar o seu pedido...");

    // 🆕 try/catch/finally — protege contra falhas de rede e JSON inválido
    try {
      const resposta = await fetch('/api/comprar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: session.user.id,
          servico: servicoSelecionado.name,
          pais: paisSelecionadoParaCompra.name,
          preco: precoEmUSD,
          isCustom: isCustom,
          ddd: dddPref || null
        }),
      });

      const dados = await resposta.json();

      if (dados.error) {
        toast.error(`Erro: ${dados.error}`, { id: toastId });
      } else {
        toast.success(dados.mensagem, { id: toastId });
        router.push('/pedidos'); 
      }
    } catch (err) {
      console.error('Erro na compra:', err);
      toast.error('Não foi possível contactar o servidor. Tente novamente.', { id: toastId });
    } finally {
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
    (d) => d.includes(pesquisaDDDVIP)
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
              <button onClick={() => { setModalAberto(false); efetuarCompra(false, null); }} className="w-full bg-slate-700 hover:bg-slate-600 text-white p-4 rounded-xl flex justify-between items-center transition-colors border border-slate-600">
                <div className="text-left">
                  <span className="block font-bold">Número Normal</span>
                  <span className="text-xs text-slate-400">Gerado pelo sistema</span>
                </div>
                <span className="text-yellow-400 font-bold">$ {getPrice(servicoSelecionado.id, paisSelecionadoParaCompra.id, 'random')?.price?.toFixed(2)}</span>
              </button>

              <button onClick={handleVIPClick} className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white p-4 rounded-xl flex justify-between items-center transition-colors shadow-lg border border-purple-500">
                <div className="text-left">
                  <span className="block font-bold">Número VIP</span>
                  <span className="text-xs text-purple-200">Escolha o DDD</span>
                </div>
                <span className="text-yellow-300 font-bold">$ {getPrice(servicoSelecionado.id, paisSelecionadoParaCompra.id, 'custom')?.price?.toFixed(2)}</span>
              </button>
            </div>

            <button onClick={() => setModalAberto(false)} className="w-full text-center text-slate-400 mt-6 text-sm hover:text-white">Cancelar</button>
          </div>
        </div>
      )}

      {/* 🆕 MODAL VIP: ESCOLHA DO DDD */}
      {modalDDDAberto && servicoSelecionado && paisSelecionadoParaCompra && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-[100]">
          <div className="bg-slate-800 w-full max-w-md rounded-2xl p-6 border border-purple-500/50 shadow-2xl">
            <h3 className="text-xl font-bold text-white text-center mb-1">Escolha o DDD</h3>
            <p className="text-slate-400 text-sm text-center mb-4">
              {servicoSelecionado.name} · {paisSelecionadoParaCompra.name}
            </p>

            <div className="relative mb-4">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">🔍</span>
              <input
                type="text"
                placeholder="Buscar DDD (ex.: 84, 82)"
                value={pesquisaDDDVIP}
                onChange={(e) => setPesquisaDDDVIP(e.target.value)}
                className="w-full bg-slate-900 text-white border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 outline-none focus:border-purple-500 text-sm"
              />
            </div>

            <div className="max-h-[40vh] overflow-y-auto mb-4">
              {ddisFiltradosVIP.length > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {ddisFiltradosVIP.map((ddd) => (
                    <button
                      key={ddd}
                      onClick={() => setDddSelecionadoVIP(ddd)}
                      className={`p-3 rounded-lg border transition-all ${dddSelecionadoVIP === ddd ? 'bg-purple-600 border-purple-500 text-white shadow-lg' : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-purple-500'}`}
                    >
                      <span className="font-bold text-base">{ddd}</span>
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
                O DDD é uma preferência. O fornecedor pode entregar um número de outra região se o DDD escolhido não tiver stock.
              </p>
            </div>

            <button
              onClick={confirmarDDD}
              disabled={!dddSelecionadoVIP}
              className={`w-full font-bold py-3 rounded-xl transition-all text-sm ${!dddSelecionadoVIP ? 'bg-slate-600 text-slate-400 cursor-not-allowed' : 'bg-gradient-to-r from-purple-600 to-blue-600 text-white hover:opacity-90'}`}
            >
              {dddSelecionadoVIP ? `Obter Número (DDD ${dddSelecionadoVIP})` : 'Selecione um DDD'}
            </button>

            <button
              onClick={() => { setModalDDDAberto(false); setModalAberto(true); }}
              className="w-full text-center text-slate-400 mt-3 text-sm hover:text-white"
            >
              Voltar
            </button>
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