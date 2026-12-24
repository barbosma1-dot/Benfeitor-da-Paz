import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { REFERENCIAS, lerObs } from './Extras.js';
import { gerarPdf, baixar, compartilhar } from './relatorioPdf.js';
import { gerarExtrato } from './extratoPdf.js';
import { CadastroModal } from './Cadastro.js';

const MESES = REFERENCIAS.slice(0, 12);
const ABAS = ['Relatório 1 - SIMNÃO', 'Relatório 2 - VALOR', 'Relatório 3 - Partilha Células', 'Relatório 4 - Partilha Grupos',
  'Relatório 5 - Consulta Lançamentos', 'Relatório 6 - Consulta Membros', 'Relatório 7 - Extrato Individual',
  'Relatório 8 - Consulta Lançamentos Benfeitor', 'Relatório 9 - Consulta Dados BP', 'Grupos de oração'] as const;
const TIPOS5 = ['Extrato 10% e 5% por Membro', 'Total 10% e 5% por Membro', 'Total 10% e 5% por Disponível', '10 Maiores Contribuintes - 10%',
  'Valores por Grupo/ Célula (Mês) - 10%', 'Valores por Grupo/ Célula (Acumulado)', 'Valores por CEV (Mês) - 10%', 'Valores por CEV (Acumulado)', 'Valores por CEV e Tipo'];
const TIPOS8 = ['Extrato de Contribuição', 'Total por Benfeitor', 'Valor por Benfeitor por Mês', 'Total por Disponível', 'Total por Disponível por Mês', '10 Maiores Contribuintes'];

// Agrupa e soma: uma linha por chave, com as colunas de valor somadas
function somar(itens: any[], chave: (x: any) => Record<string, any>, valores: Record<string, (x: any) => number>) {
  const mapa = new Map<string, any>();
  itens.forEach(x => {
    const k = chave(x), id = JSON.stringify(k);
    const l = mapa.get(id) || { ...k, ...Object.fromEntries(Object.keys(valores).map(v => [v, 0])) };
    Object.entries(valores).forEach(([v, f]) => { l[v] += f(x); });
    mapa.set(id, l);
  });
  return [...mapa.values()];
}
const emReais = (linhas: any[], colunas: string[]) => linhas.map(l => ({ ...l, ...Object.fromEntries(colunas.map(c => [c, brl(l[c])])) }));
const dt = (d?: string) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '');
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// Mês e ano de referência de um lançamento (pela observação; senão competência ou data)
function referencia(l: any) {
  const obs = l.observacao || '';
  const base: string = l.competencia || l.data_recebimento || '';
  let ano = Number(base.slice(0, 4));
  const trecho = obs.replace(/^\s*ref\s*[.:]*\s*/i, '').toLowerCase();
  let ref = /13\s*[°º]?/.test(trecho) && !/ita[uú]/.test(trecho) ? '13°'
    : lerObs(obs).ref || MESES.find(m => trecho.startsWith(m.slice(0, 3).toLowerCase())) || '';
  if (!ref && base) ref = MESES[Number(base.slice(5, 7)) - 1];
  if (!l.competencia) {
    const recebido = Number(base.slice(5, 7));
    if ((ref === 'Dezembro' || ref === '13°') && recebido <= 2) ano--;
    if (ref === 'Janeiro' && recebido === 12) ano++;
  }
  return { ref, ano };
}

