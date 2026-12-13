/* eslint-disable @next/next/no-img-element */
// src/app/permanentes/page.tsx
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { countries, Country } from '@/data/countries';
import { formatarMoeda, RATES } from '@/lib/currencies';

export default function PermanentesPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [currency, setCurrency] = useState('MZN');
  
  // 🆕 ESTADO PARA EVITAR O ERRO DE HIDRATAÇÃO
  const [isMounted, setIsMounted] = useState(false);

  const [etapa, setEtapa] = useState<1 | 2 | 3>(1);
  const [abaAtiva, setAbaAtiva] = useState<'comprar' | 'meus-numeros' | 'sms-recebidos' | 'historico'>('comprar');

  // Estados de Seleção (Compra)
  const [paisSelecionado, setPaisSelecionado] = useState<Country | null>(null);
  const [dddSelecionado, setDddSelecionado] = useState<string | null>(null);
  const [planoSelecionado, setPlanoSelecionado] = useState<number>(30);
  
  // Pesquisas
  const [pesquisaDDD, setPesquisaDDD] = useState('');
  const [modalPaisAberto, setModalPaisAberto] = useState(false);
  const [pesquisaPais, setPesquisaPais] = useState('');

  // Estados de Dados
  const [meusNumeros, setMeusNumeros] = useState<any[]>([]);
  const [mensagens, setMensagens] = useState<Record<string, any[]>>({});
  const [historico, setHistorico] = useState<any[]>([]);

  const planosDisponiveis = [
    { dias: 7, precoUSD: 5.50, label: '7 Dias', desc: 'Semanal', badge: null, economia: null },
    { dias: 30, precoUSD: 18.00, label: '30 Dias', desc: 'Mensal', badge: 'MAIS ESCOLHIDO', economia: 'Economize 18%' },
    { dias: 90, precoUSD: 45.00, label: '90 Dias', desc: 'Trimestral', badge: 'MAIOR ECONOMIA', economia: 'Economize 40%' },
  ];

  // 🆕 GARANTE QUE A PÁGINA SÓ RENDERIZA NO CLIENTE
  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    const carregarDados = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const { data } = await supabase.from('profiles').select('currency').eq('id', session.user.id).single();
        if (data?.currency) setCurrency(data.currency);
      }
    };
    carregarDados();
  }, []);

  const carregarDadosAba = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;

    const { data: rentals } = await supabase
      .from('rentals')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });
    if (rentals) setMeusNumeros(rentals);

    const { data: transacoes } = await supabase
      .from('transactions')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });
    if (transacoes) setHistorico(transacoes);
  };

  useEffect(() => {
    if (etapa === 3) carregarDadosAba();
  }, [abaAtiva, etapa]);

  useEffect(() => {
    const buscarSms = async () => {
      const novasMensagens: Record<string, any[]> = {};
      for (const rental of meusNumeros) {
        try {
          const res = await fetch('/api/rentals/sms', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ rentalId: rental.id })
          });
          const data = await res.json();
          if (data.mensagens) novasMensagens[rental.id] = data.mensagens;
        } catch (e) { console.error(e); }
      }
      setMensagens(novasMensagens);
    };

    if (etapa === 3 && abaAtiva === 'sms-recebidos' && meusNumeros.length > 0) {
      buscarSms();
      const interval = setInterval(buscarSms, 10000);
      return () => clearInterval(interval);
    }
  }, [abaAtiva, meusNumeros, etapa]);

  const paisesFiltrados = countries.filter(c => 
    c.name.toLowerCase().includes(pesquisaPais.toLowerCase()) || c.code.includes(pesquisaPais)
  );

  const ddisFiltrados = paisSelecionado?.ddis?.filter(ddd => ddd.includes(pesquisaDDD)) || [];

  const handleSelecionarPais = (pais: Country) => {
    setPaisSelecionado(pais);
    setDddSelecionado(null);
    setPesquisaDDD('');
    setModalPaisAberto(false);
    setPesquisaPais('');
  };

  const getPlanoAtual = () => planosDisponiveis.find(p => p.dias === planoSelecionado) || planosDisponiveis[1];
  const precoAtualUSD = getPlanoAtual().precoUSD;

  const gerarStock = (ddd: string) => {
    const seed = parseInt(ddd) || 10;
    return (seed % 20) + Math.floor(Math.random() * 50) + 1; 
  };

  const handleComprar = async () => {
    if (!paisSelecionado) return toast.error('Por favor, selecione um país.');
    if (!dddSelecionado) return toast.error('Por favor, selecione um DDD.');

    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return router.push('/login');

      const res = await fetch('/api/rentals/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: session.user.id,
          countryName: paisSelecionado.name,
          serviceName: 'WhatsApp (Permanente)',
          ddd: dddSelecionado,
          planDays: planoSelecionado,
          priceUSD: precoAtualUSD
        })
      });

      const data = await res.json();
      if (data.error) throw new Error(data.error);

      toast.success('Número permanente alugado com sucesso!');
      setAbaAtiva('meus-numeros');
      carregarDadosAba();

    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao alugar.');
    } finally {
      setLoading(false);
    }
  };

  // 🆕 PREVINE O ERRO DE HIDRATAÇÃO (Ecrã vermelho)
  if (!isMounted) {
    return (
      <div className="min-h-screen bg-[#0f172a] flex justify-center items-center">
        <p className="text-cyan-500 font-medium animate-pulse">A carregar...</p>
      </div>
    );
  }

  // ==========================================
  // ETAPA 1: NOVIDADE (HERO BACKGROUND)
  // ==========================================
  if (etapa === 1) {
    return (
      <div className="min-h-screen bg-[#0f172a] font-sans text-white flex flex-col items-center">
        
        <div className="w-full h-72 md:h-96 relative">
          <img src="/numero-permanente.jpeg" alt="Números Permanentes" className="w-full h-full object-cover object-top" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0f172a]/20 via-[#0f172a]/80 to-[#0f172a]"></div>
        </div>

        <div className="max-w-md w-full bg-[#1e293b] rounded-3xl p-6 md:p-8 border border-slate-700 shadow-2xl -mt-32 relative z-10 mx-4 mb-8">
          <div className="flex items-center gap-2 mb-6">
            <span className="bg-[#1e40af] text-white text-[10px] font-bold px-3 py-1 rounded-full uppercase tracking-wider flex items-center gap-1">
              ⭐ NOVIDADE
            </span>
          </div>

          <div className="flex items-center gap-4 mb-6">
            <div>
              <h2 className="text-2xl font-bold text-white">Números Permanentes</h2>
              <p className="text-slate-400 text-sm mt-1">Receba SMS <strong className="text-white">sempre que precisar</strong> durante o período contratado.</p>
            </div>
          </div>

          <div className="bg-slate-900/50 rounded-2xl p-5 border border-slate-700/50 mb-8">
            <h3 className="text-sm font-bold text-white mb-2 uppercase tracking-wide">Quando escolher este?</h3>
            <p className="text-sm text-slate-300 leading-relaxed mb-4">
              É como comprar um <strong>chip só seu</strong>, mas sem precisar colocar recarga para não perder o número e com gerenciamento centralizado. Ative o <strong>WhatsApp e qualquer outro serviço</strong> sem custo adicional (todo SMS recebido fica disponível):
            </p>
            <div className="flex flex-wrap gap-2">
              <span className="bg-white text-slate-800 font-semibold text-xs px-3 py-1.5 rounded-full">Atendimento e Vendas Fixo</span>
              <span className="bg-white text-slate-800 font-semibold text-xs px-3 py-1.5 rounded-full">WhatsApp da Empresa</span>
              <span className="bg-white text-slate-800 font-semibold text-xs px-3 py-1.5 rounded-full">Recuperar conta no futuro</span>
            </div>
          </div>

          <button onClick={() => setEtapa(2)} className="w-full bg-[#1e40af] hover:bg-blue-700 text-white font-bold py-4 rounded-xl shadow-lg transition-all text-sm flex justify-center items-center gap-2 group">
            Avançar <span className="group-hover:translate-x-1 transition-transform">→</span>
          </button>
          
          <Link href="/dashboard" className="block text-center text-xs text-slate-500 hover:text-white mt-6">
            Voltar ao Início
          </Link>
        </div>
      </div>
    );
  }

  // ==========================================
  // ETAPA 2: LINHA PERMANENTE (HERO BACKGROUND)
  // ==========================================
  if (etapa === 2) {
    return (
      <div className="min-h-screen bg-[#0f172a] font-sans text-white flex flex-col items-center">
        
        <div className="w-full h-64 md:h-80 relative">
          <img src="/numero-permanente.jpeg" alt="Números Permanentes" className="w-full h-full object-cover object-top" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0f172a]/20 via-[#0f172a]/80 to-[#0f172a]"></div>
        </div>

        <div className="max-w-2xl w-full -mt-24 relative z-10 px-4 mb-8">
          <header className="flex items-center gap-4 mb-4">
            <button onClick={() => setEtapa(1)} className="text-slate-200 hover:text-white text-2xl bg-black/30 p-1.5 rounded-full backdrop-blur-sm transition-colors">←</button>
            <h1 className="text-xl font-bold text-white drop-shadow-md">Números Virtuais Permanentes</h1>
          </header>

          <div className="bg-[#1e293b] rounded-3xl p-6 md:p-8 border border-slate-700 shadow-2xl">
            <div className="flex items-center gap-2 mb-2">
              <span className="bg-yellow-500 text-slate-900 text-[10px] font-bold px-2 py-0.5 rounded-full">⭐ LINHA PERMANENTE COMERCIAL DA K. NUMBERS</span>
            </div>
            <h2 className="text-2xl font-bold mb-2">Tenha um número para uso contínuo.</h2>
            <p className="text-sm text-slate-300 mb-6">Ideal para empresas e empreendedores que precisam de várias contas ativas. O número é seu durante todo o período contratado e recebe quantos SMS forem necessários.</p>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <div className="bg-slate-800 p-4 rounded-xl border border-slate-700">
                <span className="bg-[#1e40af] text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-2">1</span>
                <h4 className="font-bold text-sm mb-1">Escolha o País e DDD</h4>
                <p className="text-xs text-slate-400">Você receberá um número real no DDD escolhido.</p>
              </div>
              <div className="bg-slate-800 p-4 rounded-xl border border-slate-700">
                <span className="bg-[#1e40af] text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-2">2</span>
                <h4 className="font-bold text-sm mb-1">Ative o Aplicativo</h4>
                <p className="text-xs text-slate-400">Cadastre o número no WhatsApp e receba o código por SMS.</p>
              </div>
              <div className="bg-slate-800 p-4 rounded-xl border border-slate-700">
                <span className="bg-[#1e40af] text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-2">3</span>
                <h4 className="font-bold text-sm mb-1">Pegue o Código</h4>
                <p className="text-xs text-slate-400">O código chega no painel em tempo real para concluir.</p>
              </div>
            </div>

            <div className="bg-orange-500/10 border border-orange-500/30 p-4 rounded-lg flex items-start gap-2 mb-8">
              <span className="text-orange-400">⚠️</span>
              <p className="text-xs text-orange-300"><strong>Aviso importante:</strong> Esta linha destina-se exclusivamente ao recebimento de SMS de confirmação e ativação. Não realiza nem recebe chamadas telefónicas, e não serve para aceder à internet móvel ou dados.</p>
            </div>

            <button onClick={() => setEtapa(3)} className="w-full bg-[#1e40af] hover:bg-blue-700 text-white font-bold py-4 rounded-xl shadow-lg transition-all text-sm flex justify-center items-center gap-2 group">
              Acessar Números Permanentes <span className="group-hover:translate-x-1 transition-transform">→</span>
            </button>
            
            <button onClick={() => setEtapa(1)} className="w-full text-center text-xs text-slate-500 hover:text-white mt-6">
              Voltar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // ETAPA 3: APLICAÇÃO PRINCIPAL (HERO BACKGROUND)
  // ==========================================
  return (
    <div className="min-h-screen bg-[#0f172a] font-sans text-white pb-24">
      
      {/* 🖼️ HERO SECTION (Fundo no Topo) */}
      <div className="w-full h-48 md:h-64 relative">
        <img src="/numero-permanente.jpeg" alt="Números Permanentes" className="w-full h-full object-cover object-top" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0f172a]/20 via-[#0f172a]/80 to-[#0f172a]"></div>
        
        {/* CABEÇALHO DA APP (Sobreposto à imagem) */}
        <header className="absolute top-0 left-0 right-0 p-4 md:p-6 flex items-center justify-between z-20">
          <div className="flex items-center gap-3">
            <button onClick={() => setEtapa(2)} className="text-slate-200 hover:text-white text-2xl bg-black/30 p-1.5 rounded-full backdrop-blur-sm transition-colors">←</button>
            <h1 className="text-lg font-bold text-white drop-shadow-md">Números Virtuais Permanentes</h1>
          </div>
          {abaAtiva === 'meus-numeros' && (
            <button onClick={() => setAbaAtiva('comprar')} className="bg-[#1e40af] text-white font-bold py-2 px-4 rounded-lg text-sm hover:bg-blue-700 transition-colors shadow-lg">
              + Comprar Número
            </button>
          )}
        </header>
      </div>

      {/* CONTEÚDO PRINCIPAL (Puxado para cima) */}
      <div className="max-w-5xl mx-auto px-4 -mt-16 relative z-10">
        
        {/* =========================================
            ABA: COMPRAR NÚMERO
            ========================================= */}
        {abaAtiva === 'comprar' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-slate-800 p-5 rounded-xl border border-slate-700">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <span className="bg-cyan-600 w-6 h-6 rounded-full flex items-center justify-center text-xs">1</span>
                  Escolha o País / Região
                </h3>
                <button onClick={() => setModalPaisAberto(true)} className="w-full bg-slate-900 border border-slate-700 rounded-lg p-4 flex items-center justify-between hover:border-cyan-500 transition-colors">
                  {paisSelecionado ? (
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{paisSelecionado.flag}</span>
                      <span className="font-bold">{paisSelecionado.name} ({paisSelecionado.code})</span>
                    </div>
                  ) : (
                    <span className="text-slate-400">Clique para escolher o país...</span>
                  )}
                  <span className="text-slate-500">▼</span>
                </button>
              </div>

              {paisSelecionado && (
                <div className="bg-slate-800 p-5 rounded-xl border border-slate-700 animate-fade-in">
                  <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <span className="bg-cyan-600 w-6 h-6 rounded-full flex items-center justify-center text-xs">2</span>
                    Escolha o DDD
                  </h3>
                  <div className="flex gap-2 mb-4">
                    <div className="relative flex-1">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">🔍</span>
                      <input type="text" placeholder="Buscar DDD (ex.: 84, 82)" value={pesquisaDDD} onChange={(e) => setPesquisaDDD(e.target.value)} className="w-full bg-slate-900 text-white border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 outline-none focus:border-cyan-500 text-sm" />
                    </div>
                    <button onClick={() => setPesquisaDDD('')} className="bg-slate-900 border border-slate-700 px-4 rounded-lg text-slate-400 hover:text-white">↻</button>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                    {ddisFiltrados.length > 0 ? (
                      ddisFiltrados.map(ddd => (
                        <button key={ddd} onClick={() => setDddSelecionado(ddd)} className={`p-3 rounded-lg border flex flex-col items-center justify-center transition-all ${dddSelecionado === ddd ? 'bg-cyan-600 border-cyan-500 text-white shadow-lg' : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-600'}`}>
                          <span className="font-bold text-lg">{ddd}</span>
                          <span className="text-[10px] opacity-70">{gerarStock(ddd)} disp.</span>
                        </button>
                      ))
                    ) : (
                      <div className="col-span-full p-4 text-center bg-slate-900 rounded-lg border border-slate-700">
                        <p className="text-sm text-slate-400">Nenhum DDD encontrado com &quot;{pesquisaDDD}&quot;.</p>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 bg-yellow-500/10 border border-yellow-500/30 p-3 rounded-lg flex items-start gap-2">
                    <span className="text-yellow-400">⚠️</span>
                    <p className="text-[11px] text-yellow-300 leading-tight">A disponibilidade por DDD pode oscilar ao longo do dia, pois o estoque é dinâmico. Não achou o seu? Tente novamente mais tarde.</p>
                  </div>
                </div>
              )}

              {paisSelecionado && dddSelecionado && (
                <div className="bg-slate-800 p-5 rounded-xl border border-slate-700 animate-fade-in">
                  <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <span className="bg-cyan-600 w-6 h-6 rounded-full flex items-center justify-center text-xs">3</span>
                    Escolha o plano
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {planosDisponiveis.map((plano) => (
                      <button key={plano.dias} onClick={() => setPlanoSelecionado(plano.dias)} className={`p-4 rounded-xl border-2 text-left relative overflow-hidden flex flex-col justify-between ${planoSelecionado === plano.dias ? 'border-cyan-500 bg-cyan-900/20' : 'border-slate-700 bg-slate-900 hover:border-slate-500'}`}>
                        {plano.badge && (<div className={`absolute top-0 right-0 text-slate-900 text-[8px] font-bold px-2 py-0.5 rounded-bl-lg ${plano.badge === 'MAIS ESCOLHIDO' ? 'bg-yellow-500' : 'bg-green-500'}`}>{plano.badge}</div>)}
                        <div>
                          <p className="font-bold text-lg">{plano.label}</p>
                          <p className="text-xs text-slate-400 mb-3">{plano.desc}</p>
                        </div>
                        <div>
                          <p className="text-xl font-extrabold text-white">{formatarMoeda(plano.precoUSD, currency)}</p>
                          <p className="text-[10px] text-slate-500 mt-1">≈ $ {plano.precoUSD.toFixed(2)} USD</p>
                          {plano.economia && (<span className="inline-block mt-2 bg-green-500/20 text-green-400 text-[9px] font-bold px-2 py-0.5 rounded">{plano.economia}</span>)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-1">
              <div className="bg-slate-800 p-6 rounded-xl border border-slate-700 sticky top-6">
                <h3 className="text-lg font-bold mb-4">Resumo</h3>
                <div className="space-y-3 mb-6 text-sm border-b border-slate-700 pb-4">
                  <div className="flex justify-between text-slate-400"><span>DDD selecionado</span><span className="font-bold text-white">{dddSelecionado || '—'}</span></div>
                  <div className="flex justify-between text-slate-400"><span>Número</span><span className="font-bold text-white">—</span></div>
                  <div className="flex justify-between text-slate-400"><span>Plano</span><span className="font-bold text-white">{getPlanoAtual().label} ({planoSelecionado} dias)</span></div>
                </div>
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-700 text-center mb-6">
                  <p className="text-[10px] text-slate-400 uppercase font-bold mb-1">Total cobrado agora</p>
                  <p className="text-3xl font-extrabold text-cyan-400">{formatarMoeda(precoAtualUSD, currency)}</p>
                  <p className="text-xs text-slate-500 mt-1">Equivalente a $ {precoAtualUSD.toFixed(2)} USD à vista</p>
                </div>
                <button onClick={handleComprar} disabled={loading || !paisSelecionado || !dddSelecionado} className={`w-full font-bold py-4 rounded-xl transition-all text-sm ${(!paisSelecionado || !dddSelecionado) ? 'bg-slate-600 text-slate-400 cursor-not-allowed' : 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white hover:opacity-90'}`}>
                  {loading ? 'A processar...' : (!paisSelecionado || !dddSelecionado ? 'Escolha um DDD' : 'Alugar Número')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================
            ABA: MEUS NÚMEROS
            ========================================= */}
        {abaAtiva === 'meus-numeros' && (
          <div className="space-y-4 animate-fade-in">
            {meusNumeros.length === 0 ? (
              <div className="text-center bg-slate-800 p-12 rounded-2xl border border-slate-700">
                <span className="text-5xl mb-4 block">📭</span>
                <h2 className="text-xl font-bold mb-2">Nenhum número ativo</h2>
                <p className="text-slate-400">Você ainda não alugou nenhum número permanente.</p>
              </div>
            ) : (
              <div className="bg-slate-800 rounded-2xl border border-slate-700 overflow-hidden shadow-xl">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#1e40af] text-white text-xs uppercase tracking-wider">
                    <tr>
                      <th className="p-4 font-bold">Número</th>
                      <th className="p-4 font-bold">Status</th>
                      <th className="p-4 font-bold">Plano</th>
                      <th className="p-4 font-bold">Data de Compra</th>
                      <th className="p-4 font-bold">Expira em</th>
                      <th className="p-4 font-bold">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700 text-sm">
                    {meusNumeros.map(rental => {
                      const isAtivo = new Date(rental.expires_at) > new Date() && rental.status === 'active';
                      const isExpirado = new Date(rental.expires_at) <= new Date() || rental.status === 'expired';
                      const isCancelado = rental.status === 'cancelled';

                      let statusText = 'Ativo';
                      let statusColor = 'bg-green-500/20 text-green-400';
                      if (isExpirado) { statusText = 'Inativo'; statusColor = 'bg-gray-500/20 text-gray-400'; }
                      if (isCancelado) { statusText = 'Cancelado'; statusColor = 'bg-red-500/20 text-red-400'; }

                      return (
                        <tr key={rental.id} className="hover:bg-slate-750 transition-colors">
                          <td className="p-4 font-mono font-bold text-white">{rental.phone_number}</td>
                          <td className="p-4">
                            <span className={`px-2 py-1 rounded-md text-[10px] font-bold uppercase ${statusColor}`}>
                              {statusText}
                            </span>
                          </td>
                          <td className="p-4 text-slate-300">{rental.plan_days} Dias</td>
                          <td className="p-4 text-slate-400 text-xs">{new Date(rental.created_at).toLocaleString('pt-PT')}</td>
                          <td className="p-4 text-slate-400 text-xs">{new Date(rental.expires_at).toLocaleString('pt-PT')}</td>
                          <td className="p-4">
                            {isAtivo && (
                              <button onClick={() => setAbaAtiva('sms-recebidos')} className="bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold py-1.5 px-3 rounded transition-colors">
                                Ver SMS
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* =========================================
            ABA: SMS RECEBIDOS
            ========================================= */}
        {abaAtiva === 'sms-recebidos' && (
          <div className="bg-slate-800 rounded-2xl border border-slate-700 overflow-hidden shadow-2xl animate-fade-in">
            <div className="bg-[#1e40af] px-6 py-4 border-b border-slate-700 flex justify-between items-center">
              <div>
                <h2 className="text-lg font-bold text-white">SMS Recebidos</h2>
                <p className="text-xs text-blue-200">Todos os códigos OTP dos seus números permanentes.</p>
              </div>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-900 text-slate-400 text-[10px] uppercase tracking-wider">
                  <tr>
                    <th className="p-4 border-b border-slate-700">Número</th>
                    <th className="p-4 border-b border-slate-700">Estado do Número</th>
                    <th className="p-4 border-b border-slate-700">SMS</th>
                    <th className="p-4 border-b border-slate-700">Ação</th>
                    <th className="p-4 border-b border-slate-700">País</th>
                    <th className="p-4 border-b border-slate-700">Serviço</th>
                    <th className="p-4 border-b border-slate-700">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700">
                  {meusNumeros.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-slate-500">Nenhum número ativo para receber SMS.</td></tr>
                  ) : (
                    meusNumeros.map(rental => {
                      const msgs = mensagens[rental.id] || [];
                      const isAtivo = new Date(rental.expires_at) > new Date() && rental.status === 'active';

                      if (msgs.length === 0) {
                        return (
                          <tr key={rental.id} className="hover:bg-slate-750">
                            <td className="p-4 font-mono text-white">{rental.phone_number}</td>
                            <td className="p-4"><span className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${isAtivo ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}`}>{isAtivo ? 'Ativo' : 'Inativo'}</span></td>
                            <td className="p-4 text-yellow-500 text-sm italic animate-pulse">A aguardar SMS...</td>
                            <td className="p-4">—</td>
                            <td className="p-4 text-slate-300">{rental.country}</td>
                            <td className="p-4 text-slate-300">{rental.service}</td>
                            <td className="p-4 text-slate-500 text-xs">—</td>
                          </tr>
                        );
                      }

                      return msgs.map((msg, i) => (
                        <tr key={`${rental.id}-${i}`} className="hover:bg-slate-750">
                          <td className="p-4 font-mono text-white">{rental.phone_number}</td>
                          <td className="p-4"><span className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${isAtivo ? 'bg-green-500/20 text-green-400' : 'bg-gray-500/20 text-gray-400'}`}>{isAtivo ? 'Ativo' : 'Inativo'}</span></td>
                          <td className="p-4">
                            <span className="font-mono font-bold text-lg text-green-400 bg-green-500/10 px-2 py-1 rounded">
                              {msg.code || msg.text || JSON.stringify(msg)}
                            </span>
                          </td>
                          <td className="p-4">
                            <button onClick={() => { navigator.clipboard.writeText(msg.code || msg.text || ''); toast.success('Copiado!'); }} className="bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold py-1.5 px-3 rounded transition-colors">
                              Copiar
                            </button>
                          </td>
                          <td className="p-4 text-slate-300">{rental.country}</td>
                          <td className="p-4 text-slate-300">{rental.service}</td>
                          <td className="p-4 text-slate-500 text-xs">{new Date().toLocaleString('pt-PT')}</td>
                        </tr>
                      ));
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =========================================
            ABA: HISTÓRICO
            ========================================= */}
        {abaAtiva === 'historico' && (
          <div className="bg-slate-800 rounded-2xl border border-slate-700 overflow-hidden shadow-2xl animate-fade-in">
            <div className="bg-[#1e40af] px-6 py-4 border-b border-slate-700">
              <h2 className="text-lg font-bold text-white">Histórico Financeiro</h2>
              <p className="text-xs text-blue-200">Todos os seus pagamentos, renovações e reembolsos.</p>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-900 text-slate-400 text-[10px] uppercase tracking-wider">
                  <tr>
                    <th className="p-4 border-b border-slate-700">Data</th>
                    <th className="p-4 border-b border-slate-700">Tipo</th>
                    <th className="p-4 border-b border-slate-700">Descrição</th>
                    <th className="p-4 border-b border-slate-700">Método</th>
                    <th className="p-4 border-b border-slate-700">Valor</th>
                    <th className="p-4 border-b border-slate-700">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700">
                  {historico.length === 0 ? (
                    <tr><td colSpan={6} className="p-8 text-center text-slate-500">Nenhuma transação registada.</td></tr>
                  ) : (
                    historico.map(t => (
                      <tr key={t.id} className="hover:bg-slate-750">
                        <td className="p-4 text-slate-400 text-xs">{new Date(t.created_at).toLocaleString('pt-PT')}</td>
                        <td className="p-4 text-white font-medium">{t.tipo}</td>
                        <td className="p-4 text-slate-300">{t.metodo || 'Sistema'}</td>
                        <td className={`p-4 font-bold ${t.valor > 0 ? 'text-green-400' : 'text-white'}`}>
                          {t.valor > 0 ? '+' : ''}{formatarMoeda(t.valor, currency)}
                        </td>
                        <td className="p-4">
                          <span className={`px-2 py-1 rounded text-[10px] font-bold ${t.status === 'Aprovado' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>

      {/* MODAL DE SELEÇÃO DE PAÍS */}
      {modalPaisAberto && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl flex flex-col max-h-[80vh] overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-gray-800">Selecione o País</h3>
              <button onClick={() => setModalPaisAberto(false)} className="text-gray-500 hover:text-gray-800 text-2xl">&times;</button>
            </div>
            <div className="p-4 bg-white border-b border-gray-100">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">🔍</span>
                <input type="text" placeholder="Pesquisar país..." value={pesquisaPais} onChange={(e) => setPesquisaPais(e.target.value)} className="w-full bg-gray-100 text-gray-800 p-3 pl-10 rounded-lg outline-none focus:ring-2 focus:ring-cyan-500" autoFocus />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {paisesFiltrados.map((pais) => (
                <button key={pais.id} onClick={() => handleSelecionarPais(pais)} className="w-full flex items-center justify-between p-3 hover:bg-gray-100 rounded-lg transition-colors text-left">
                  <div className="flex items-center gap-3"><span className="text-2xl">{pais.flag}</span><span className="font-medium text-gray-800">{pais.name}</span></div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-500 font-mono">{pais.code}</span>
                    {paisSelecionado?.id === pais.id && <span className="text-cyan-600 font-bold">✓</span>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MENU INFERIOR FIXO (FLUTUANTE) */}
      {etapa === 3 && (
        <div className="fixed bottom-0 left-0 right-0 bg-[#0f172a] border-t border-slate-800 flex justify-around items-end py-2 px-2 shadow-2xl z-[90]">
          
          <button 
            onClick={() => setAbaAtiva('meus-numeros')} 
            className={`flex flex-col items-center p-2 transition-all ${abaAtiva === 'meus-numeros' ? 'text-cyan-400' : 'text-slate-400 hover:text-white'}`}
          >
            <span className="text-xl mb-1">📱</span>
            <span className="text-[10px] font-bold">Meus Números</span>
          </button>

          <button 
            onClick={() => setAbaAtiva('comprar')} 
            className={`flex flex-col items-center justify-center w-14 h-14 bg-blue-600 text-white rounded-full -translate-y-4 shadow-[0_4px_20px_rgba(37,99,235,0.4)] border-4 border-[#0f172a] transition-transform ${abaAtiva === 'comprar' ? 'scale-110 bg-blue-500' : 'hover:bg-blue-500'}`}
          >
            <span className="text-3xl font-light leading-none -mt-1">+</span>
          </button>

          <button 
            onClick={() => setAbaAtiva('sms-recebidos')} 
            className={`flex flex-col items-center p-2 transition-all ${abaAtiva === 'sms-recebidos' ? 'text-cyan-400' : 'text-slate-400 hover:text-white'}`}
          >
            <span className="text-xl mb-1">💬</span>
            <span className="text-[10px] font-bold">SMS</span>
          </button>

          <button 
            onClick={() => setAbaAtiva('historico')} 
            className={`flex flex-col items-center p-2 transition-all ${abaAtiva === 'historico' ? 'text-cyan-400' : 'text-slate-400 hover:text-white'}`}
          >
            <span className="text-xl mb-1">📜</span>
            <span className="text-[10px] font-bold">Histórico</span>
          </button>
        </div>
      )}

    </div>
  );
}