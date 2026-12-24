import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { parseProvidenciaWorkbook } from '../utils/Excel/providencia.js';

export interface Divergencia { Área: string; Divergência: string; Código: string; Nome: string; Campo: string; 'Na planilha': string; 'No app (exportação)': string }

const txt = (v: any) => String(v ?? '').replace(/\s+/g, ' ').trim();
const igual = (v: any) => txt(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const cod = (v: any) => txt(v).replace(/^0+(?=\d)/, '');
const dt = (v: any) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '');
const num = (v: any) => Number(v || 0).toFixed(2).replace('.', ',');
const fone = (v: any) => txt(v).replace(/\D/g, '');

type Campo = [string, (x: any) => string, ((x: any) => string)?];

export function comparar(planilha: any, app: any): Divergencia[] {
  const saida: Divergencia[] = [];
  const add = (area: string, tipo: string, c: any, nome: any, campo = '', p = '', a = '') =>
    saida.push({ Área: area, Divergência: tipo, Código: cod(c), Nome: txt(nome), Campo: campo, 'Na planilha': p, 'No app (exportação)': a });

  // Cadastros: casa pelo código; sem código, pelo nome
  const cadastro = (area: string, ps: any[], as: any[], campos: Campo[]) => {
    const porCod = new Map(as.filter(a => cod(a.ref_externo_id)).map(a => [cod(a.ref_externo_id), a]));
    const porNome = new Map(as.map(a => [igual(a.nome), a]));
    const usados = new Set<any>();
    ps.forEach(p => {
      const a = porCod.get(cod(p.ref_externo_id)) || porNome.get(igual(p.nome));
      if (!a) return add(area, 'Só na planilha', p.ref_externo_id, p.nome);
      usados.add(a);
      campos.forEach(([rotulo, ler, lerApp]) => {
        const vp = ler(p), va = (lerApp || ler)(a);
        if (igual(vp) !== igual(va)) add(area, 'Campo diferente', p.ref_externo_id, p.nome, rotulo, vp, va);
      });
    });
    as.filter(a => !usados.has(a)).forEach(a => add(area, 'Só no app', a.ref_externo_id, a.nome));
  };

  const grupoApp = new Map(app.grupos.map((g: any) => [g.id, g.nome]));
  const basicos: Campo[] = [['Nome', x => txt(x.nome)], ['WhatsApp', x => fone(x.telefone)], ['E-mail', x => txt(x.email).toLowerCase()],
    ['Nascimento', x => dt(x.data_nascimento)], ['Entrada', x => dt(x.data_entrada)], ['Saída', x => dt(x.data_saida)]];
  cadastro('Membros', planilha.membros, app.membros, [...basicos, ['Tipo', x => txt(x.tipo_membro)],
    ['Situação', x => x.situacao || 'ativo'], ['Célula/Grupo', x => txt(x.grupo_nome), x => txt(grupoApp.get(x.grupo_id))]]);
  cadastro('Benfeitores', planilha.benfeitores, app.benfeitores, [...basicos, ['CPF', x => fone(x.cpf)], ['Endereço', x => txt(x.endereco)],
    ['Situação', x => x.situacao || 'ativo', x => x.status || 'ativo']]);

  const nomes = (lista: any[]) => new Map(lista.map(g => [igual(g.nome), g.nome]));
  const gp = nomes(planilha.grupos), ga = nomes(app.grupos);
  gp.forEach((n, k) => { if (!ga.has(k)) add('Grupos', 'Só na planilha', '', n); });
  ga.forEach((n, k) => { if (!gp.has(k)) add('Grupos', 'Só no app', '', n); });

  // Lançamentos: casa por pessoa + data + valores; o que sobrar vira "diferente" ou "só em um lado"
  const lancamentos = (area: string, ps: any[], as: any[], valores: string[]) => {
    const vals = (x: any) => valores.map(v => num(x[v])).join(' / ');
    const exata = (x: any) => `${x.quem}|${x.data}|${vals(x)}`;
    let restoA = as.slice();
    const casar = (lista: any[], chave: (x: any) => string, achou: (p: any, a: any) => void) => {
      const mapa = new Map<string, any[]>();
      restoA.forEach(a => mapa.set(chave(a), [...(mapa.get(chave(a)) || []), a]));
      const usados = new Set<any>();
      const sobra = lista.filter(p => {
        const a = mapa.get(chave(p))?.shift();
        if (!a) return true;
        usados.add(a); achou(p, a); return false;
      });
      restoA = restoA.filter(a => !usados.has(a));
      return sobra;
    };
    const dif = (tipo: string, p: any, a: any, campo: string, vp: string, va: string) => add(area, tipo, p.codigo, p.nome, `${campo} (${dt(p.data)})`, vp, va);
    let resto = casar(ps, exata, (p, a) => {
      if (igual(p.disponivel) !== igual(a.disponivel)) dif('Campo diferente', p, a, 'Disponível', txt(p.disponivel), txt(a.disponivel));
      if (igual(p.obs) !== igual(a.obs)) dif('Campo diferente', p, a, 'Observação', txt(p.obs), txt(a.obs));
    });
    resto = casar(resto, x => `${x.quem}|${x.data}`, (p, a) => dif('Valor diferente', p, a, 'Valor', vals(p), vals(a)));
    resto = casar(resto, x => `${x.quem}|${vals(x)}`, (p, a) => dif('Data diferente', p, a, 'Data', dt(p.data), dt(a.data)));
    resto.forEach(p => add(area, 'Só na planilha', p.codigo, p.nome, dt(p.data), vals(p), ''));
    restoA.forEach(a => add(area, 'Só no app', a.codigo, a.nome, dt(a.data), '', vals(a)));
  };

  const preparar = (lista: any[], pessoas: any[], id: string, ref: string, bruto: string, data: string, obs: string) => {
    const porId = new Map(pessoas.map(p => [p.id, p]));
    const porRef = new Map(pessoas.map(p => [cod(p.ref_externo_id), p]));
    return lista.map(l => {
      const p: any = porId.get(l[id]) || porRef.get(cod(l[ref])) || {};
      const codigo = cod(l[ref] || p.ref_externo_id), nome = p.nome || l[bruto] || '';
      return { ...l, codigo, nome, quem: codigo || igual(nome), data: String(l[data] || '').slice(0, 10), obs: l[obs] };
    });
  };
  // No app, considera só o intervalo de datas que a planilha cobre
  const noIntervalo = (ps: any[], as: any[], campo: string) => {
    const d = ps.map(p => String(p[campo] || '').slice(0, 10)).filter(Boolean).sort();
    return d.length ? as.filter(a => { const x = String(a[campo] || '').slice(0, 10); return x >= d[0] && x <= d[d.length - 1]; }) : as;
  };
  lancamentos('Comunhão de Bens',
    preparar(planilha.lancamentos, planilha.membros, 'membro_id', 'membro_ref_externo_id', 'membro_nome_bruto', 'data_recebimento', 'observacao'),
    preparar(noIntervalo(planilha.lancamentos, app.lancamentos, 'data_recebimento'), app.membros, 'membro_id', 'ref', 'membro_nome_bruto', 'data_recebimento', 'observacao'), ['valor_10', 'valor_5']);
  lancamentos('Lançamento Benfeitor',
    preparar(planilha.benfeitorias, planilha.benfeitores, 'benfeitor_id', 'benfeitor_ref_externo_id', 'benfeitor_nome_bruto', 'data', 'observacao'),
    preparar(noIntervalo(planilha.benfeitorias, app.benfeitorias, 'data'), app.benfeitores, 'benfeitor_id', 'ref', 'nome', 'data', 'descricao'), ['valor']);
  return saida;
}