function Tabela({ titulo, linhas, ids, onEditar, semPdf }: { semPdf?: boolean; titulo: string; linhas: Record<string, any>[]; ids?: any[]; onEditar?: (r: any) => void }) {
  const [busca, setBusca] = useState('');
  const filtradas = linhas.filter(l => Object.values(l).join(' ').toLowerCase().includes(busca.toLowerCase()));
  const colunas = Object.keys(linhas[0] || {});
  const exportar = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filtradas), titulo.replace(/\//g, '-').slice(0, 31));
    XLSX.writeFile(wb, `${titulo.replace(/\//g, '-')}.xlsx`);
  };
  const pdf = () => baixar(gerarPdf([`RELATÓRIO - ${titulo.toUpperCase()}`, `Emitido em ${new Date().toLocaleDateString('pt-BR')}`], filtradas), `${titulo.replace(/\//g, '-')}.pdf`);
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar..." className="flex-1 border rounded-lg p-2 text-sm" />
        {!semPdf && <button onClick={pdf} disabled={!filtradas.length} className="border rounded-lg px-3 text-sm">PDF</button>}
        <button onClick={exportar} className="border rounded-lg px-3 text-sm">Excel</button>
      </div>
      <p className="text-xs text-gray-500">{filtradas.length} registro(s)</p>
      <div className="overflow-auto max-h-[60vh]">
        <table className="text-xs whitespace-nowrap w-full">
          <thead style={{ background: '#F9CB9C', color: '#111' }}><tr>{onEditar && <th className="border-b" />}{colunas.map(c => <th key={c} className="text-left p-2 border-b">{c}</th>)}</tr></thead>
          <tbody>{filtradas.map((l, i) => <tr key={i} className="border-b border-gray-100">{onEditar && <td className="p-2"><button className="text-amber-600 underline" onClick={() => onEditar(ids![linhas.indexOf(l)])}>Editar</button></td>}{colunas.map(c => <td key={c} className="p-2">{l[c]}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

// Última leitura em memória: a aba reabre na hora e atualiza em segundo plano
const guardado = new Map<string, any>();

function Conteudo({ token, missaoId }: { token: string; missaoId: string }) {
  const [aba, setAba] = useState<typeof ABAS[number]>(ABAS[0]);
  const [d, setD] = useState<{ membros: any[]; benfeitores: any[]; grupos: any[]; lanc: any[]; benf: any[] } | null>(guardado.get(`${token}|${missaoId}`) || null);
  const [erro, setErro] = useState('');
  const [ano, setAno] = useState(new Date().getFullYear());
  const [membro, setMembro] = useState('');
  const [de, setDe] = useState(0);
  const [ate, setAte] = useState(new Date().getMonth());
  const [edicao, setEdicao] = useState<any>(null);
  const [versao, setVersao] = useState(0);
  const [filtro, setFiltro] = useState({ tipo: '', grupo: '', cev: '', sit: 'ativo', ini: `${new Date().getFullYear()}-01-01`, fim: new Date().toISOString().slice(0, 10) });
  const [t5, setT5] = useState(TIPOS5[0]);
  const [t8, setT8] = useState(TIPOS8[0]);

  useEffect(() => {
    const get = async (u: string) => {
      const r = await fetch(u, { headers: { Authorization: `Bearer ${token}`, 'X-Missao-Id': missaoId || '' } });
      if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`);
      return r.json();
    };
    setErro('');
    const chave = `${token}|${missaoId}`;
    setD(guardado.get(chave) || null);
    let atual = true;
    Promise.all(['/api/membros', '/api/benfeitores', '/api/grupos', '/api/lancamentos-cb', '/api/benfeitorias'].map(get))
      .then(r => { const [membros, benfeitores, grupos, lanc, benf] = r.map(x => (Array.isArray(x) ? x : [])); const novo = { membros, benfeitores, grupos, lanc, benf }; guardado.set(chave, novo); if (atual) setD(novo); })
      .catch(e => setErro(e.message));
    return () => { atual = false; };
  }, [token, missaoId, versao]);

  if (erro) return <p className="p-4 text-red-600">{erro}</p>;
  if (!d) return <p className="p-4">Carregando...</p>;

  const porCodigo = (a: any, b: any) => Number(a.ref_externo_id || 1e9) - Number(b.ref_externo_id || 1e9);
  const membros = [...d.membros].sort(porCodigo);
  const grupo = (id: string) => d.grupos.find(g => g.id === id)?.nome || '';
  const funcoes = (m: any) => [['is_formador_comunitario', 'Formador Comunitário'], ['is_formador_assistente', 'Formador Assistente'],
    ['is_formador_pessoal', 'Formador Pessoal'], ['is_pastor_grupo', 'Pastor de Grupo'], ['is_nucleo_grupo', 'Núcleo de Grupo'],
    ['is_acompanhador_vocacional', 'Acompanhador Vocacional'], ['is_vocacionado', 'Vocacionado']].filter(([k]) => m[k]).map(([, n]) => n).join(', ');

  let linhas: Record<string, any>[] = [];
  let resumo = '';
  const doAno = d.lanc.map(l => ({ ...l, ...referencia(l) })).filter(l => l.ano === ano);
  const filtrados = membros.filter(m => (!filtro.tipo || m.tipo_membro === filtro.tipo) && (!filtro.grupo || grupo(m.grupo_id) === filtro.grupo)
    && (!filtro.cev || m.centro_evangelizacao === filtro.cev) && (!filtro.sit || (m.situacao || 'ativo') === filtro.sit));
  if (aba === ABAS[5]) linhas = filtrados.map(m => ({ 'ID': m.ref_externo_id, 'NOME': m.nome, 'DATA DE NASCIMENTO': dt(m.data_nascimento), 'WHATSAPP': m.telefone,
    'EMAIL': m.email, 'TIPO DE MEMBRO': m.tipo_membro, 'CÉLULA/ GRUPO': grupo(m.grupo_id), 'CENTRO DE EVANGELIZAÇÃO': m.centro_evangelizacao, 'FUNÇÕES': funcoes(m), 'SITUAÇÃO': m.situacao }));
  if (aba === ABAS[8]) linhas = [...d.benfeitores].sort(porCodigo).map(b => ({ 'ID': b.ref_externo_id, 'NOME': b.nome, 'APELIDO': b.apelido, 'SEXO': b.sexo,
    'DATA DE NASCIMENTO': dt(b.data_nascimento), 'CPF': b.cpf, 'WHATSAPP': b.telefone, 'EMAIL': b.email, 'ENDEREÇO': b.endereco,
    'CENTRO DE EVANGELIZAÇÃO': b.centro_evangelizacao, 'DATA DE ENTRADA': dt(b.data_entrada), 'DATA DE SAÍDA': dt(b.data_saida), 'SITUAÇÃO': b.status }));
  if (aba === ABAS[9]) linhas = d.grupos.map(g => ({ 'Grupo/Célula': g.nome, 'Tipo': g.tipo, 'CEV/Irradiação': g.cev_irradiacao,
    'Formador/Pastor': g.formador_pastor_nome, 'Início': dt(g.data_inicio), 'Encerramento': dt(g.data_encerramento),
    'Situação': g.data_encerramento ? 'Inativo' : 'Ativo', 'Difusão': g.grupo_difusao ? 'SIM' : 'NÃO' }));

  if (aba === ABAS[0] || aba === ABAS[1]) {
    const valor = aba === ABAS[1];
    const soma = new Map<string, number>();
    doAno.forEach(l => (['10', '5'] as const).forEach(p => { const k = `${l.membro_id}|${l.ref}|${p}`; soma.set(k, (soma.get(k) || 0) + Number(l[`valor_${p}`] || 0)); }));
    const meses = MESES.slice(de, ate + 1);
    linhas = filtrados.map(m => ({ 'NOME': m.nome, ...Object.fromEntries(meses.flatMap(mes => ['10', '5'].map(p => {
      const v = soma.get(`${m.id}|${mes}|${p}`) || 0;
      return [`${mes.slice(0, 3)} ${p}%`, valor ? brl(v) : v > 0 ? 'SIM' : 'NÃO'];
    }))) }));
    const n = filtrados.length, ids = new Set(filtrados.map(m => m.id));
    const meus = doAno.filter(l => ids.has(l.membro_id) && meses.includes(l.ref));
    if (valor) resumo = `Valor total: 10% ${brl(meus.reduce((t, l) => t + Number(l.valor_10), 0))} · 5% ${brl(meus.reduce((t, l) => t + Number(l.valor_5), 0))}`;
    else {
      const partilhas = new Set(meus.filter(l => Number(l.valor_10) > 0).map(l => `${l.membro_id}|${l.ref}`)).size;
      resumo = `Total de pessoas: ${n} · Partilhas 10%: ${partilhas} · ${n ? Math.round((partilhas / (n * meses.length)) * 100) : 0}%`;
    }
  }

  if (aba === ABAS[2] || aba === ABAS[3]) {
    const celula = (g: any) => g.tipo === 'Aliança' || /c[eé]lula/i.test(g.nome);
    const nomes = Array.from(new Set(d.grupos.filter(g => !g.data_encerramento && celula(g) === (aba === ABAS[2])).map(g => g.nome))).filter(n => n !== 'Sem grupo').sort();
    linhas = nomes.map(nome => {
      const gente = membros.filter(m => (m.situacao || 'ativo') === 'ativo' && grupo(m.grupo_id) === nome);
      const ids = new Set(gente.map(m => m.id));
      const conta = (p: string) => new Set(doAno.filter(l => l.ref === MESES[ate] && ids.has(l.membro_id) && Number(l[p]) > 0).map(l => l.membro_id)).size;
      const pc = (q: number) => `${gente.length ? Math.round((q / gente.length) * 100) : 0}%`;
      const q10 = conta('valor_10'), q5 = conta('valor_5');
      return { [aba === ABAS[2] ? 'Células' : 'Grupos']: nome, 'Grupo de Difusão': d.grupos.some(g => g.nome === nome && g.grupo_difusao) ? 'SIM' : 'NÃO',
        'Qtd. Pessoas': gente.length, 'Partilhas 10%': q10, '% 10': pc(q10), 'Partilhas 5%': q5, '% 5': pc(q5) };
    });
    resumo = `Mês de ${MESES[ate]} de ${ano}`;
  }

  const noPeriodo = (x: string) => (!filtro.ini || (x || '') >= filtro.ini) && (!filtro.fim || (x || '').slice(0, 10) <= filtro.fim);
  if (aba === ABAS[4]) {
    const porId = new Map(membros.map(m => [m.id, m]));
    const itens = d.lanc.filter(l => noPeriodo(l.data_recebimento)).map(l => { const m: any = porId.get(l.membro_id) || {}; return { ...l,
      nome: m.nome ? `${m.ref_externo_id} - ${m.nome}` : l.membro_nome_bruto, tipo: m.tipo_membro || '', gr: grupo(m.grupo_id) || 'Sem grupo', cev: m.centro_evangelizacao || '-' }; })
      .filter(l => !filtro.tipo || l.tipo === filtro.tipo).sort((a, b) => (a.data_recebimento || '').localeCompare(b.data_recebimento || ''));
    const V = { 'VALOR 10%': (x: any) => Number(x.valor_10 || 0), 'VALOR 5%': (x: any) => Number(x.valor_5 || 0) };
    const i = TIPOS5.indexOf(t5);
    const chave = [null, (x: any) => ({ 'ID - NOME': x.nome }), (x: any) => ({ 'DISPONÍVEL': x.disponivel || '-' }), (x: any) => ({ 'ID - NOME': x.nome }),
      (x: any) => ({ 'MÊS': (x.data_recebimento || '').slice(0, 7), 'GRUPO/ CÉLULA': x.gr }), (x: any) => ({ 'GRUPO/ CÉLULA': x.gr }),
      (x: any) => ({ 'MÊS': (x.data_recebimento || '').slice(0, 7), 'CEV': x.cev }), (x: any) => ({ 'CEV': x.cev }), (x: any) => ({ 'CEV': x.cev, 'TIPO': x.tipo })][i];
    if (!chave) linhas = itens.map(l => ({ 'DATA DE RECEBIMENTO': dt(l.data_recebimento), 'ID - NOME': l.nome, 'VALOR 10%': brl(Number(l.valor_10)), 'VALOR 5%': brl(Number(l.valor_5)) }));
    else {
      let r = somar(itens, chave, V);
      if (i === 3) r = r.sort((a, b) => b['VALOR 10%'] - a['VALOR 10%']).slice(0, 10);
      linhas = emReais(r, Object.keys(V));
    }
    resumo = `Total: 10% ${brl(itens.reduce((t, l) => t + Number(l.valor_10), 0))} · 5% ${brl(itens.reduce((t, l) => t + Number(l.valor_5), 0))}`;
  }
  if (aba === ABAS[7]) {
    const porId = new Map(d.benfeitores.map(b => [b.id, b]));
    const itens = d.benf.filter(x => noPeriodo(x.data)).map(x => { const b: any = porId.get(x.benfeitor_id) || {}; return { ...x, nome: `${b.ref_externo_id || ''} - ${b.nome || '?'}`, cev: b.centro_evangelizacao }; })
      .filter(x => !filtro.cev || x.cev === filtro.cev).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    const V = { 'VALOR': (x: any) => Number(x.valor || 0), 'QTD': () => 1 };
    const i = TIPOS8.indexOf(t8);
    if (i === 0) linhas = itens.map(x => ({ 'DATA': dt(x.data), 'ID - NOME': x.nome, 'VALOR': brl(Number(x.valor || 0)), 'DISPONÍVEL': x.disponivel, 'OBSERVAÇÃO': x.descricao }));
    else if (i === 2) {
      const meses = Array.from(new Set<string>(itens.map(x => x.data.slice(0, 7)))).sort();
      linhas = emReais(somar(itens, x => ({ 'ID - NOME': x.nome }), Object.fromEntries(meses.map(m => [`${m.slice(5)}/${m.slice(2, 4)}`, (x: any) => (x.data.startsWith(m) ? Number(x.valor || 0) : 0)]))), meses.map(m => `${m.slice(5)}/${m.slice(2, 4)}`));
    } else {
      let r = somar(itens, x => (i === 3 ? { 'DISPONÍVEL': x.disponivel || '-' } : i === 4 ? { 'MÊS': x.data.slice(0, 7), 'DISPONÍVEL': x.disponivel || '-' } : { 'ID - NOME': x.nome }), V);
      if (i === 5) r = r.sort((a, b) => b.VALOR - a.VALOR).slice(0, 10);
      linhas = emReais(r, ['VALOR']);
    }
    resumo = `Total: ${brl(itens.reduce((t, x) => t + Number(x.valor || 0), 0))}`;
  }

  const pessoa = membros.find(m => m.id === membro);
  const nome = pessoa?.nome;
  let s10 = 0, s5 = 0;
  let corpoPdf: string[][] = [];
  if (aba === ABAS[6] && pessoa) {
    // mês do período: o da referência; 13°, Investimento etc. usam o mês do recebimento
    const mes = (l: any) => { const i = MESES.indexOf(l.ref); return i >= 0 ? i : Number((l.data_recebimento || '').slice(5, 7)) - 1; };
    const porData = somar(doAno.filter(l => l.membro_id === membro && mes(l) >= de && mes(l) <= ate), x => ({ data: x.data_recebimento || '' }),
      { a: x => Number(x.valor_10 || 0), b: x => Number(x.valor_5 || 0) }).sort((x, y) => x.data.localeCompare(y.data));
    const n = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    corpoPdf = porData.map(l => [dt(l.data), n(l.a), n(l.b), n(l.a + l.b)]);
    linhas = corpoPdf.map(l => ({ 'Data de Recebimento': l[0], 'Fundo de Evangelização - 10%': l[1], 'Fundo de Comunhão - 5%': l[2], 'Total': l[3] }));
    s10 = porData.reduce((t, l) => t + l.a, 0);
    s5 = porData.reduce((t, l) => t + l.b, 0);
    resumo = `OLÁ, ${nome?.toUpperCase()}! Total do período: ${brl(s10 + s5)}`;
  }
  const periodo = `${MESES[de]} a ${MESES[ate]} de ${ano}`;
  const mensagem = `Shalom, ${nome?.split(' ')[0]}! Segue o seu extrato individual da Comunhão de Bens (${periodo}).\n10%: ${brl(s10)}\n5%: ${brl(s5)}\nTotal: ${brl(s10 + s5)}\nDeus lhe pague pela sua fidelidade!`;
  const pdfExtrato = () => gerarExtrato(nome || '', `01/${String(de + 1).padStart(2, '0')}/${ano}`, `${new Date(ano, ate + 1, 0).getDate()}/${String(ate + 1).padStart(2, '0')}/${ano}`, corpoPdf);
  const arquivo = `Extrato ${nome} ${ano}.pdf`;
  const fone = (pessoa?.telefone || '').replace(/\D/g, '');
  const whats = fone.length >= 10 ? (fone.length <= 11 ? `55${fone}` : fone) : '';

  const headers = { Authorization: `Bearer ${token}`, 'X-Missao-Id': missaoId || '' };
  const tipoCadastro = aba === ABAS[5] ? 'membro' : aba === ABAS[8] ? 'benfeitor' : null;
  const registros = aba === ABAS[5] ? filtrados : [...d.benfeitores].sort(porCodigo);
  const novo = () => setEdicao(aba === ABAS[5] ? { ref_externo_id: String(Math.max(0, ...membros.map(m => Number(m.ref_externo_id) || 0)) + 1) } : {});

  return (
    <div className="bg-white text-gray-800 rounded-xl p-4 space-y-3">
      <select value={aba} onChange={e => setAba(e.target.value as any)} className="w-full rounded-lg p-3 text-sm font-bold text-white" style={{ background: '#76A5AF' }}>
        {ABAS.map(a => <option key={a} className="text-black bg-white">{a}</option>)}
      </select>
      <div className="flex flex-wrap gap-2 text-sm">
        {[0, 1, 2, 3, 6, 9].includes(ABAS.indexOf(aba)) && aba !== ABAS[9] && (
          <label>Ano <input type="number" value={ano} onChange={e => setAno(Number(e.target.value))} className="border rounded-lg p-2 w-20" /></label>
        )}
        {(aba === ABAS[0] || aba === ABAS[1] || aba === ABAS[6]) && (
          <label>De <select value={de} onChange={e => { const v = Number(e.target.value); setDe(v); if (v > ate) setAte(v); }} className="border rounded-lg p-2">{MESES.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></label>
        )}
        {[0, 1, 2, 3, 6].includes(ABAS.indexOf(aba)) && (
          <label>{aba === ABAS[2] || aba === ABAS[3] ? 'Mês' : 'até'} <select value={ate} onChange={e => { const v = Number(e.target.value); setAte(v); if (v < de) setDe(v); }} className="border rounded-lg p-2">{MESES.map((m, i) => <option key={m} value={i}>{m}</option>)}</select></label>
        )}
        {(aba === ABAS[4] || aba === ABAS[7]) && (['ini', 'fim'] as const).map(k => (
          <label key={k}>{k === 'ini' ? 'Data Inicial' : 'Data Final'} <input type="date" value={filtro[k]} onChange={e => setFiltro({ ...filtro, [k]: e.target.value })} className="border rounded-lg p-2" /></label>
        ))}
        {([['tipo', 'Tipo de Membro', [0, 1, 4, 5], membros.map(m => m.tipo_membro)], ['grupo', 'Célula/ Grupo', [0, 1, 5], membros.map(m => grupo(m.grupo_id))],
          ['cev', 'CEV', [0, 1, 5, 7], [...membros, ...d.benfeitores].map(m => m.centro_evangelizacao)], ['sit', 'Situação', [0, 1, 5], ['ativo', 'inativo']]] as const)
          .filter(f => (f[2] as readonly number[]).includes(ABAS.indexOf(aba))).map(([k, rotulo, , valores]) => (
            <select key={k} aria-label={rotulo} value={filtro[k]} onChange={e => setFiltro({ ...filtro, [k]: e.target.value })} className="border rounded-lg p-2 max-w-[48%]">
              <option value="">{rotulo}: todos</option>
              {Array.from(new Set(valores.filter(Boolean) as string[])).sort().map(v => <option key={v}>{v}</option>)}
            </select>
          ))}
        {(aba === ABAS[4] || aba === ABAS[7]) && (
          <select value={aba === ABAS[4] ? t5 : t8} onChange={e => (aba === ABAS[4] ? setT5 : setT8)(e.target.value)} className="border rounded-lg p-2 w-full">
            {(aba === ABAS[4] ? TIPOS5 : TIPOS8).map(t => <option key={t}>{t}</option>)}
          </select>
        )}
      </div>
      {resumo && <p className="text-sm font-semibold">{resumo}</p>}
      {aba === ABAS[6] && (
        <select value={membro} onChange={e => setMembro(e.target.value)} className="w-full border rounded-lg p-2 text-sm">
          <option value="">— Escolha o membro —</option>
          {membros.map(m => <option key={m.id} value={m.id}>{m.ref_externo_id} · {m.nome}</option>)}
        </select>
      )}
      {tipoCadastro && <button onClick={novo} className="bg-amber-600 text-white rounded-lg px-3 py-2 text-sm">+ Novo {tipoCadastro}</button>}
      {aba === ABAS[6] && linhas.length > 0 && (
        <div className="flex flex-wrap gap-2 text-sm">
          <button onClick={() => compartilhar(pdfExtrato(), arquivo, mensagem)} className="bg-green-600 text-white rounded-lg px-3 py-2">Enviar PDF</button>
          {whats
            ? <a href={`https://wa.me/${whats}?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noreferrer" className="bg-green-600 text-white rounded-lg px-3 py-2">Mensagem no WhatsApp do membro</a>
            : <span className="text-red-600 py-2">Membro sem WhatsApp: edite o cadastro.</span>}
          <button onClick={() => baixar(pdfExtrato(), arquivo)} className="border rounded-lg px-3 py-2">Baixar PDF</button>
        </div>
      )}
      <div key={aba}><Tabela titulo={aba === ABAS[6] && nome ? `Extrato ${nome}` : aba} semPdf={aba === ABAS[6]} linhas={linhas} ids={tipoCadastro ? registros : undefined} onEditar={tipoCadastro ? setEdicao : undefined} /></div>
      {edicao && tipoCadastro && (
        <CadastroModal tipo={tipoCadastro} inicial={edicao} grupos={d.grupos} existentes={aba === ABAS[5] ? membros : registros} headers={headers}
          onFechar={() => setEdicao(null)} onSalvo={() => { setEdicao(null); setVersao(v => v + 1); }} />
      )}
    </div>
  );
}

// Se algo falhar, mostra o motivo em vez de deixar a tela em branco
class Protecao extends React.Component<any, { erro: string }> {
  state = { erro: '' };
  static getDerivedStateFromError(e: any) { return { erro: String(e?.message || e) }; }
  render() {
    const { erro } = this.state;
    if (!erro) return (this as any).props.children;
    return <p className="p-4 text-red-600">Erro ao abrir os relatórios: {erro}</p>;
  }
}

export function Relatorios(props: { token: string; missaoId: string }) {
  return <Protecao><Conteudo {...props} /></Protecao>;
}
