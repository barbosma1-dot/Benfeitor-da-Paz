import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Paperclip, Plus, Eye, Replace, Trash2, Loader2, AlertTriangle } from 'lucide-react';
import { ComprovanteCB } from '../types.js';
import { ACCEPT_COMPROVANTES, MAX_COMPROVANTE_BYTES } from '../storage/comprovantes.js';

type ApiFetch = (url: string, options?: RequestInit) => Promise<Response>;

const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const ehInline = (mime: string) => mime === 'application/pdf' || ['image/jpeg', 'image/png', 'image/webp'].includes(mime);

export default function ComprovantesPanel({
  apiFetch, lancamentoId, onChange
}: { apiFetch: ApiFetch; lancamentoId: string; onChange?: () => void }) {
  const [itens, setItens] = useState<ComprovanteCB[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null); // 'novo' ou id do comprovante
  const [msg, setMsg] = useState<{ tipo: 'erro' | 'info'; texto: string } | null>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const subRef = useRef<HTMLInputElement>(null);
  const subId = useRef<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await apiFetch(`/api/comprovantes?lancamento_id=${encodeURIComponent(lancamentoId)}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
      setItens(await res.json());
    } catch (e: any) {
      setMsg({ tipo: 'erro', texto: e?.message || 'Erro ao carregar comprovantes.' });
    } finally { setCarregando(false); }
  }, [apiFetch, lancamentoId]);

  useEffect(() => { carregar(); }, [carregar]);

  const enviar = async (url: string, method: 'POST' | 'PUT', file: File, extra?: Record<string, string>) => {
    if (file.size > MAX_COMPROVANTE_BYTES) throw new Error(`"${file.name}" tem mais de 10 MB.`);
    const fd = new FormData();
    fd.append('file', file);
    Object.entries(extra || {}).forEach(([k, v]) => fd.append(k, v));
    const res = await apiFetch(url, { method, body: fd }); // sem Content-Type: o navegador define o boundary
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    return body;
  };

  const adicionar = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setOcupado('novo'); setMsg(null);
    const falhas: string[] = []; let dups = 0;
    for (const f of Array.from(files)) {
      try {
        const r = await enviar('/api/comprovantes', 'POST', f, { lancamento_id: lancamentoId });
        if (r.duplicado) dups++;
      } catch (e: any) { falhas.push(e?.message || f.name); }
    }
    if (falhas.length) setMsg({ tipo: 'erro', texto: falhas.join(' · ') });
    else if (dups) setMsg({ tipo: 'info', texto: `${dups} arquivo(s) já estavam anexados e foram ignorados.` });
    setOcupado(null); await carregar(); onChange?.();
  };

  const substituir = async (files: FileList | null) => {
    const id = subId.current; const f = files?.[0];
    if (!id || !f) return;
    setOcupado(id); setMsg(null);
    try { await enviar(`/api/comprovantes/${id}`, 'PUT', f); }
    catch (e: any) { setMsg({ tipo: 'erro', texto: e?.message || 'Falha ao substituir.' }); }
    setOcupado(null); await carregar(); onChange?.();
  };

  const visualizar = async (c: ComprovanteCB) => {
    // abre a aba antes do await para não ser bloqueada como pop-up no celular
    const aba = ehInline(c.mime_type) ? window.open('', '_blank') : null;
    setOcupado(c.id); setMsg(null);
    try {
      const res = await apiFetch(`/api/comprovantes/${c.id}/arquivo`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
      const blobUrl = URL.createObjectURL(await res.blob());
      if (aba) { aba.location.href = blobUrl; }
      else { const a = document.createElement('a'); a.href = blobUrl; a.download = c.nome_original; a.click(); }
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (e: any) {
      aba?.close();
      setMsg({ tipo: 'erro', texto: e?.message || 'Falha ao abrir o comprovante.' });
    } finally { setOcupado(null); }
  };

  const remover = async (c: ComprovanteCB) => {
    if (!window.confirm(`Remover o comprovante "${c.nome_original}"?`)) return;
    setOcupado(c.id); setMsg(null);
    try {
      const res = await apiFetch(`/api/comprovantes/${c.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    } catch (e: any) { setMsg({ tipo: 'erro', texto: e?.message || 'Falha ao remover.' }); }
    setOcupado(null); await carregar(); onChange?.();
  };

  return (
    <div className="space-y-2 border-t border-gray-100 pt-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-sm font-medium text-gray-700"><Paperclip className="w-4 h-4" /> Comprovantes</span>
        <button onClick={() => addRef.current?.click()} disabled={ocupado !== null}
          className="inline-flex items-center gap-1 text-xs text-amber-700 hover:bg-amber-50 px-2 py-1 rounded disabled:opacity-50">
          {ocupado === 'novo' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />} Anexar
        </button>
        <input ref={addRef} type="file" multiple accept={ACCEPT_COMPROVANTES} className="hidden"
          onChange={e => { adicionar(e.target.files); e.target.value = ''; }} />
        <input ref={subRef} type="file" accept={ACCEPT_COMPROVANTES} className="hidden"
          onChange={e => { substituir(e.target.files); e.target.value = ''; }} />
      </div>

      {msg && (
        <div className={`flex items-start gap-2 text-xs rounded-lg px-2.5 py-2 border ${msg.tipo === 'erro' ? 'text-red-700 bg-red-50 border-red-200' : 'text-gray-600 bg-gray-50 border-gray-200'}`}>
          {msg.tipo === 'erro' && <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />} {msg.texto}
        </div>
      )}

      {carregando ? (
        <div className="py-2 text-center text-gray-400"><Loader2 className="w-4 h-4 animate-spin inline" /></div>
      ) : itens.length === 0 ? (
        <p className="text-xs text-gray-400">Nenhum comprovante anexado. PDF, JPG, PNG, WebP, HEIC, DOC ou DOCX, até 10 MB.</p>
      ) : (
        <ul className="space-y-1.5">
          {itens.map(c => (
            <li key={c.id} className="flex items-center gap-2 bg-gray-50 rounded-lg px-2.5 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-gray-800 truncate">{c.nome_original}</p>
                <p className="text-[11px] text-gray-400">{kb(c.tamanho_bytes)} · {new Date(c.created_at).toLocaleDateString('pt-BR')}</p>
              </div>
              {ocupado === c.id ? <Loader2 className="w-4 h-4 animate-spin text-gray-400" /> : (
                <div className="flex gap-0.5">
                  <button title="Visualizar" onClick={() => visualizar(c)} className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded"><Eye className="w-4 h-4" /></button>
                  <button title="Substituir" onClick={() => { subId.current = c.id; subRef.current?.click(); }} className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded"><Replace className="w-4 h-4" /></button>
                  <button title="Remover" onClick={() => remover(c)} className="p-1.5 text-gray-500 hover:text-red-700 hover:bg-red-50 rounded"><Trash2 className="w-4 h-4" /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
