import React, { useState } from 'react';

interface Props {
  token: string;
}

type Result = { kind: 'ingest' | 'link'; ok: boolean; lines: string[] };

// Envia ao PO Shalom o previsto/realizado AGREGADOS (comunhão de bens e Benfeitoria) e os usuários administradores.
// Só super_admin (o servidor confere). A chave do PO fica no servidor; nenhum nome, CPF ou valor individual é enviado.
export default function PoSyncPanel({ token }: Props) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [busy, setBusy] = useState<null | 'ingest' | 'link'>(null);
  const [result, setResult] = useState<Result | null>(null);

  const run = async (action: 'ingest' | 'link') => {
    setBusy(action);
    setResult(null);
    try {
      const res = await fetch('/api/po/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(action === 'ingest' ? { action, year } : { action })
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) {
        const msg =
          res.status === 503 ? 'Integração com o PO ainda não configurada no servidor (variáveis PO_* no Cloudflare).'
          : res.status === 403 ? 'Apenas super_admin pode enviar dados ao PO.'
          : body?.error || 'Não foi possível concluir o envio.';
        setResult({ kind: action, ok: false, lines: [msg] });
        return;
      }
      if (action === 'ingest') {
        const lines = [
          `${body.sent} linha(s) agregadas enviadas para ${body.year}.`,
          `Gravadas no PO: ${body.upserted ?? 0}. Ignoradas por já existir dado mais novo: ${body.stale_skipped ?? 0}.`
        ];
        if (body.unlinked_rows > 0) lines.push(`${body.unlinked_rows} linha(s) de missões ainda sem vínculo no PO (só o admin do PO as vê até o vínculo ser criado).`);
        if (body.sent === 0) lines.push('Nada a enviar: não há metas, lançamentos nem benfeitorias neste ano.');
        setResult({ kind: action, ok: true, lines });
      } else {
        setResult({
          kind: action,
          ok: true,
          lines: [
            `${body.total} usuário(s) enviados: ${body.linked} vinculado(s), ${body.pending} aguardando aprovação no PO, ${body.failed} com falha.`
          ]
        });
      }
    } catch {
      setResult({ kind: action, ok: false, lines: ['Não foi possível concluir o envio.'] });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Integração com o PO Shalom</h3>
        <p className="text-xs text-slate-500">
          Envia ao PO só valores somados por missão e mês (comunhão de bens e Benfeitoria). Nenhum nome, CPF ou valor
          individual sai do Benfeitor. Reenviar não duplica: o PO mantém o dado mais recente.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-600">
          Ano
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            disabled={busy !== null}
            className="block mt-1 px-2 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
          >
            {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
        <button
          onClick={() => run('ingest')}
          disabled={busy !== null}
          className="px-3 py-2 text-xs font-bold rounded-lg bg-emerald-600 text-white disabled:opacity-50"
        >
          {busy === 'ingest' ? 'Enviando…' : 'Enviar ao PO'}
        </button>
        <button
          onClick={() => run('link')}
          disabled={busy !== null}
          className="px-3 py-2 text-xs font-bold rounded-lg border border-slate-300 text-slate-700 disabled:opacity-50"
        >
          {busy === 'link' ? 'Enviando…' : 'Enviar usuários ao PO'}
        </button>
      </div>

      {result && (
        <div
          role="status"
          className={`text-xs rounded-lg p-3 border ${result.ok ? 'border-emerald-200 text-emerald-800 bg-emerald-50' : 'border-amber-300 text-amber-800 bg-amber-50'}`}
        >
          {result.lines.map((l, i) => <p key={i}>{l}</p>)}
        </div>
      )}
    </div>
  );
}
