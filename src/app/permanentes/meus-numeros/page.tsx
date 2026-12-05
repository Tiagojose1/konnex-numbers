/* eslint-disable @next/next/no-img-element */
// src/app/permanentes/meus-numeros/page.tsx
'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';

interface Rental {
  id: string;
  phone_number: string;
  service: string;
  expires_at: string;
}

export default function MeusNumerosPage() {
  const [rentals, setRentals] = useState<Rental[]>([]);
  const [loading, setLoading] = useState(true);
  const [mensagens, setMensagens] = useState<Record<string, any[]>>({});

  useEffect(() => {
    const carregar = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const { data } = await supabase
        .from('rentals')
        .select('*')
        .eq('user_id', session.user.id)
        .eq('status', 'active')
        .order('created_at', { ascending: false });

      if (data) setRentals(data);
      setLoading(false);
    };
    carregar();
  }, []);

  // Loop para buscar SMS a cada 10 segundos
  useEffect(() => {
    const buscarSms = async () => {
      const novasMensagens: Record<string, any[]> = {};
      for (const rental of rentals) {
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

    if (rentals.length > 0) {
      buscarSms();
      const interval = setInterval(buscarSms, 10000); // 10 segundos
      return () => clearInterval(interval);
    }
  }, [rentals]);

  return (
    <div className="min-h-screen bg-[#0f172a] p-4 text-white pb-24 font-sans">
      <header className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <Link href="/permanentes" className="text-slate-400 hover:text-white text-2xl">←</Link>
          <h1 className="text-xl font-bold">Meus Números</h1>
        </div>
        <Link href="/permanentes" className="bg-cyan-600 text-white text-xs px-3 py-1.5 rounded-lg font-bold">
          + Novo
        </Link>
      </header>

      {loading ? (
        <p className="text-center text-slate-400">A carregar...</p>
      ) : rentals.length === 0 ? (
        <div className="text-center bg-slate-800 p-8 rounded-xl border border-slate-700">
          <span className="text-4xl mb-2 block">📭</span>
          <p className="text-slate-400">Ainda não alugou nenhum número.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {rentals.map(rental => (
            <div key={rental.id} className="bg-slate-800 rounded-2xl p-5 border border-slate-700 shadow-lg">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-lg font-bold text-cyan-400">{rental.service}</h3>
                  <p className="text-xs text-slate-400">Expira a: {new Date(rental.expires_at).toLocaleDateString('pt-PT')}</p>
                </div>
                <div className="bg-slate-900 px-3 py-2 rounded-lg text-center border border-slate-700">
                  <p className="text-[10px] text-slate-400 uppercase font-bold mb-1">O seu número</p>
                  <p className="font-mono text-lg font-bold">{rental.phone_number}</p>
                </div>
              </div>

              <div className="bg-slate-900 rounded-xl p-4 min-h-[100px] border border-slate-700">
                <p className="text-xs font-bold text-slate-400 mb-2 uppercase">SMS Recebidos</p>
                {mensagens[rental.id] && mensagens[rental.id].length > 0 ? (
                  <div className="space-y-2">
                    {mensagens[rental.id].map((msg, i) => (
                      <div key={i} className="bg-slate-800 p-2 rounded border border-slate-700 text-sm font-mono text-green-400">
                        {msg.text || msg.code || JSON.stringify(msg)}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic animate-pulse">A aguardar SMS...</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}