/* eslint-disable @next/next/no-img-element */
// src/app/esim/page.tsx
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

export default function EsimWelcomePage() {
  const router = useRouter();

  const handleContinuar = () => {
    router.push('/esim/painel'); // Redireciona para o Painel Principal do eSIM
    toast.info('A carregar ambiente eSIM...');
  };

  return (
    <div className="min-h-screen bg-[#0f172a] flex flex-col items-center justify-center p-6 font-sans text-white">
      
      {/* 🆕 IMAGEM DO eSIM (Ajustada para não cortar e manter proporção) */}
      <div className="w-full max-w-sm mx-auto rounded-3xl overflow-hidden shadow-[0_0_50px_rgba(34,211,238,0.15)] mb-8 border border-slate-700/50">
        <img 
          src="/eSIM.jpeg" 
          alt="eSIM Konnex" 
          className="w-full h-auto block" 
        />
      </div>

      {/* MENSAGEM DE BOAS VINDAS */}
      <div className="text-center max-w-md">
        <h1 className="text-3xl font-extrabold mb-4 bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
          Conecte-se sem limites.
        </h1>
        <p className="text-slate-400 text-sm leading-relaxed mb-8">
          Bem-vindo à era do eSIM. Esqueça os cartões físicos e ative a sua linha digital em segundos. 
          Tenha acesso à internet e chamadas internacionais com a máxima segurança e praticidade, diretamente no seu telemóvel.
        </p>

        {/* BOTÃO SEGUINTE */}
        <button 
          onClick={handleContinuar}
          className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold py-4 rounded-xl shadow-lg hover:opacity-90 transition-all text-sm group"
        >
          Entrar no Painel eSIM
          <span className="group-hover:translate-x-1 transition-transform">→</span>
        </button>

        <Link href="/dashboard" className="block text-center text-xs text-slate-500 hover:text-white mt-6">
          Voltar ao Início
        </Link>
      </div>
    </div>
  );
}