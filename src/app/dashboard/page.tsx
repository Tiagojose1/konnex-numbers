/* eslint-disable @next/next/no-img-element */
// src/app/dashboard/page.tsx
'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { formatarMoeda } from '@/lib/currencies';

export default function DashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [nome, setNome] = useState('');
  const [saldo, setSaldo] = useState(0);
  const [currency, setCurrency] = useState('MZN');

  useEffect(() => {
    const carregarDados = async () => {
      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
        router.push('/login');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('nome_completo, saldo, currency')
        .eq('id', session.user.id)
        .single();

      if (profile) {
        setNome(profile.nome_completo || 'Utilizador');
        setSaldo(parseFloat(profile.saldo) || 0);
        setCurrency(profile.currency || 'MZN');
      }

      setLoading(false);
    };

    carregarDados();
  }, [router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0f172a]">
        <p className="text-cyan-400 font-medium animate-pulse">
          A carregar...
        </p>
      </div>
    );
  }

  const servicosTopo = [
    { icon: '🌍', label: 'e-SIM Chamadas', link: '/esim' },
    { icon: '📱', label: 'Números Permanentes', link: '/permanentes' },
    { icon: '🪙', label: 'Recompensas', link: '/recompensas' },
    { icon: '💎', label: 'Bónus VIP', link: '/saldo' },
    { icon: '🤝', label: 'Convide Amigos', link: '/convide-amigos' },
    { icon: '🎥', label: 'Tutoriais', link: '/tutorial' },
  ];

  const servicosPopulares = [
    { nome: 'WhatsApp', preco: 3.20, icone: '💬', cor: 'text-green-400' },
    { nome: 'Insta connect', preco: 2.50, icone: '📷', cor: 'text-pink-400' },
    { nome: 'Telegram', preco: 2.50, icone: '✈️', cor: 'text-blue-400' },
    { nome: 'Facebook', preco: 2.50, icone: '📘', cor: 'text-blue-400' },
  ];

  // Estilo de vidro transparente e LIMPO (sem desfoque)
  const cardStyle =
    'bg-slate-900/40 border border-white/20 rounded-2xl shadow-lg transition-all duration-300 hover:bg-slate-900/60 hover:border-cyan-400/50';

  return (
    <div className="relative min-h-screen pb-24 font-sans text-white">

      {/* ===== IMAGEM DE FUNDO FIXA (100% VISÍVEL) ===== */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <img
          src="/dashboard-banner.png"
          alt="Konnex Numbers"
          className="w-full h-full object-cover object-top"
        />
        {/* 🆕 Overlay com tom Azul Escuro (75% de opacidade) */}
        <div className="absolute inset-0 bg-[#0f172a]/75"></div>
      </div>

      {/* ===== BANNER DE SUCESSO ===== */}
      <div className="relative z-40 bg-emerald-900/70 border-b border-emerald-500/30 text-emerald-300 text-center py-1.5 text-xs font-medium">
        ✅ Número verificado com sucesso!
      </div>

      {/* ===== CABEÇALHO TRANSPARENTE (SEM BLUR) ===== */}
      <header className="relative z-30 sticky top-0 px-4 py-3 bg-slate-900/50 border-b border-white/10 shadow-lg">

        <div className="flex items-center justify-between mb-3">

          <div className="flex items-center gap-2">
            <img
              src="/incon.png"
              alt="Konnex"
              className="h-10 w-10 object-contain drop-shadow-md"
            />

            <div className="flex flex-col">
              <span className="text-sm font-extrabold tracking-tight leading-tight">
                <span className="bg-gradient-to-r from-violet-400 via-blue-400 to-cyan-300 bg-clip-text text-transparent drop-shadow-sm">
                  Konnex
                </span>
                <span className="text-white ml-1 drop-shadow-sm">Numbers</span>
              </span>

              <span className="text-white/70 text-[10px]">
                números virtuais
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">

            <Link
              href="/notificacoes"
              className="text-white relative hover:text-cyan-400 transition-colors drop-shadow-md"
            >
              <span className="text-lg">🔔</span>
              <span className="absolute top-0 right-0 w-2 h-2 bg-red-500 rounded-full"></span>
            </Link>

            <Link
              href="/saldo"
              className="bg-yellow-400 hover:bg-yellow-500 text-slate-900 font-bold py-1.5 px-3 rounded-md text-[10px] transition-colors shadow-lg"
            >
              DEPOSITAR
            </Link>

            <Link
              href="/perfil"
              className="w-8 h-8 bg-slate-700/70 rounded-full flex items-center justify-center text-white text-xs font-bold border border-white/30"
            >
              {nome.charAt(0).toUpperCase()}
            </Link>

          </div>
        </div>

        <div className="flex items-center justify-between mt-2 pt-2 border-t border-white/20">

          <Link
            href="/menu"
            className="text-white bg-white/10 p-1.5 rounded-md hover:bg-white/20 transition-colors"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              className="w-4 h-4"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
              />
            </svg>
          </Link>

          <div className="text-right">
            <span className="text-white/80 text-[10px] font-medium block uppercase">
              Saldo Disponível:
            </span>

            <span className="text-cyan-300 font-bold text-lg drop-shadow-md">
              {formatarMoeda(saldo, currency)}
            </span>
          </div>

        </div>
      </header>

      {/* ===== CONTEÚDO PRINCIPAL ===== */}
      <main className="relative z-10 max-w-4xl mx-auto px-3 sm:px-4 pt-6">

        {/* ===== PAINEL PRINCIPAL TRANSPARENTE ===== */}
        <div className="bg-slate-900/30 rounded-3xl p-3 sm:p-5 border border-white/20 shadow-2xl mb-6">

          {/* ===== SERVIÇOS SUPERIORES / E-SIM ===== */}
          <section className="mb-4">

            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] font-extrabold text-white uppercase tracking-wider drop-shadow-sm">
                Serviços e benefícios
              </h3>

              <span className="text-[10px] text-cyan-300 font-bold">
                Explorar
              </span>
            </div>

            <div className="flex overflow-x-auto gap-3 pb-3 scrollbar-hide">

              {servicosTopo.map((item, i) => (
                <Link
                  href={item.link}
                  key={i}
                  className="flex flex-col items-center min-w-[76px] max-w-[85px] gap-2 group"
                >
                  <div className="w-12 h-12 bg-slate-800/60 rounded-2xl border border-white/20 flex items-center justify-center text-xl shadow-lg group-hover:bg-cyan-500/40 group-hover:border-cyan-400/50 transition-all">
                    {item.icon}
                  </div>

                  <span className="text-[9px] text-white text-center font-bold leading-tight drop-shadow-sm">
                    {item.label}
                  </span>
                </Link>
              ))}

            </div>
          </section>

          <div className="border-t border-white/10 my-4"></div>

          {/* ===== ACESSO RÁPIDO ===== */}
          <section className="mb-5">

            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider drop-shadow-sm">
                Acesso Rápido
              </h3>

              <span className="text-[9px] text-white/70">
                Principais opções
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">

              <Link
                href="/servicos"
                className={`${cardStyle} p-3 flex flex-col items-center justify-center text-center min-h-[78px]`}
              >
                <span className="text-xl mb-1 drop-shadow-md">🛒</span>
                <span className="font-bold text-white text-[11px] drop-shadow-sm">
                  Comprar Número
                </span>
              </Link>

              <Link
                href="/pedidos"
                className={`${cardStyle} p-3 flex flex-col items-center justify-center text-center min-h-[78px]`}
              >
                <span className="text-xl mb-1 drop-shadow-md">📋</span>
                <span className="font-bold text-white text-[11px] drop-shadow-sm">
                  Meus Pedidos
                </span>
              </Link>

              <Link
                href="/permanentes"
                className={`${cardStyle} p-3 flex flex-col items-center justify-center text-center min-h-[78px]`}
              >
                <span className="text-xl mb-1 drop-shadow-md">📱</span>
                <span className="font-bold text-white text-[11px] drop-shadow-sm">
                  Números Permanentes
                </span>
              </Link>

              <Link
                href="/historico"
                className={`${cardStyle} p-3 flex flex-col items-center justify-center text-center min-h-[78px]`}
              >
                <span className="text-xl mb-1 drop-shadow-md">🧾</span>
                <span className="font-bold text-white text-[11px] drop-shadow-sm">
                  Histórico
                </span>
              </Link>

              <Link
                href="/servicos?custom=true"
                className="relative overflow-hidden bg-yellow-500/20 p-3 rounded-2xl border border-yellow-400/60 flex flex-col items-center justify-center text-center min-h-[78px] shadow-lg hover:bg-yellow-500/30 transition-all"
              >
                <div className="absolute top-0 right-0 bg-yellow-400 text-slate-900 text-[8px] font-extrabold px-2 py-0.5 rounded-bl-lg">
                  VIP
                </div>

                <span className="text-xl mb-1 drop-shadow-md">✏️</span>

                <span className="font-bold text-white text-[11px] drop-shadow-sm">
                  Personalizar
                </span>
              </Link>

            </div>
          </section>

          <div className="border-t border-white/10 my-4"></div>

          {/* ===== SERVIÇOS POPULARES ===== */}
          <section>

            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-extrabold text-white uppercase tracking-wider drop-shadow-sm">
                Serviços Populares
              </h3>

              <Link
                href="/servicos"
                className="text-[10px] text-cyan-300 font-bold hover:text-cyan-200"
              >
                Ver todos
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2.5">

              {servicosPopulares.map((servico) => (
                <Link
                  href="/servicos"
                  key={servico.nome}
                  className={`${cardStyle} p-3 flex items-center gap-2`}
                >

                  <span className={`text-xl ${servico.cor} drop-shadow-md`}>
                    {servico.icone}
                  </span>

                  <div className="min-w-0">
                    <span className="block font-bold text-white text-[11px] truncate drop-shadow-sm">
                      {servico.nome}
                    </span>

                    <span className="block font-bold text-cyan-300 text-[9px] drop-shadow-sm">
                      {formatarMoeda(servico.preco, currency)}
                    </span>
                  </div>

                </Link>
              ))}

            </div>
          </section>

        </div>
      </main>

      {/* ===== NAVEGAÇÃO INFERIOR (TRANSPARENTE) ===== */}
      <nav className="fixed bottom-0 left-0 right-0 bg-slate-900/60 border-t border-white/10 flex justify-around py-2 px-2 shadow-2xl z-50">

        <Link
          href="/dashboard"
          className="flex flex-col items-center text-cyan-400 p-1.5"
        >
          <span className="text-lg drop-shadow-md">🏠</span>
          <span className="text-[10px] font-bold mt-0.5 drop-shadow-sm">Início</span>
        </Link>

        <Link
          href="/servicos"
          className="flex flex-col items-center text-white/70 hover:text-white transition-colors p-1.5"
        >
          <span className="text-lg drop-shadow-md">🌐</span>
          <span className="text-[10px] font-medium mt-0.5 drop-shadow-sm">Serviços</span>
        </Link>

        <Link
          href="/saldo"
          className="flex flex-col items-center text-white/70 hover:text-white transition-colors p-1.5"
        >
          <span className="text-lg drop-shadow-md">💰</span>
          <span className="text-[10px] font-medium mt-0.5 drop-shadow-sm">Saldo</span>
        </Link>

        <Link
          href="/apoio"
          className="flex flex-col items-center text-white/70 hover:text-white transition-colors p-1.5"
        >
          <span className="text-lg drop-shadow-md">🎧</span>
          <span className="text-[10px] font-medium mt-0.5 drop-shadow-sm">Apoio</span>
        </Link>

        <Link
          href="/perfil"
          className="flex flex-col items-center text-white/70 hover:text-white transition-colors p-1.5"
        >
          <span className="text-lg drop-shadow-md">👤</span>
          <span className="text-[10px] font-medium mt-0.5 drop-shadow-sm">Perfil</span>
        </Link>

      </nav>

    </div>
  );
}