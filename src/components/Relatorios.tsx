import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { REFERENCIAS, lerObs } from './Extras.js';

const MESES = REFERENCIAS.slice(0, 12);
const ABAS = ['Membros', 'Benfeitores', 'Grupos', 'SIM/NÃO', 'Extrato'] as const;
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

function Tabela({ titulo, linhas }: { titulo: string; linhas: Record<string, any>[] }) {
  const [busca, setBusca] = useState('');
  const filtradas = linhas.filter(l => Object.values(l).join(' ').toLowerCase().includes(busca.toLowerCase()));
  const colunas = Object.keys(linhas[0] || {});
  const exportar = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filtradas), titulo.replace(/\//g, '-').slice(0, 31));
    XLSX.writeFile(wb, `${titulo.replace(/\//g, '-')}.xlsx`);
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar..." className="flex-1 border rounded-lg p-2 text-sm" />
        <button onClick={exportar} className="border rounded-lg px-3 text-sm">Exportar</button>
      </div>
      <p className="text-xs text-gray-500">{filtradas.length} registro(s)</p>
      <div className="overflow-auto max-h-[60vh]">
        <table className="text-xs whitespace-nowrap w-full">
          <thead><tr>{colunas.map(c => <th key={c} className="text-left p-2 border-b">{c}</th>)}</tr></thead>
          <tbody>{filtradas.map((l, i) => <tr key={i} className="border-b border-gray-100">{colunas.map(c => <td key={c} className="p-2">{l[c]}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

function Conteudo({ token, missaoId }: { token: string; missaoId: string }) {
  const [aba, setAba] = useState<typeof ABAS[number]>('Membros');
  const [d, setD] = useState<{ membros: any[]; benfeitores: any[]; grupos: any[]; lanc: any[] } | null>(null);
  const [erro, setErro] = useState('');
  const [ano, setAno] = useState(new Date().getFullYear());
  const [membro, setMembro] = useState('');

  useEffect(() => {
    const get = async (u: string) => {
      const r = await fetch(u, { headers: { Authorization: `Bearer ${token}`, 'X-Missao-Id': missaoId || '' } });
      if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`);
      return r.json();
    };
    setD(null); setErro('');
    Promise.all(['/api/membros', '/api/benfeitores', '/api/grupos', '/api/lancamentos-cb'].map(get))
      .then(r => { const [membros, benfeitores, grupos, lanc] = r.map(x => (Array.isArray(x) ? x : [])); setD({ membros, benfeitores, grupos, lanc }); })
      .catch(e => setErro(e.message));
  }, [token, missaoId]);

  if (erro) return <p className="p-4 text-red-600">{erro}</p>;
  if (!d) return <p className="p-4">Carregando...</p>;

  const porCodigo = (a: any, b: any) => Number(a.ref_externo_id || 1e9) - Number(b.ref_externo_id || 1e9);
  const membros = [...d.membros].sort(porCodigo);
  const grupo = (id: string) => d.grupos.find(g => g.id === id)?.nome || '';
  const funcoes = (m: any) => [['is_formador_comunitario', 'Formador Comunitário'], ['is_formador_assistente', 'Formador Assistente'],
    ['is_formador_pessoal', 'Formador Pessoal'], ['is_pastor_grupo', 'Pastor de Grupo'], ['is_nucleo_grupo', 'Núcleo de Grupo'],
    ['is_acompanhador_vocacional', 'Acompanhador Vocacional'], ['is_vocacionado', 'Vocacionado']].filter(([k]) => m[k]).map(([, n]) => n).join(', ');

  let linhas: Record<string, any>[] = [];
  if (aba === 'Membros') linhas = membros.map(m => ({ 'ID': m.ref_externo_id, 'Nome completo': m.nome, 'CV': m.cv, 'Nascimento': dt(m.data_nascimento),
    'WhatsApp': m.telefone, 'E-mail': m.email, 'Entrada': dt(m.data_entrada), 'Célula/Grupo': grupo(m.grupo_id), 'Tipo': m.tipo_membro,
    'Funções': funcoes(m), 'Saída': dt(m.data_saida), 'Situação': m.situacao, 'Centro': m.centro_evangelizacao }));
  if (aba === 'Benfeitores') linhas = [...d.benfeitores].sort(porCodigo).map(b => ({ 'ID': b.ref_externo_id, 'Nome completo': b.nome, 'Apelido': b.apelido,
    'Sexo': b.sexo, 'Nascimento': dt(b.data_nascimento), 'CPF': b.cpf, 'WhatsApp': b.telefone, 'E-mail': b.email, 'Endereço': b.endereco,
    'Centro': b.centro_evangelizacao, 'Entrada': dt(b.data_entrada), 'Saída': dt(b.data_saida), 'Situação': b.status }));
  if (aba === 'Grupos') linhas = d.grupos.map(g => ({ 'Grupo/Célula': g.nome, 'Tipo': g.tipo, 'CEV/Irradiação': g.cev_irradiacao,
    'Formador/Pastor': g.formador_pastor_nome, 'Início': dt(g.data_inicio), 'Encerramento': dt(g.data_encerramento),
    'Situação': g.data_encerramento ? 'Inativo' : 'Ativo', 'Difusão': g.grupo_difusao ? 'SIM' : 'NÃO' }));

  const doAno = d.lanc.map(l => ({ ...l, ...referencia(l) })).filter(l => l.ano === ano);
  if (aba === 'SIM/NÃO') {
    const pagos = new Set(doAno.map(l => `${l.membro_id}|${l.ref}`));
    linhas = membros.filter(m => m.situacao !== 'inativo' || doAno.some(l => l.membro_id === m.id)).map(m => ({
      'ID': m.ref_externo_id, 'Nome': m.nome, 'Tipo': m.tipo_membro, 'Grupo': grupo(m.grupo_id),
      ...Object.fromEntries([...MESES, '13°'].map(r => [r, pagos.has(`${m.id}|${r}`) ? 'SIM' : 'NÃO'])) }));
  }
  if (aba === 'Extrato' && membro) {
    const meus = doAno.filter(l => l.membro_id === membro)
      .sort((a, b) => REFERENCIAS.indexOf(a.ref) - REFERENCIAS.indexOf(b.ref) || (a.data_recebimento || '').localeCompare(b.data_recebimento || ''));
    linhas = meus.map(l => ({ 'Referência': l.ref, 'Data de recebimento': dt(l.data_recebimento), 'Fundo de Evangelização 10%': brl(Number(l.valor_10)),
      'Fundo de Comunhão 5%': brl(Number(l.valor_5)), 'Total': brl(Number(l.valor_10) + Number(l.valor_5)) }));
    if (meus.length) {
      const s10 = meus.reduce((t, l) => t + Number(l.valor_10), 0), s5 = meus.reduce((t, l) => t + Number(l.valor_5), 0);
      linhas.push({ 'Referência': 'TOTAL', 'Data de recebimento': '', 'Fundo de Evangelização 10%': brl(s10), 'Fundo de Comunhão 5%': brl(s5), 'Total': brl(s10 + s5) });
    }
  }
  const nome = membros.find(m => m.id === membro)?.nome;

  return (
    <div className="bg-white text-gray-800 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        {ABAS.map(a => <button key={a} onClick={() => setAba(a)} className={`px-3 py-2 rounded-lg text-sm ${aba === a ? 'bg-amber-600 text-white' : 'border'}`}>{a}</button>)}
      </div>
      {(aba === 'SIM/NÃO' || aba === 'Extrato') && (
        <label className="text-sm">Ano de referência <input type="number" value={ano} onChange={e => setAno(Number(e.target.value))} className="border rounded-lg p-2 w-24" /></label>
      )}
      {aba === 'Extrato' && (
        <select value={membro} onChange={e => setMembro(e.target.value)} className="w-full border rounded-lg p-2 text-sm">
          <option value="">— Escolha o membro —</option>
          {membros.map(m => <option key={m.id} value={m.id}>{m.ref_externo_id} · {m.nome}</option>)}
        </select>
      )}
      <div key={aba}><Tabela titulo={aba === 'Extrato' && nome ? `Extrato ${nome}` : aba} linhas={linhas} /></div>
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
