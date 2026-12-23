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
