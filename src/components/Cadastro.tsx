import React, { useState } from 'react';

type Tipo = 'membro' | 'benfeitor';
const COMUNS = [['nome', 'Nome completo'], ['data_nascimento', 'Nascimento', 'date'], ['telefone', 'WhatsApp'], ['email', 'E-mail'],
  ['data_entrada', 'Data de entrada', 'date'], ['data_saida', 'Data de saída', 'date']];
const CAMPOS: Record<Tipo, string[][]> = {
  membro: [['ref_externo_id', 'Código'], ...COMUNS, ['cv', 'CV'], ['tipo_membro', 'Tipo'], ['centro_evangelizacao', 'Centro de evangelização']],
  benfeitor: [...COMUNS, ['endereco', 'Endereço']],
};
const FUNCOES = [['is_formador_comunitario', 'Formador Comunitário'], ['is_formador_assistente', 'Formador Assistente'], ['is_formador_pessoal', 'Formador Pessoal'],
  ['is_pastor_grupo', 'Pastor de Grupo'], ['is_nucleo_grupo', 'Núcleo de Grupo'], ['is_acompanhador_vocacional', 'Acompanhador Vocacional'], ['is_vocacionado', 'Vocacionado']];

export function CadastroModal({ tipo, inicial, grupos, existentes, headers, onFechar, onSalvo }: {
  tipo: Tipo; inicial: any; grupos: any[]; existentes: any[]; headers: Record<string, string>; onFechar: () => void; onSalvo: () => void;
}) {
  const campoSituacao = tipo === 'membro' ? 'situacao' : 'status';
  const [f, setF] = useState<any>({ [campoSituacao]: 'ativo', ...inicial });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const set = (k: string, v: any) => setF((a: any) => ({ ...a, [k]: v }));
  const tipos = Array.from(new Set(existentes.map(m => m.tipo_membro).filter(Boolean))) as string[];

  const salvar = async () => {
    if (!f.nome?.trim()) return setErro('Informe o nome.');
    if (tipo === 'membro' && f.ref_externo_id && existentes.some(m => m.id !== f.id && String(m.ref_externo_id) === String(f.ref_externo_id)))
      return setErro(`O código ${f.ref_externo_id} já pertence a outro membro.`);
    setSalvando(true); setErro('');
    const chaves = [...CAMPOS[tipo].map(c => c[0]), campoSituacao, ...(tipo === 'membro' ? ['grupo_id', ...FUNCOES.map(x => x[0])] : [])];
    const corpo = Object.fromEntries(chaves.filter(k => f[k] !== undefined).map(k => [k, f[k] === '' ? null : f[k]]));
    const base = tipo === 'membro' ? '/api/membros-providencia' : '/api/benfeitores';
    try {
      const r = await fetch(f.id ? `${base}/${f.id}` : base, { method: f.id ? 'PUT' : 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({} as any))).error || `HTTP ${r.status}`);
      onSalvo();
    } catch (e: any) { setErro(e.message); setSalvando(false); }
  };

  const entrada = 'w-full border border-gray-300 rounded-lg p-2 text-sm';
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center">
      <div className="bg-white text-gray-800 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-3">
        <h3 className="font-bold">{f.id ? 'Editar' : 'Novo'} {tipo}</h3>
        {CAMPOS[tipo].map(([k, rotulo, t]) => (
          <label key={k} className="block text-xs">{rotulo}
            <input type={t || 'text'} list={k === 'tipo_membro' ? 'tipos' : undefined} className={entrada}
              value={t === 'date' ? (f[k] || '').slice(0, 10) : f[k] || ''} onChange={e => set(k, e.target.value)} />
          </label>
        ))}
        <datalist id="tipos">{tipos.map(t => <option key={t} value={t} />)}</datalist>
        {tipo === 'membro' && (
          <>
            <label className="block text-xs">Célula / Grupo
              <select className={entrada} value={f.grupo_id || ''} onChange={e => set('grupo_id', e.target.value)}>
                <option value="">— Sem grupo —</option>
                {grupos.map(g => <option key={g.id} value={g.id}>{g.nome}</option>)}
              </select>
            </label>
            {FUNCOES.map(([k, rotulo]) => (
              <label key={k} className="flex gap-2 text-sm"><input type="checkbox" checked={!!f[k]} onChange={e => set(k, e.target.checked)} />{rotulo}</label>
            ))}
          </>
        )}
        <label className="block text-xs">Situação
          <select className={entrada} value={f[campoSituacao] || 'ativo'} onChange={e => set(campoSituacao, e.target.value)}>
            <option value="ativo">ativo</option><option value="inativo">inativo</option>
          </select>
        </label>
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        <div className="flex gap-2">
          <button onClick={onFechar} className="flex-1 border rounded-lg p-3">Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="flex-1 bg-amber-600 text-white rounded-lg p-3">{salvando ? 'Salvando...' : 'Salvar'}</button>
        </div>
      </div>
    </div>
  );
}
