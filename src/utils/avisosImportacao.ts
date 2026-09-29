// Agrupamento dos avisos da importação da Planilha da Providência.
// Em vez de uma linha por item repetido (ex.: ~160 membros com grupo fora do cadastro),
// os avisos são agrupados por TIPO e, dentro do tipo, por GRUPO/NOME (chave), com contagem e exemplos.
// Usado pela rota importar-providencia (servidor) e pela tela ProvidenciaSyncView.

export interface AvisoAgrupadoGrupo {
  /** Ex.: nome do grupo não cadastrado, nome do membro sem correspondência, mensagem do erro. */
  chave: string;
  quantidade: number;
  /** Até 5 exemplos (nomes de membros, datas ou itens do lote). */
  exemplos: string[];
}

export interface AvisoAgrupado {
  tipo: string;
  titulo: string;
  /** Soma das quantidades de todos os grupos do tipo. */
  total: number;
  grupos: AvisoAgrupadoGrupo[];
}

export class ColetorAvisos {
  private tipos = new Map<string, { titulo: string; grupos: Map<string, AvisoAgrupadoGrupo> }>();

  constructor(private maxExemplos = 5) {}

  add(tipo: string, titulo: string, chave: string, exemplo?: string): void {
    let t = this.tipos.get(tipo);
    if (!t) { t = { titulo, grupos: new Map() }; this.tipos.set(tipo, t); }
    const k = (chave || '(sem identificação)').trim() || '(sem identificação)';
    let g = t.grupos.get(k);
    if (!g) { g = { chave: k, quantidade: 0, exemplos: [] }; t.grupos.set(k, g); }
    g.quantidade++;
    const ex = exemplo ? String(exemplo).trim() : '';
    if (ex && g.exemplos.length < this.maxExemplos && !g.exemplos.includes(ex)) g.exemplos.push(ex);
  }

  /** Tipos na ordem em que apareceram; grupos do maior para o menor. */
  agrupados(): AvisoAgrupado[] {
    return Array.from(this.tipos.entries()).map(([tipo, t]) => {
      const grupos = Array.from(t.grupos.values()).sort((a, b) => b.quantidade - a.quantidade || a.chave.localeCompare(b.chave, 'pt-BR'));
      return { tipo, titulo: t.titulo, total: grupos.reduce((s, g) => s + g.quantidade, 0), grupos };
    });
  }

  /** Versão em texto (uma linha por grupo), para clientes antigos que só leem `avisos: string[]`. */
  linhas(): string[] {
    const out: string[] = [];
    for (const a of this.agrupados()) {
      for (const g of a.grupos) {
        const ex = g.exemplos.length > 0 ? ` (ex.: ${g.exemplos.join(', ')})` : '';
        out.push(`${a.titulo} — ${g.chave}: ${g.quantidade}${ex}.`);
      }
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// Avisos da LEITURA da planilha (feitos no navegador: aba + linha + mensagem)
// ---------------------------------------------------------------------------

export interface AvisoLeitura { aba: string; linha: number; mensagem: string; }

export interface AvisoLeituraAgrupado {
  aba: string;
  /** Mensagem sem o nome/ID da pessoa, para agrupar avisos iguais. */
  titulo: string;
  total: number;
  itens: { linha: number; nome?: string }[];
}

/** Agrupa avisos de leitura da mesma aba e do mesmo tipo de mensagem (o nome entre aspas e o ID são ignorados). */
export function agruparAvisosLeitura(avisos: AvisoLeitura[]): AvisoLeituraAgrupado[] {
  const mapa = new Map<string, AvisoLeituraAgrupado>();
  for (const a of avisos) {
    const nome = /"([^"]*)"/.exec(a.mensagem)?.[1];
    const titulo = a.mensagem.replace(/"[^"]*"/g, '"…"').replace(/\(ID [^)]*\)/g, '(ID …)').trim();
    const chave = `${a.aba}||${titulo}`;
    let g = mapa.get(chave);
    if (!g) { g = { aba: a.aba, titulo, total: 0, itens: [] }; mapa.set(chave, g); }
    g.total++;
    g.itens.push({ linha: a.linha, nome });
  }
  return Array.from(mapa.values()).sort((a, b) => b.total - a.total || a.aba.localeCompare(b.aba, 'pt-BR'));
}
