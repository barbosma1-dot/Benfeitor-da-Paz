import React, { useState } from 'react';
import { CampoData, CampoSugestao, DISPONIVEIS, REFERENCIAS, montarObs } from './Extras.js';

export function FormBenfeitoria({ benfeitorId, benfeitores, tipos, onSalvar, onFechar }: {
  benfeitorId?: string; benfeitores?: any[]; tipos: any[]; onSalvar: (d: any) => Promise<void>; onFechar: () => void;
}) {
  const [f, setF] = useState({ benfeitor_id: benfeitorId || '', data: '', valor: '', disponivel: '', ref: '', obs: '', a_revisar: false });
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const set = (k: string, v: any) => setF(a => ({ ...a, [k]: v }));
  const nomes = (benfeitores || []).map(b => `${b.ref_externo_id ? `${b.ref_externo_id} · ` : ''}${b.nome}`);
  const atual = (benfeitores || []).findIndex(b => b.id === f.benfeitor_id);
  const salvar = async () => {
    const tipo = tipos.find(t => t.nome === 'Dinheiro') || tipos[0];
    if (!f.benfeitor_id) return setErro('Selecione o benfeitor.');
    if (!f.data) return setErro('Informe uma data válida.');
    if (!Number(f.valor.replace(',', '.'))) return setErro('Informe o valor.');
    setSalvando(true); setErro('');
    try {
      await onSalvar({ benfeitor_id: f.benfeitor_id, tipo_id: tipo?.id, data: f.data, valor: Number(f.valor.replace(',', '.')),
        disponivel: f.disponivel, descricao: montarObs(f.ref, f.obs) || undefined, a_revisar: f.a_revisar });
      onFechar();
    } catch (e: any) { setErro(e?.message || 'Erro ao salvar.'); setSalvando(false); }
  };
  const entrada = 'input w-full border border-gray-300 rounded-lg p-2 text-sm';
  const Rotulo = (t: string) => <span className="block text-xs font-medium text-gray-600 mb-1">{t}</span>;
  return (
    <div className="space-y-3 text-gray-800">
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {benfeitores && <div>{Rotulo('Benfeitor')}<CampoSugestao valor={nomes[atual] || ''} opcoes={nomes} onChange={v => set('benfeitor_id', benfeitores[nomes.indexOf(v)]?.id || '')} /></div>}
      <div>{Rotulo('Data de recebimento')}<CampoData valor={f.data} onChange={v => set('data', v)} /></div>
      <div>{Rotulo('Valor')}<input className={entrada} inputMode="decimal" value={f.valor} onChange={e => set('valor', e.target.value)} /></div>
      <div>{Rotulo('Disponível')}<CampoSugestao valor={f.disponivel} opcoes={DISPONIVEIS} onChange={v => set('disponivel', v)} /></div>
      <div>{Rotulo('Referência')}<CampoSugestao valor={f.ref} opcoes={REFERENCIAS} onChange={v => set('ref', v)} /></div>
      <div>{Rotulo('Observação')}<textarea className={entrada} rows={2} value={f.obs} onChange={e => set('obs', e.target.value)} /></div>
      <label className="flex items-center gap-2 text-sm text-red-600 font-medium">
        <input type="checkbox" checked={f.a_revisar} onChange={e => set('a_revisar', e.target.checked)} />A revisar
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={onFechar} className="flex-1 border rounded-lg p-3">Cancelar</button>
        <button type="button" onClick={salvar} disabled={salvando} className="flex-1 bg-amber-600 text-white rounded-lg p-3">{salvando ? 'Salvando...' : 'Salvar'}</button>
      </div>
    </div>
  );
}
