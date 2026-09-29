import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Download, UploadCloud, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ComprovanteCB, LancamentoCB, MembroObra } from '../types.js';
import { criarZip, lerZip } from '../utils/zip.js';
import {
  LinhaManifesto, gerarCsv, lerCsv, localizarLancamento, nomeSeguro
} from '../utils/manifesto.js';
import { downloadBlob } from '../utils/Excel/providencia.js';

type ApiFetch = (url: string, options?: RequestInit) => Promise<Response>;

const LIMITE_EXPORT_BYTES = 300 * 1024 * 1024; // acima disso, exportar por ano (memória do navegador)
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
const erroDe = async (res: Response) => (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`;

async function sha256Hex(b: Uint8Array) {
  const d = await crypto.subtle.digest('SHA-256', b as BufferSource);
  return Array.from(new Uint8Array(d)).map(x => x.toString(16).padStart(2, '0')).join('');
}

interface Problema { linha: number; arquivo: string; motivo: string; }
interface Relatorio {
  importados: number; jaExistiam: number; porChave: number;
  naoAssociados: Problema[]; falhas: Problema[]; semManifesto: string[]; total: number;
}

export default function ComprovantesLote({ apiFetch }: { apiFetch: ApiFetch }) {
  const [comps, setComps] = useState<ComprovanteCB[]>([]);
  const [lancs, setLancs] = useState<LancamentoCB[]>([]);
  const [membros, setMembros] = useState<MembroObra[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [ano, setAno] = useState('todos');
  const [progresso, setProgresso] = useState<string | null>(null);
  const [relatorio, setRelatorio] = useState<Relatorio | null>(null);
  const [infoExport, setInfoExport] = useState<string | null>(null);
  const zipRef = useRef<HTMLInputElement>(null);

  const carregar = useCallback(async () => {
    setCarregando(true); setErro(null);
    try {
      const [rc, rl, rm] = await Promise.all([apiFetch('/api/comprovantes'), apiFetch('/api/lancamentos-cb'), apiFetch('/api/membros')]);
      if (!rc.ok) throw new Error(await erroDe(rc));
      if (!rl.ok) throw new Error(await erroDe(rl));
      setComps(await rc.json());
      setLancs(await rl.json());
      setMembros(rm.ok ? await rm.json() : []);
    } catch (e: any) {
      setErro(e?.message || 'Erro ao carregar comprovantes.');
    } finally { setCarregando(false); }
  }, [apiFetch]);

  useEffect(() => { carregar(); }, [carregar]);

  const lancPorId = useMemo(() => new Map(lancs.map(l => [l.id, l])), [lancs]);
  const nomePorMembro = useMemo(() => new Map(membros.map(m => [m.id, m.nome])), [membros]);
  const nomeDe = useCallback((l?: LancamentoCB) =>
    (l?.membro_id && nomePorMembro.get(l.membro_id)) || l?.membro_nome_bruto || '', [nomePorMembro]);

  const anos = useMemo(() => {
    const s = new Set<string>();
    comps.forEach(c => { const d = lancPorId.get(c.lancamento_id)?.data_recebimento; s.add(d ? d.slice(0, 4) : 'sem-data'); });
    return Array.from(s).sort();
  }, [comps, lancPorId]);

  const selecionados = useMemo(() => comps.filter(c => {
    if (ano === 'todos') return true;
    const d = lancPorId.get(c.lancamento_id)?.data_recebimento;
    return (d ? d.slice(0, 4) : 'sem-data') === ano;
  }), [comps, ano, lancPorId]);
  const bytesSel = selecionados.reduce((s, c) => s + c.tamanho_bytes, 0);

  const exportar = async () => {
    setErro(null); setInfoExport(null); setRelatorio(null);
    if (selecionados.length === 0) { setErro('Nenhum comprovante para exportar.'); return; }
    if (bytesSel > LIMITE_EXPORT_BYTES) {
      setErro(`Volume de ${mb(bytesSel)} excede ${mb(LIMITE_EXPORT_BYTES)}. Exporte por ano.`); return;
    }
    const falhas: string[] = [];
    try {
      const entradas: { nome: string; dados: Uint8Array }[] = [];
      const linhas: LinhaManifesto[] = [];
      for (let i = 0; i < selecionados.length; i++) {
        const c = selecionados[i];
        setProgresso(`Baixando ${i + 1} de ${selecionados.length}…`);
        const res = await apiFetch(`/api/comprovantes/${c.id}/arquivo`);
        if (!res.ok) { falhas.push(`${c.nome_original}: ${await erroDe(res)}`); continue; }
        const dados = new Uint8Array(await res.arrayBuffer());
        const sha = await sha256Hex(dados);
        if (sha !== c.sha256) { falhas.push(`${c.nome_original}: conteúdo não confere com o registro (SHA-256).`); continue; }
        const l = lancPorId.get(c.lancamento_id);
        const arquivo = `comprovantes/${c.id}_${nomeSeguro(c.nome_original)}`;
        entradas.push({ nome: arquivo, dados });
        linhas.push({
          arquivo, nome_original: c.nome_original, sha256: c.sha256, mime_type: c.mime_type,
          tamanho_bytes: String(c.tamanho_bytes), comprovante_id: c.id, lancamento_id: c.lancamento_id,
          missao_id: c.missao_id, data_recebimento: l?.data_recebimento || '', membro_id: l?.membro_id || '',
          membro_nome: nomeDe(l), valor_10: l ? String(l.valor_10) : '', valor_5: l ? String(l.valor_5) : '',
          anexado_por: c.anexado_por, anexado_em: c.created_at
        });
      }
      if (entradas.length === 0) throw new Error('Nenhum arquivo pôde ser baixado.');
      setProgresso('Montando ZIP…');
      entradas.push({ nome: 'manifesto.csv', dados: new TextEncoder().encode(gerarCsv(linhas)) });
      const blob = criarZip(entradas);
      const hoje = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      downloadBlob(blob, `comprovantes_cb_${ano}_${hoje}.zip`);
      setInfoExport(`${linhas.length} comprovante(s) exportado(s) (${mb(blob.size)}).` + (falhas.length ? ` Não exportados: ${falhas.join(' · ')}` : ''));
    } catch (e: any) {
      setErro(e?.message || 'Falha na exportação.');
    } finally { setProgresso(null); }
  };

  const importar = async (file: File | undefined) => {
    if (!file) return;
    setErro(null); setInfoExport(null); setRelatorio(null);
    try {
      setProgresso('Lendo ZIP…');
      const itens = lerZip(await file.arrayBuffer());
      const porNome = new Map(itens.map(i => [i.nome.replace(/\\/g, '/'), i]));
      const man = itens.find(i => i.nome.replace(/\\/g, '/').toLowerCase() === 'manifesto.csv');
      if (!man) throw new Error('manifesto.csv não encontrado na raiz do ZIP.');
      const linhas = lerCsv(new TextDecoder('utf-8').decode(await man.ler()));
      if (linhas.length === 0 || !('arquivo' in linhas[0])) throw new Error('manifesto.csv vazio ou sem a coluna "arquivo".');

      const lancRefs = lancs.map(l => ({ ...l }));
      const rel: Relatorio = { importados: 0, jaExistiam: 0, porChave: 0, naoAssociados: [], falhas: [], semManifesto: [], total: linhas.length };
      const usados = new Set<string>();

      for (let i = 0; i < linhas.length; i++) {
        const L = linhas[i]; const n = i + 2; // nº da linha no CSV (cabeçalho = 1)
        const arq = (L.arquivo || '').replace(/\\/g, '/');
        setProgresso(`Importando ${i + 1} de ${linhas.length}…`);
        try {
          const loc = localizarLancamento(L, lancRefs, nomePorMembro);
          if (loc.ok === false) { rel.naoAssociados.push({ linha: n, arquivo: arq, motivo: loc.motivo }); continue; }
          const item = porNome.get(arq);
          if (!item) { rel.falhas.push({ linha: n, arquivo: arq, motivo: 'Arquivo não está no ZIP.' }); continue; }
          usados.add(arq);
          const dados = await item.ler();
          if (L.sha256 && (await sha256Hex(dados)) !== L.sha256.toLowerCase()) {
            rel.falhas.push({ linha: n, arquivo: arq, motivo: 'SHA-256 do arquivo não confere com o manifesto.' }); continue;
          }
          const fd = new FormData();
          fd.append('lancamento_id', loc.lanc.id);
          fd.append('file', new File([dados as BlobPart], L.nome_original || arq.split('/').pop() || 'comprovante'));
          const res = await apiFetch('/api/comprovantes', { method: 'POST', body: fd });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) { rel.falhas.push({ linha: n, arquivo: arq, motivo: body.error || `HTTP ${res.status}` }); continue; }
          if (body.duplicado) rel.jaExistiam++; else rel.importados++;
          if (loc.por === 'chave') rel.porChave++;
        } catch (e: any) {
          rel.falhas.push({ linha: n, arquivo: arq, motivo: e?.message || 'Erro inesperado.' });
        }
      }
      rel.semManifesto = itens.map(i => i.nome.replace(/\\/g, '/'))
        .filter(nm => nm.toLowerCase() !== 'manifesto.csv' && !usados.has(nm) && !linhas.some(l => (l.arquivo || '').replace(/\\/g, '/') === nm));
      setRelatorio(rel);
      await carregar();
    } catch (e: any) {
      setErro(e?.message || 'Falha na importação.');
    } finally { setProgresso(null); }
  };

  const baixarRelatorio = () => {
    if (!relatorio) return;
    const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
    const linhas = [
      ['tipo', 'linha_manifesto', 'arquivo', 'motivo'].map(q).join(','),
      ...relatorio.naoAssociados.map(p => ['nao_associado', p.linha, p.arquivo, p.motivo].map(q).join(',')),
      ...relatorio.falhas.map(p => ['falha', p.linha, p.arquivo, p.motivo].map(q).join(',')),
      ...relatorio.semManifesto.map(a => ['sem_manifesto', '', a, 'Arquivo no ZIP sem linha no manifesto (não importado).'].map(q).join(','))
    ];
    downloadBlob(new Blob(['\uFEFF' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'relatorio_importacao_comprovantes.csv');
  };

  const ocupado = progresso !== null;
  const problemas = relatorio ? relatorio.naoAssociados.length + relatorio.falhas.length + relatorio.semManifesto.length : 0;

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
        <Archive className="w-4 h-4" /> Comprovantes em lote (ZIP)
      </h2>
      <p className="text-xs text-gray-500 mb-4">
        Exporta os comprovantes dos lançamentos CB em um ZIP com a pasta "comprovantes" e o "manifesto.csv", que permite reconstruir a associação arquivo → lançamento. A importação nunca sobrescreve: arquivos já anexados ao mesmo lançamento são ignorados.
      </p>

      {carregando ? (
        <div className="py-2 text-gray-400"><Loader2 className="w-4 h-4 animate-spin inline" /></div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <select value={ano} onChange={e => setAno(e.target.value)} disabled={ocupado}
            className="text-sm border border-gray-300 rounded-lg px-2 py-2 bg-white">
            <option value="todos">Todos os anos</option>
            {anos.map(a => <option key={a} value={a}>{a === 'sem-data' ? 'Lançamentos sem data' : a}</option>)}
          </select>
          <button onClick={exportar} disabled={ocupado || selecionados.length === 0}
            className="inline-flex items-center gap-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">
            <Download className="w-4 h-4" /> Exportar ({selecionados.length} · {mb(bytesSel)})
          </button>
          <button onClick={() => zipRef.current?.click()} disabled={ocupado}
            className="inline-flex items-center gap-2 border border-amber-600 text-amber-700 hover:bg-amber-50 disabled:opacity-50 text-sm font-medium px-4 py-2 rounded-lg">
            <UploadCloud className="w-4 h-4" /> Importar ZIP
          </button>
          <input ref={zipRef} type="file" accept=".zip,application/zip" className="hidden"
            onChange={e => { importar(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      )}

      {progresso && <p className="mt-3 text-xs text-gray-600 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {progresso}</p>}
      {erro && <p className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-2 flex items-start gap-2"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {erro}</p>}
      {infoExport && <p className="mt-3 text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-2.5 py-2 flex items-start gap-2"><CheckCircle2 className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" /> {infoExport}</p>}

      {relatorio && (
        <div className="mt-4 text-xs space-y-2">
          <p className="text-gray-700">
            {relatorio.total} linha(s) no manifesto: <b>{relatorio.importados}</b> importado(s), <b>{relatorio.jaExistiam}</b> já existia(m)
            {relatorio.porChave > 0 && <>, {relatorio.porChave} associado(s) por data/membro/valores</>}
            {problemas > 0 && <>, <b className="text-red-700">{problemas}</b> com pendência</>}.
          </p>
          {problemas > 0 && (
            <>
              <ul className="max-h-48 overflow-y-auto space-y-1 bg-gray-50 border border-gray-200 rounded-lg p-2">
                {relatorio.naoAssociados.slice(0, 100).map((p, i) => <li key={`n${i}`}>Linha {p.linha} — não associado: {p.arquivo} — {p.motivo}</li>)}
                {relatorio.falhas.slice(0, 100).map((p, i) => <li key={`f${i}`}>Linha {p.linha} — falha: {p.arquivo} — {p.motivo}</li>)}
                {relatorio.semManifesto.slice(0, 100).map((a, i) => <li key={`s${i}`}>Sem linha no manifesto (não importado): {a}</li>)}
              </ul>
              <button onClick={baixarRelatorio} className="text-amber-700 hover:underline">Baixar relatório completo (.csv)</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
