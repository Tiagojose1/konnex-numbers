// src/app/comprar/page.tsx
'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import Link from 'next/link';
import { getPrice } from '@/data/pricesByCountry';

// Mapa de países do formulário para os IDs do sistema
const mapaPaises: Record<string, string> = {
  'Moçambique': 'mz',
  'Brasil': 'br',
  'Portugal': 'pt',
  'África do Sul': 'za',
  'Estados Unidos': 'us',
  'Holanda': 'nl'
};

// Mapa de serviços do formulário para os IDs de preço
const mapaServicosPreco: Record<string, string> = {
  'WhatsApp': 'whatsapp',
  'Telegram': 'telegram',
  'Instagram': 'instagram',
  'Facebook': 'facebook'
};

export default function ComprarNumeroPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [servico, setServico] = useState('WhatsApp');
  const [paisNome, setPaisNome] = useState('Moçambique');

  // PROTEÇÃO CONTRA COBRANÇA DUPLA
  const idempotencyKeyRef = useRef<string | null>(null);
  const aSubmeterRef = useRef(false);

  // Preço derivado de (servico + paisNome)
  const precoAtual = useMemo(() => {
    const paisId = mapaPaises[paisNome] || 'mz';
    const servicoId =
      mapaServicosPreco[servico] || servico.toLowerCase().replace(/\s+/g, '');

    const precoInfo = getPrice(servicoId, paisId, 'random');
    return precoInfo?.price ?? 2.50;
  }, [servico, paisNome]);

  // Verificar sessão ao entrar
  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) router.push('/login');
    };
    checkSession();
  }, [router]);

  const gerarChaveIdempotencia = () => {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  };

  const handleComprar = async () => {
    if (aSubmeterRef.current || loading) return;
    aSubmeterRef.current = true;
    setLoading(true);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/login');
        return;
      }

      // 1. Verificar se o e-mail está confirmado
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email_confirmed_at) {
        toast.error('Por favor, confirme o seu e-mail antes de comprar.');
        return;
      }

      // 2. Verificar saldo antes de comprar
      const { data: profile } = await supabase
        .from('profiles')
        .select('saldo')
        .eq('id', session.user.id)
        .single();

      const saldoEmUSD = parseFloat(profile?.saldo) || 0;

      if (saldoEmUSD < precoAtual) {
        toast.error(`Saldo insuficiente. Precisa de $${precoAtual.toFixed(2)}.`);
        router.push('/saldo');
        return;
      }

      // 3. Garantir chave de idempotência
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = gerarChaveIdempotencia();
      }

      const paisId = mapaPaises[paisNome] || 'mz';

      // 4. Chamar a API de compra real
      const resposta = await fetch('/api/comprar', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          idempotencyKey: idempotencyKeyRef.current,
          userId: session.user.id,
          servico: servico,
          pais: paisNome,
          paisId: paisId,
          preco: precoAtual,
          isCustom: false
        }),
      });

      // Leitura segura (evita rebentar se o servidor devolver HTML/erro)
      const texto = await resposta.text();
      let dados: { error?: string; mensagem?: string; pedido?: { id: string | number } } = {};
      try {
        dados = texto ? JSON.parse(texto) : {};
      } catch {
        dados = { error: 'Resposta inválida do servidor. Tente novamente.' };
      }

      if (!resposta.ok || dados.error) {
        throw new Error(dados.error || 'Falha ao comprar. Tente novamente.');
      }

      // Limpa chave apenas após sucesso confirmado
      idempotencyKeyRef.current = null;

      // 5. Sucesso! Redirecionar para a página de detalhes do pedido
      toast.success(dados.mensagem || 'Número comprado com sucesso!');
      if (dados.pedido?.id !== undefined) {
        router.push(`/pedidos/${dados.pedido.id}`);
      } else {
        router.push('/pedidos');
      }

    } catch (err: unknown) {
      console.error('Erro na compra:', err);
      if (err instanceof Error) {
        toast.error(err.message);
      } else {
        toast.error('Ocorreu um erro desconhecido.');
      }
    } finally {
      aSubmeterRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0f172a] p-6 flex flex-col items-center font-sans text-white pb-24">
      
      <div className="w-full max-w-md bg-slate-800 rounded-xl shadow-lg p-6 mt-10 border border-slate-700">
        <h1 className="text-2xl font-bold mb-6 text-center">Comprar Número</h1>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-400 mb-1">Serviço</label>
            <select 
              value={servico} 
              onChange={(e) => setServico(e.target.value)}
              disabled={loading}
              className="w-full p-3 bg-slate-900 border border-slate-700 rounded-lg text-white outline-none focus:border-cyan-500 disabled:opacity-50"
            >
              <option value="WhatsApp">WhatsApp</option>
              <option value="Telegram">Telegram</option>
              <option value="Instagram">Instagram</option>
              <option value="Facebook">Facebook</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-400 mb-1">País</label>
            <select 
              value={paisNome} 
              onChange={(e) => setPaisNome(e.target.value)}
              disabled={loading}
              className="w-full p-3 bg-slate-900 border border-slate-700 rounded-lg text-white outline-none focus:border-cyan-500 disabled:opacity-50"
            >
              <option value="Moçambique">Moçambique 🇲🇿</option>
              <option value="Brasil">Brasil 🇧🇷</option>
              <option value="Portugal">Portugal 🇵🇹</option>
              <option value="África do Sul">África do Sul 🇿🇦</option>
              <option value="Estados Unidos">Estados Unidos 🇺🇸</option>
            </select>
          </div>

          <div className="bg-slate-900 rounded-lg p-4 flex justify-between items-center border border-slate-700">
            <span className="text-slate-400 text-sm">Custo do número:</span>
            <span className="text-yellow-400 font-bold text-xl">$ {precoAtual.toFixed(2)}</span>
          </div>

          <button
            onClick={handleComprar}
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3 rounded-lg transition disabled:opacity-50"
          >
            {loading ? 'A comprar...' : 'Comprar Número'}
          </button>

          <Link href="/servicos" className="block text-center text-sm text-slate-400 hover:text-white mt-4">
            Ver catálogo completo
          </Link>
        </div>
      </div>
    </div>
  );
}