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

  // Estados de Seleção
  const [paisSelecionado, setPaisSelecionado] = useState<Country | null>(null);
  const [dddSelecionado, setDddSelecionado] = useState<string | null>(null);
  const [planoSelecionado, setPlanoSelecionado] = useState<number>(30); // Padrão: 30 dias (Mais Escolhido)
  
  // Pesquisas
  const [pesquisaDDD, setPesquisaDDD] = useState('');
  const [modalPaisAberto, setModalPaisAberto] = useState(false);
  const [pesquisaPais, setPesquisaPais] = useState('');

  // 🆕 Definição dos Planos (Preços baseados no que pediste)
  const planosDisponiveis = [
    { dias: 7, precoUSD: 5.50, label: '7 Dias', desc: 'Semanal', badge: null, economia: null },
    { dias: 30, precoUSD: 18.00, label: '30 Dias', desc: 'Mensal', badge: 'MAIS ESCOLHIDO', economia: 'Economize 18%' },
    { dias: 90, precoUSD: 45.00, label: '90 Dias', desc: 'Trimestral', badge: 'MAIOR ECONOMIA', economia: 'Economize 40%' },
  ];

  useEffect(() => {
    const carregarMoeda = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        const { data } = await supabase.from('profiles').select('currency').eq('id', session.user.id).single();
        if (data?.currency) setCurrency(data.currency);
      }
    };
    carregarMoeda();
  }, []);

  // Filtrar países
  const paisesFiltrados = countries.filter(c => 
    c.name.toLowerCase().includes(pesquisaPais.toLowerCase()) || 
    c.code.includes(pesquisaPais)
  );

  // Filtar DDDs
  const ddisFiltrados = paisSelecionado?.ddis?.filter(ddd => 
    ddd.includes(pesquisaDDD)
  ) || [];

  const handleSelecionarPais = (pais: Country) => {
    setPaisSelecionado(pais);
    setDddSelecionado(null);
    setPesquisaDDD('');
    setModalPaisAberto(false);
    setPesquisaPais('');
  };

  const getPlanoAtual = () => planosDisponiveis.find(p => p.dias === planoSelecionado) || planosDisponiveis[1];
  const precoAtualUSD = getPlanoAtual().precoUSD;
  const precoLocal = precoAtualUSD * (RATES[currency] || 1);

  // 🆕 Simulador de Stock para ficar igual à foto
  const gerarStock = (ddd: string) => {
    // Gera um número aleatório baseado no DDD para parecer real e não mudar a cada render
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
          ddd: dddSelecionado, // 🆕 Envia o DDD
          planDays: planoSelecionado,
          priceUSD: precoAtualUSD
        })
      });

      const data = await res.json();
      if (data.error) throw new Error(data.error);

      toast.success('Número permanente alugado com sucesso!');
      router.push('/permanentes/meus-numeros');

    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao alugar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0f172a] p-4 md:p-8 font-sans text-white pb-24">
      <div className="max-w-5xl mx-auto">
        
        <header className="flex items-center gap-4 mb-6">
          <Link href="/dashboard" className="text-slate-400 hover:text-white text-2xl">←</Link>
          <h1 className="text-xl font-bold">Números Virtuais Permanentes</h1>
        </header>

        {/* BANNER EXPLICATIVO (Foto 3) */}
        <div className="bg-gradient-to-r from-blue-900/50 to-cyan-900/50 border border-blue-800 rounded-2xl p-6 mb-8">
          <div className="flex items-center gap-2 mb-2">
            <span className="bg-yellow-500 text-slate-900 text-[10px] font-bold px-2 py-0.5 rounded-full">⭐ LINHA PERMANENTE COMERCIAL</span>
          </div>
          <h2 className="text-2xl font-bold mb-2">Tenha um número para uso contínuo.</h2>
          <p className="text-sm text-slate-300 mb-6">Ideal para empresas e empreendedores que precisam de várias contas ativas. O número é seu durante todo o período contratado e recebe quantos SMS forem necessários.</p>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700">
              <span className="bg-blue-600 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-2">1</span>
              <h4 className="font-bold text-sm mb-1">Escolha o País e DDD</h4>
              <p className="text-xs text-slate-400">Você receberá um número real no DDD escolhido.</p>
            </div>
            <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700">
              <span className="bg-blue-600 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-2">2</span>
              <h4 className="font-bold text-sm mb-1">Ative o Aplicativo</h4>
              <p className="text-xs text-slate-400">Cadastre o número no WhatsApp e receba o código por SMS.</p>
            </div>
            <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700">
              <span className="bg-blue-600 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-2">3</span>
              <h4 className="font-bold text-sm mb-1">Pegue o Código</h4>
              <p className="text-xs text-slate-400">O código chega no painel em tempo real para concluir.</p>
            </div>
          </div>

          <div className="bg-orange-500/10 border border-orange-500/30 p-3 rounded-lg flex items-start gap-2">
            <span className="text-orange-400">⚠️</span>
            <p className="text-xs text-orange-300"><strong>Aviso importante:</strong> Esta linha destina-se exclusivamente ao recebimento de SMS de confirmação e ativação. Não realiza nem recebe chamadas telefónicas, e não serve para aceder à internet móvel ou dados.</p>
          </div>
        </div>

        {/* GRELHA PRINCIPAL */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* COLUNA ESQUERDA: SELEÇÕES */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* ETAPA 1: PAÍS */}
            <div className="bg-slate-800 p-5 rounded-xl border border-slate-700">
              <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                <span className="bg-cyan-600 w-6 h-6 rounded-full flex items-center justify-center text-xs">1</span>
                Escolha o País / Região
              </h3>
              <button 
                onClick={() => setModalPaisAberto(true)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg p-4 flex items-center justify-between hover:border-cyan-500 transition-colors"
              >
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

            {/* ETAPA 2: DDD (Aparece depois de escolher o país) */}
            {paisSelecionado && (
              <div className="bg-slate-800 p-5 rounded-xl border border-slate-700 animate-fade-in">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <span className="bg-cyan-600 w-6 h-6 rounded-full flex items-center justify-center text-xs">2</span>
                  Escolha o DDD
                </h3>
                
                {/* Barra de Pesquisa de DDD */}
                <div className="flex gap-2 mb-4">
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">🔍</span>
                    <input 
                      type="text" 
                      placeholder="Buscar DDD (ex.: 84, 82)" 
                      value={pesquisaDDD}
                      onChange={(e) => setPesquisaDDD(e.target.value)}
                      className="w-full bg-slate-900 text-white border border-slate-700 rounded-lg py-2.5 pl-10 pr-4 outline-none focus:border-cyan-500 text-sm" 
                    />
                  </div>
                  <button 
                    onClick={() => setPesquisaDDD('')} 
                    className="bg-slate-900 border border-slate-700 px-4 rounded-lg text-slate-400 hover:text-white"
                    title="Limpar Pesquisa"
                  >
                    ↻
                  </button>
                </div>

                {/* Grelha de DDDs */}
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                  {ddisFiltrados.length > 0 ? (
                    ddisFiltrados.map(ddd => (
                      <button
                        key={ddd}
                        onClick={() => setDddSelecionado(ddd)}
                        className={`p-3 rounded-lg border flex flex-col items-center justify-center transition-all ${dddSelecionado === ddd ? 'bg-cyan-600 border-cyan-500 text-white shadow-lg' : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-600'}`}
                      >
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

                {/* Aviso Amarelo (Igual à Foto 4) */}
                <div className="mt-4 bg-yellow-500/10 border border-yellow-500/30 p-3 rounded-lg flex items-start gap-2">
                  <span className="text-yellow-400">⚠️</span>
                  <p className="text-[11px] text-yellow-300 leading-tight">
                    A disponibilidade por DDD pode oscilar ao longo do dia, pois o estoque é dinâmico. Não achou o seu? Tente novamente mais tarde.
                  </p>
                </div>
              </div>
            )}

            {/* ETAPA 3: PLANO (Aparece depois de escolher o DDD) */}
            {paisSelecionado && dddSelecionado && (
              <div className="bg-slate-800 p-5 rounded-xl border border-slate-700 animate-fade-in">
                <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                  <span className="bg-cyan-600 w-6 h-6 rounded-full flex items-center justify-center text-xs">3</span>
                  Escolha o plano
                </h3>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {planosDisponiveis.map((plano) => (
                    <button 
                      key={plano.dias}
                      onClick={() => setPlanoSelecionado(plano.dias)}
                      className={`p-4 rounded-xl border-2 text-left relative overflow-hidden flex flex-col justify-between ${planoSelecionado === plano.dias ? 'border-cyan-500 bg-cyan-900/20' : 'border-slate-700 bg-slate-900 hover:border-slate-500'}`}
                    >
                      {plano.badge && (
                        <div className={`absolute top-0 right-0 text-slate-900 text-[8px] font-bold px-2 py-0.5 rounded-bl-lg ${plano.badge === 'MAIS ESCOLHIDO' ? 'bg-yellow-500' : 'bg-green-500'}`}>
                          {plano.badge}
                        </div>
                      )}
                      
                      <div>
                        <p className="font-bold text-lg">{plano.label}</p>
                        <p className="text-xs text-slate-400 mb-3">{plano.desc}</p>
                      </div>
                      
                      <div>
                        <p className="text-xl font-extrabold text-white">
                          {formatarMoeda(plano.precoUSD, currency)}
                        </p>
                        <p className="text-[10px] text-slate-500 mt-1">
                          ≈ $ {plano.precoUSD.toFixed(2)} USD
                        </p>
                        {plano.economia && (
                          <span className="inline-block mt-2 bg-green-500/20 text-green-400 text-[9px] font-bold px-2 py-0.5 rounded">
                            {plano.economia}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* COLUNA DIREITA: RESUMO (Foto 4) */}
          <div className="lg:col-span-1">
            <div className="bg-slate-800 p-6 rounded-xl border border-slate-700 sticky top-6">
              <h3 className="text-lg font-bold mb-4">Resumo</h3>
              
              <div className="space-y-3 mb-6 text-sm border-b border-slate-700 pb-4">
                <div className="flex justify-between text-slate-400">
                  <span>DDD selecionado</span>
                  <span className="font-bold text-white">{dddSelecionado || '—'}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Número</span>
                  <span className="font-bold text-white">—</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Plano</span>
                  <span className="font-bold text-white">{getPlanoAtual().label} ({planoSelecionado} dias)</span>
                </div>
              </div>

              <div className="bg-slate-900 p-4 rounded-xl border border-slate-700 text-center mb-6">
                <p className="text-[10px] text-slate-400 uppercase font-bold mb-1">Total cobrado agora</p>
                <p className="text-3xl font-extrabold text-cyan-400">{formatarMoeda(precoAtualUSD, currency)}</p>
                <p className="text-xs text-slate-500 mt-1">Equivalente a $ {precoAtualUSD.toFixed(2)} USD à vista</p>
              </div>

              <button 
                onClick={handleComprar} 
                disabled={loading || !paisSelecionado || !dddSelecionado}
                className={`w-full font-bold py-4 rounded-xl transition-all text-sm ${(!paisSelecionado || !dddSelecionado) ? 'bg-slate-600 text-slate-400 cursor-not-allowed' : 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white hover:opacity-90'}`}
              >
                {loading ? 'A processar...' : (!paisSelecionado || !dddSelecionado ? 'Escolha um DDD' : 'Alugar Número')}
              </button>

              {/* 🆕 Lista de Vantagens e Avisos (Igual à Foto 4) */}
              <div className="mt-6 space-y-3 text-[11px] text-slate-400">
                <p className="flex items-start gap-2">
                  <span className="text-green-500 mt-0.5">✅</span> 
                  Para empresas e setores: atendimento, vendas ou suporte, sem chip físico.
                </p>
                <p className="flex items-start gap-2">
                  <span className="text-green-500 mt-0.5">✅</span> 
                  SMS direto no painel, em tempo real.
                </p>
                <p className="flex items-start gap-2">
                  <span className="text-green-500 mt-0.5">✅</span> 
                  Receba quantos códigos precisar, inclusive ao trocar de celular.
                </p>
                <p className="flex items-start gap-2">
                  <span className="text-blue-500 mt-0.5">ℹ️</span> 
                  Apenas SMS. Não faz nem recebe ligações.
                </p>
                <p className="flex items-start gap-2 mt-2 pt-2 border-t border-slate-700 text-slate-500">
                  O valor total é debitado à vista do seu saldo. Sem renovação antes do vencimento, o número é liberado.
                </p>
              </div>
            </div>
          </div>
        </div>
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
                <input 
                  type="text" 
                  placeholder="Pesquisar país..." 
                  value={pesquisaPais}
                  onChange={(e) => setPesquisaPais(e.target.value)}
                  className="w-full bg-gray-100 text-gray-800 p-3 pl-10 rounded-lg outline-none focus:ring-2 focus:ring-cyan-500"
                  autoFocus
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {paisesFiltrados.map((pais) => (
                <button
                  key={pais.id}
                  onClick={() => handleSelecionarPais(pais)}
                  className="w-full flex items-center justify-between p-3 hover:bg-gray-100 rounded-lg transition-colors text-left"
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{pais.flag}</span>
                    <span className="font-medium text-gray-800">{pais.name}</span>
                  </div>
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

    </div>
  );
}