export function CompararPlanilha({ apiFetch }: { apiFetch: (url: string, options?: RequestInit) => Promise<Response> }) {
  const [lista, setLista] = useState<Divergencia[] | null>(null);
  const [area, setArea] = useState('');
  const [limite, setLimite] = useState(100);
  const [estado, setEstado] = useState('');

  const analisar = async (file?: File) => {
    if (!file) return;
    setLista(null); setArea(''); setLimite(100); setEstado('Comparando...');
    try {
      const { payload } = await parseProvidenciaWorkbook(file);
      const [grupos, membros, lancamentos, benfeitores, benfeitorias] = await Promise.all(
        ['grupos', 'membros', 'lancamentos-cb', 'benfeitores', 'benfeitorias'].map(async e => {
          const r = await apiFetch(`/api/${e}`);
          if (!r.ok) throw new Error(`Não consegui ler ${e} (HTTP ${r.status}).`);
          return r.json();
        }));
      setLista(comparar(payload, { grupos, membros, lancamentos, benfeitores, benfeitorias }));
      setEstado('');
    } catch (e: any) { setEstado(e?.message || 'Erro ao comparar.'); }
  };

  const exportar = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lista || []), 'Divergências');
    XLSX.writeFile(wb, 'Divergencias.xlsx');
  };
  const filtradas = (lista || []).filter(d => !area || d.Área === area);
  const areas = Array.from(new Set((lista || []).map(d => d.Área)));

  return (
    <div className="bg-white text-gray-800 rounded-xl border border-gray-200 p-4 space-y-3">
      <p className="text-sm">Escolha a planilha. Ela é comparada com os dados que o app exporta agora. Nada é gravado.</p>
      <input type="file" accept=".xlsx" onChange={e => { analisar(e.target.files?.[0]); e.target.value = ''; }} className="w-full text-sm" />
      {estado && <p className="text-sm text-amber-700">{estado}</p>}
      {lista && lista.length === 0 && <p className="text-sm text-emerald-700 font-semibold">Nenhuma divergência encontrada.</p>}
      {lista && lista.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            {['', ...areas].map(a => (
              <button key={a} onClick={() => { setArea(a); setLimite(100); }} className={`px-3 py-2 rounded-lg border ${area === a ? 'bg-amber-600 text-white' : ''}`}>
                {a || 'Tudo'} ({lista.filter(d => !a || d.Área === a).length})
              </button>
            ))}
            <button onClick={exportar} className="px-3 py-2 rounded-lg border font-semibold">Exportar Excel</button>
          </div>
          {filtradas.slice(0, limite).map((d, i) => (
            <div key={i} className="border-t border-gray-100 pt-2 text-sm">
              <b>{d.Código && `${d.Código} · `}{d.Nome}</b>
              <p className="text-xs text-gray-500">{d.Área} · {d.Divergência}{d.Campo && ` · ${d.Campo}`}</p>
              {(d['Na planilha'] || d['No app (exportação)']) && <p className="text-xs">Planilha: <b>{d['Na planilha'] || '—'}</b> · App: <b>{d['No app (exportação)'] || '—'}</b></p>}
            </div>
          ))}
          {filtradas.length > limite && <button onClick={() => setLimite(l => l + 100)} className="text-sm text-amber-700 underline">Mostrar mais</button>}
        </>
      )}
    </div>
  );
}
