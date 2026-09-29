// Manifesto de comprovantes (CSV) e localização do lançamento na importação.

export const COLUNAS_MANIFESTO = [
  'arquivo', 'nome_original', 'sha256', 'mime_type', 'tamanho_bytes', 'comprovante_id',
  'lancamento_id', 'missao_id', 'data_recebimento', 'membro_id', 'membro_nome',
  'valor_10', 'valor_5', 'anexado_por', 'anexado_em'
] as const;
export type LinhaManifesto = Record<typeof COLUNAS_MANIFESTO[number], string>;

// Evita que o Excel execute texto que começa com = + @ (mantém o valor original ao reimportar).
const protegerFormula = (s: string) => (/^[=+@]/.test(s) ? `'${s}` : s);
const desprotegerFormula = (s: string) => (/^'[=+@]/.test(s) ? s.slice(1) : s);
const cel = (s: string) => `"${protegerFormula(s).replace(/"/g, '""')}"`;

export function gerarCsv(linhas: LinhaManifesto[]): string {
  const cab = COLUNAS_MANIFESTO.map(c => `"${c}"`).join(',');
  const corpo = linhas.map(l => COLUNAS_MANIFESTO.map(c => cel(l[c] ?? '')).join(','));
  return '\uFEFF' + [cab, ...corpo].join('\r\n') + '\r\n';
}

export function lerCsv(texto: string): Record<string, string>[] {
  const t = texto.replace(/^\uFEFF/, '');
  const primeira = t.split(/\r?\n/, 1)[0] || '';
  const sep = (primeira.match(/;/g) || []).length > (primeira.match(/,/g) || []).length ? ';' : ',';
  const linhas: string[][] = [];
  let campo = '', linha: string[] = [], aspas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some(c => c !== '')) linhas.push(linha);
      linha = [];
    } else campo += ch;
  }
  if (campo !== '' || linha.length) { linha.push(campo); if (linha.some(c => c !== '')) linhas.push(linha); }
  if (linhas.length === 0) return [];
  const cab = linhas[0].map(c => c.trim());
  return linhas.slice(1).map(l => {
    const o: Record<string, string> = {};
    cab.forEach((c, i) => { o[c] = desprotegerFormula(l[i] ?? ''); });
    return o;
  });
}

export const nomeSeguro = (nome: string, max = 120) => {
  const limpo = (nome || 'comprovante').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim() || 'comprovante';
  if (limpo.length <= max) return limpo;
  const m = /(\.[A-Za-z0-9]{1,5})$/.exec(limpo);
  const ext = m ? m[1] : '';
  return limpo.slice(0, max - ext.length) + ext;
};

const norm = (s?: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const centavos = (v: unknown) => Math.round((Number(String(v ?? '0').replace(',', '.')) || 0) * 100);

export interface LancRef {
  id: string; missao_id: string; membro_id?: string; membro_nome_bruto?: string;
  data_recebimento?: string; valor_10: number; valor_5: number;
}

export type Localizacao = { ok: true; lanc: LancRef; por: 'id' | 'chave' } | { ok: false; motivo: string };

/** 1º pelo lancamento_id; se não existir mais, pela chave natural (data + membro + valores). Ambíguo = não associa. */
export function localizarLancamento(
  linha: Record<string, string>, lancs: LancRef[], nomePorMembro: Map<string, string>
): Localizacao {
  const missao = linha.missao_id || '';
  const porId = linha.lancamento_id ? lancs.find(l => l.id === linha.lancamento_id) : undefined;
  if (porId) {
    if (missao && porId.missao_id !== missao) return { ok: false, motivo: 'Lançamento pertence a outra missão.' };
    return { ok: true, lanc: porId, por: 'id' };
  }
  const nomeLinha = norm(linha.membro_nome);
  const cands = lancs.filter(l => {
    if (missao && l.missao_id !== missao) return false;
    if ((l.data_recebimento || '') !== (linha.data_recebimento || '')) return false;
    if (centavos(l.valor_10) !== centavos(linha.valor_10) || centavos(l.valor_5) !== centavos(linha.valor_5)) return false;
    if (linha.membro_id && l.membro_id) return l.membro_id === linha.membro_id;
    const nomeL = norm((l.membro_id && nomePorMembro.get(l.membro_id)) || l.membro_nome_bruto);
    return nomeL === nomeLinha;
  });
  if (cands.length === 1) return { ok: true, lanc: cands[0], por: 'chave' };
  if (cands.length === 0) return { ok: false, motivo: 'Nenhum lançamento corresponde (id, data, membro e valores).' };
  return { ok: false, motivo: `Ambíguo: ${cands.length} lançamentos com a mesma data, membro e valores.` };
}
