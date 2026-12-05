/* eslint-disable @next/next/no-img-element */
// src/app/permanentes/page.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { countries } from '@/data/countries';
import { services } from '@/data/services';

export default function PermanentesPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const [paisSelecionado, setPaisSelecionado] = useState('Moçambique');
  const [servicoSelecionado, setServicoSelecionado] = useState('WhatsApp');
  const [planoSelecionado, setPlanoSelecionado] = useState<number>(30);

  // Preços fictícios em USD (podes ajustar ou calcular dinamicamente)
  const precoBase = 8.00; 
  const fatorPreco = planoSelecionado === 7 ? 0.4 : planoSelecionado === 30 ? 1 : 2.5;
  const precoTotalUSD = precoBase * fatorPreco;

  const handleComprar = async () => {
    setLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return router.push('/login');

      const res = await fetch('/api/rentals/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: session.user.id,
          countryName: paisSelecionado,
          serviceName: servicoSelecionado,
          planDays: planoSelecionado,
          priceUSD: precoTotalUSD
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
    <div className="min-h-screen bg-[#0f172a] p-4 text-white pb-24 font-sans">
      <header className="flex items-center gap-4 mb-6">
        <Link href="/dashboard" className="text-slate-400 hover:text-white text-2xl">←</Link>
        <h1 className="text-xl font-bold">Números Permanentes</h1>
      </header>

      <div className="max-w-md mx-auto bg-slate-800 rounded-2xl p-6 border border-slate-700 shadow-xl">
        <div className="text-center mb-6">
          <span className="text-4xl">📱</span>
          <h2 className="text-lg font-bold mt-2">Ative o seu WhatsApp permanentemente</h2>
          <p className="text-xs text-slate-400 mt-1">Receba quantos SMS precisar durante o período.</p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1 uppercase">País / Região</label>
            <select value={paisSelecionado} onChange={(e) => setPaisSelecionado(e.target.value)} className="w-full p-3 bg-slate-900 border border-slate-700 rounded-xl text-white outline-none">
              {countries.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1 uppercase">Aplicativo</label>
            <select value={servicoSelecionado} onChange={(e) => setServicoSelecionado(e.target.value)} className="w-full p-3 bg-slate-900 border border-slate-700 rounded-xl text-white outline-none">
              {services.filter(s => ['social', 'technology'].includes(s.category)).map(s => (
                <option key={s.id} value={s.name}>{s.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-400 mb-1 uppercase">Escolha o Plano</label>
            <div className="grid grid-cols-3 gap-2">
              {[7, 30, 90].map(dias => (
                <button
                  key={dias}
                  onClick={() => setPlanoSelecionado(dias)}
                  className={`py-3 rounded-xl border flex flex-col items-center ${planoSelecionado === dias ? 'bg-cyan-600 border-cyan-500' : 'bg-slate-900 border-slate-700'}`}
                >
                  <span className="font-bold">{dias} Dias</span>
                  <span className="text-[10px] text-slate-300">${(precoBase * (dias === 7 ? 0.4 : dias === 30 ? 1 : 2.5)).toFixed(2)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 p-4 rounded-xl border border-slate-700 flex justify-between items-center mt-6">
            <span className="text-sm text-slate-400">Total a pagar:</span>
            <span className="text-xl font-bold text-green-400">$ {precoTotalUSD.toFixed(2)}</span>
          </div>

          <button onClick={handleComprar} disabled={loading} className="w-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold py-4 rounded-xl mt-4 hover:opacity-90 disabled:opacity-50">
            {loading ? 'A processar...' : 'Alugar Número'}
          </button>
        </div>
      </div>
    </div>
  );
}