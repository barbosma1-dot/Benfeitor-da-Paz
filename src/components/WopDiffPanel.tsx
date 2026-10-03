import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';

interface Diff {
  kind: 'group' | 'member';
  id: string;
  name: string;
  field: string;
  label: string;
  benfeitor_value: string | null;
  wop_value: string | null;
}

const show = (v: string | null) => (v && v.trim() ? v : '—');

// Mostra o que mudou no Wop em relação ao Benfeitor. Só leitura: o Benfeitor não é alterado
// e nada é apagado em nenhum dos dois lados.
export default function WopDiffPanel() {
  const [loading, setLoading] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [diffs, setDiffs] = useState<Diff[]>([]);
  const [pending, setPending] = useState(0);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/wop/diff', { headers: { Authorization: `Bearer ${session?.access_token}` } });
      const body = await res.json().catch(() => null);
      if (!body) setHidden(true);
      else if (res.ok) {
        setDiffs(Array.isArray(body.differences) ? body.differences : []);
        setPending(Number(body.pending) || 0);
      } else if (res.status === 403 || res.status === 503 || res.status === 404) setHidden(true);
      else setError(body.error || 'Não foi possível consultar o Wop.');
    } catch {
      setHidden(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (hidden) return null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Diferenças com o Wop</h3>
          <p className="text-xs text-slate-500">
            Dados que o Wop ajustou localmente. A sincronização (feita no Wop) não apaga nada de nenhum dos lados.
          </p>
        </div>
        <button onClick={load} className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 text-slate-700">
          Atualizar
        </button>
      </div>
      {loading && <p className="text-xs text-slate-500">Consultando o Wop…</p>}
      {error && <p className="text-xs text-amber-600">{error}</p>}
      {!loading && !error && pending > 0 && (
        <p className="text-xs text-slate-500">{pending} participante(s) ainda não foram sincronizados com o Wop.</p>
      )}
      {!loading && !error && diffs.length === 0 && <p className="text-xs text-slate-500">Nenhuma diferença.</p>}
      {diffs.map((d) => (
        <div key={`${d.kind}-${d.id}-${d.field}`} className="text-xs border border-slate-100 rounded-lg p-3 text-slate-700">
          <b>{d.name}</b> · {d.label}: Benfeitor <b>{show(d.benfeitor_value)}</b> × Wop <b>{show(d.wop_value)}</b>
        </div>
      ))}
    </div>
  );
}
