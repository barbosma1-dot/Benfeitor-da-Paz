import React, { useEffect, useState } from 'react';

export const DISPONIVEIS = ['Brasil 31', 'Brasil 32 Sec Comunitária', 'Envelope', 'Dinheiro', 'Outro'];
export const REFERENCIAS = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro','13°','Investimento','Extra','Outros','Itaú 23','Itaú 26 Sec Comunitária','BB 24','Acerto do mês'];

// A referência fica dentro da observação: "Ref. Agosto — texto livre"
export function lerObs(obs = '') {
  const m = obs.match(/^\s*ref\s*[.:]*\s*/i);
  if (m) {
    const resto = obs.slice(m[0].length);
    const ref = REFERENCIAS.find(r => resto.toLowerCase().startsWith(r.toLowerCase()));
    if (ref) return { ref, texto: resto.slice(ref.length).replace(/^\s*[—-]?\s*/, '') };
  }
  return { ref: '', texto: obs };
}
export const montarObs = (ref: string, texto: string) => (ref ? `Ref. ${ref}${texto ? ` — ${texto}` : ''}` : texto);

export function GraficoMensal({ itens }: { itens: { data?: string; valor: number }[] }) {
  const meses: Record<string, number> = {};
  itens.forEach(i => { if (i.data) meses[i.data.slice(0, 7)] = (meses[i.data.slice(0, 7)] || 0) + i.valor; });
  const ult = Object.keys(meses).sort().slice(-12);
  const max = Math.max(1, ...ult.map(k => meses[k]));
  return (
    <div className="flex items-end gap-1 h-32">
      {ult.map(k => (
        <div key={k} className="flex-1 flex flex-col items-center justify-end h-full" title={meses[k].toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}>
          <div className="w-full bg-amber-500 rounded-t" style={{ height: `${(meses[k] / max) * 85}%` }} />
          <span className="text-[10px] text-gray-500">{k.slice(5)}/{k.slice(2, 4)}</span>
        </div>
      ))}
    </div>
  );
}

export function AniversariosMembros({ token, missaoId }: { token: string; missaoId: string }) {
  const [lista, setLista] = useState<any[]>([]);
  const [grupo, setGrupo] = useState<'comunidade' | 'obra'>('comunidade');
  const [mes, setMes] = useState(new Date().getMonth() + 1);
  useEffect(() => {
    fetch('/api/membros', { headers: { Authorization: `Bearer ${token}`, 'X-Missao-Id': missaoId || '' } })
      .then(r => (r.ok ? r.json() : [])).then(setLista).catch(() => setLista([]));
  }, [token, missaoId]);
  const itens = lista
    .filter(m => m.data_nascimento && Number(m.data_nascimento.slice(5, 7)) === mes && m.situacao !== 'inativo'
      && (grupo === 'obra') === /obra/i.test(m.tipo_membro || ''))
    .sort((a, b) => a.data_nascimento.slice(8).localeCompare(b.data_nascimento.slice(8)));
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4 space-y-2">
      <h2 className="font-semibold text-gray-800">Aniversários de membros</h2>
      <div className="flex gap-2">
        <select className="border rounded-lg p-2 text-sm" value={grupo} onChange={e => setGrupo(e.target.value as any)}>
          <option value="comunidade">Comunidade</option><option value="obra">Obra</option>
        </select>
        <select className="border rounded-lg p-2 text-sm" value={mes} onChange={e => setMes(Number(e.target.value))}>
          {REFERENCIAS.slice(0, 12).map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
        </select>
      </div>
      {itens.length === 0 && <p className="text-sm text-gray-500">Nenhum aniversário cadastrado neste mês.</p>}
      {itens.map(m => (
        <div key={m.id} className="flex justify-between text-sm text-gray-800 border-t border-gray-100 py-1">
          <span>{m.ref_externo_id} · {m.nome}</span><span>{m.data_nascimento.slice(8, 10)}/{m.data_nascimento.slice(5, 7)}</span>
        </div>
      ))}
    </div>
  );
}

const simples = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Campo de digitar: as opções aparecem conforme o texto; Enter ou sair do campo escolhe a primeira
export function CampoSugestao({ valor, opcoes, onChange }: { valor: string; opcoes: string[]; onChange: (v: string) => void }) {
  const [texto, setTexto] = useState(valor);
  const [aberto, setAberto] = useState(false);
  useEffect(() => { setTexto(valor); }, [valor]);
  const t = simples(texto.trim());
  const achadas = !t || texto === valor ? opcoes
    : opcoes.filter(o => simples(o).includes(t))
        .sort((a, b) => Number(simples(b).startsWith(t)) - Number(simples(a).startsWith(t)));
  const escolher = (v: string) => { setTexto(v); onChange(v); setAberto(false); };
  const confirmar = () => {
    setAberto(false);
    if (texto === valor) return;
    escolher(t ? achadas[0] || '' : '');
  };
  return (
    <div>
      <input className="input" value={texto} placeholder="Digite para buscar" autoComplete="off"
        onFocus={e => { setAberto(true); e.target.select(); }}
        onChange={e => { setTexto(e.target.value); setAberto(true); }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } }}
        onBlur={confirmar} />
      {aberto && (
        <div className="border border-gray-300 rounded-lg mt-1 max-h-40 overflow-y-auto">
          {achadas.length === 0 && <p className="p-2 text-sm text-gray-500">Nenhuma opção</p>}
          {achadas.map(o => (
            <button type="button" key={o} onMouseDown={e => e.preventDefault()} onClick={() => escolher(o)}
              className="block w-full text-left px-3 py-2 text-sm hover:bg-amber-50">{o}</button>
          ))}
        </div>
      )}
    </div>
  );
}

const paraTexto = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
function paraIso(texto: string, completar = false) {
  let n = texto.replace(/\D/g, '');
  if (completar && n.length === 4) n += new Date().getFullYear();
  if (completar && n.length === 6) n = `${n.slice(0, 4)}20${n.slice(4)}`;
  if (n.length !== 8) return '';
  const iso = `${n.slice(4)}-${n.slice(2, 4)}-${n.slice(0, 2)}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso && iso >= '2000' ? iso : '';
}

// Data digitada: 05102026, 051026 ou só 0510 (ano atual)
export function CampoData({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  const [texto, setTexto] = useState(paraTexto(valor));
  const [invalida, setInvalida] = useState(false);
  return (
    <div>
      <input className="input" inputMode="numeric" placeholder="dd/mm/aaaa" maxLength={10} value={texto}
        onChange={e => {
          const n = e.target.value.replace(/\D/g, '').slice(0, 8);
          setTexto([n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/'));
          setInvalida(false);
          onChange(paraIso(n));
        }}
        onBlur={() => {
          const iso = paraIso(texto, true);
          if (iso) { setTexto(paraTexto(iso)); onChange(iso); }
          setInvalida(!!texto && !iso);
        }} />
      {invalida && <span className="text-xs text-red-600">Data inválida</span>}
    </div>
  );
}
