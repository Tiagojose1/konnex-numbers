/* eslint-disable @next/next/no-img-element */
// src/app/esim/painel/page.tsx
'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function EsimPainelPage() {
  const [abaAtiva, setAbaAtiva] = useState<'planos' | 'meus-esims' | 'sms' | 'chamadas'>('planos');

  return (
    <div className="min-h-screen bg-[#0f172a] pb-24 font-sans text-white">
      
      {/* CABEÇALHO */}
      <header className="bg-[#0f172a] sticky top-0 z-50 px-4 py-4 border-b border-slate-800 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <Link href="/dashboard" className="text-slate-400 hover:text-white text-xl">←</Link>
          <h1 className="text-lg font-bold bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
            K. eSIM Center
          </h1>
        </div>
        <div className="bg-slate-800 px-3 py-1.5 rounded-full border border-slate-700 text-xs font-bold text-cyan-400">
          Saldo: 0.00 GB
        </div>
      </header>

      <div className="max-w-4xl mx-auto p-4">
        
        {/* ===== ABA: COMPRAR PLANOS (Países, GB, Voz, SMS) ===== */}
        {abaAtiva === 'planos' && (
          <div className="space-y-4 animate-fade-in">
            <div className="bg-[#1e293b] p-5 rounded-2xl border border-slate-700">
              <h2 className="text-sm font-bold mb-2">Escolha o seu Destino</h2>
              <p className="text-xs text-slate-400 mb-4">Planos de Internet, Voz e SMS globais.</p>
              
              {/* Lista de Países e Planos (Mockup) */}
              <div className="space-y-3">
                {/* Plano 1 */}
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-700 hover:border-cyan-500 transition-colors cursor-pointer">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">🇲🇿</span>
                      <div>
                        <p className="font-bold text-white text-sm">Moçambique</p>
                        <p className="text-[10px] text-slate-400">Rede: Vodacom / Tmcel</p>
                      </div>
                    </div>
                    <span className="font-extrabold text-cyan-400 text-lg">350 MT</span>
                  </div>
                  <div className="flex gap-2 mt-3">
                    <span className="bg-slate-800 text-slate-300 text-[10px] px-2 py-1 rounded">📶 5 GB Internet</span>
                    <span className="bg-slate-800 text-slate-300 text-[10px] px-2 py-1 rounded">📞 50 min Voz</span>
                    <span className="bg-slate-800 text-slate-300 text-[10px] px-2 py-1 rounded">💬 100 SMS</span>
                  </div>
                </div>

                {/* Plano 2 */}
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-700 hover:border-cyan-500 transition-colors cursor-pointer">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">🇧🇷</span>
                      <div>
                        <p className="font-bold text-white text-sm">Brasil</p>
                        <p className="text-[10px] text-slate-400">Rede: Vivo / Claro</p>
                      </div>
                    </div>
                    <span className="font-extrabold text-cyan-400 text-lg">450 MT</span>
                  </div>
                  <div className="flex gap-2 mt-3">
                    <span className="bg-slate-800 text-slate-300 text-[10px] px-2 py-1 rounded">📶 10 GB Internet</span>
                    <span className="bg-slate-800 text-slate-300 text-[10px] px-2 py-1 rounded">📞 Ilimitado</span>
                  </div>
                </div>

                {/* Plano 3 */}
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-700 hover:border-cyan-500 transition-colors cursor-pointer">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">🌍</span>
                      <div>
                        <p className="font-bold text-white text-sm">Global (Europa e Ásia)</p>
                        <p className="text-[10px] text-slate-400">Cobertura em 45 países</p>
                      </div>
                    </div>
                    <span className="font-extrabold text-cyan-400 text-lg">1,200 MT</span>
                  </div>
                  <div className="flex gap-2 mt-3">
                    <span className="bg-slate-800 text-slate-300 text-[10px] px-2 py-1 rounded">📶 20 GB Internet</span>
                    <span className="bg-slate-800 text-slate-300 text-[10px] px-2 py-1 rounded">📞 200 min Voz</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===== ABA: MEUS ESIMS ===== */}
        {abaAtiva === 'meus-esims' && (
          <div className="space-y-4 animate-fade-in text-center py-10">
            <span className="text-5xl mb-4 block">📭</span>
            <h2 className="text-xl font-bold mb-2">Nenhum eSIM Ativo</h2>
            <p className="text-slate-400 text-sm mb-6">Compre um plano na aba "Loja" para começar.</p>
            <button onClick={() => setAbaAtiva('planos')} className="bg-[#1e40af] hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-xl transition-colors">
              Ir para a Loja
            </button>
          </div>
        )}

        {/* ===== ABA: SMS ===== */}
        {abaAtiva === 'sms' && (
          <div className="space-y-4 animate-fade-in">
            <div className="bg-[#1e293b] p-5 rounded-2xl border border-slate-700">
              <h2 className="text-sm font-bold text-white mb-4">Caixa de Entrada SMS</h2>
              
              <div className="space-y-3">
                {/* Mockup SMS */}
                <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 flex gap-3">
                  <div className="w-10 h-10 bg-cyan-900/50 rounded-full flex items-center justify-center text-cyan-400 font-bold flex-shrink-0">
                    W
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-bold text-white text-sm">WhatsApp</span>
                      <span className="text-[10px] text-slate-500">Agora mesmo</span>
                    </div>
                    <p className="text-slate-300 text-sm">O seu código de verificação é <strong className="text-green-400">482-910</strong>. Não compartilhe com ninguém.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===== ABA: CHAMADAS ===== */}
        {abaAtiva === 'chamadas' && (
          <div className="space-y-4 animate-fade-in">
             <div className="bg-[#1e293b] p-5 rounded-2xl border border-slate-700">
              <h2 className="text-sm font-bold text-white mb-4">Registo de Chamadas</h2>
              
              <div className="space-y-3">
                 {/* Mockup Chamada */}
                 <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 flex justify-between items-center">
                  <div className="flex gap-3 items-center">
                    <div className="w-10 h-10 bg-green-900/50 rounded-full flex items-center justify-center text-green-400 text-lg">
                      ↗
                    </div>
                    <div>
                      <p className="font-bold text-white text-sm">+258 84 123 4567</p>
                      <p className="text-xs text-slate-400">Hoje, 14:30 • 03 min 12 s</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-slate-400 bg-slate-800 px-2 py-1 rounded">Saída</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MENU INFERIOR (Navegação do eSIM) */}
      <div className="fixed bottom-0 left-0 right-0 bg-[#0f172a] border-t border-slate-800 flex justify-around items-end py-2 px-2 shadow-2xl z-[90]">
        <button onClick={() => setAbaAtiva('planos')} className={`flex flex-col items-center p-2 ${abaAtiva === 'planos' ? 'text-cyan-400' : 'text-slate-400'}`}>
          <span className="text-xl mb-1">🌍</span>
          <span className="text-[10px] font-bold">Loja</span>
        </button>
        
        <button onClick={() => setAbaAtiva('meus-esims')} className={`flex flex-col items-center p-2 ${abaAtiva === 'meus-esims' ? 'text-cyan-400' : 'text-slate-400'}`}>
          <span className="text-xl mb-1">📱</span>
          <span className="text-[10px] font-bold">Meus eSIMs</span>
        </button>

        <button onClick={() => setAbaAtiva('sms')} className={`flex flex-col items-center p-2 ${abaAtiva === 'sms' ? 'text-cyan-400' : 'text-slate-400'}`}>
          <span className="text-xl mb-1">💬</span>
          <span className="text-[10px] font-bold">SMS</span>
        </button>

        <button onClick={() => setAbaAtiva('chamadas')} className={`flex flex-col items-center p-2 ${abaAtiva === 'chamadas' ? 'text-cyan-400' : 'text-slate-400'}`}>
          <span className="text-xl mb-1">📞</span>
          <span className="text-[10px] font-bold">Chamadas</span>
        </button>
      </div>
    </div>
  );
}