/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useMemo, useState } from 'react';
import { HandCoins, HeartHandshake, Plus, Search, Trash2, X, Save, Loader2, AlertTriangle } from 'lucide-react';
import { Benfeitor, Benfeitoria, TipoBenfeitoria } from '../types.js';
import { LancamentosTab } from './ProvidenciaSyncView.js';

interface LancamentosViewProps {
  token: string;
  selectedMissaoId: string;
  benfeitores: Benfeitor[];
  tipos: TipoBenfeitoria[];
  benfeitorias: Benfeitoria[];
  onAddBenfeitoria: (data: any) => Promise<void>;
  onDeleteBenfeitoria: (id: string) => Promise<void>;
}

type Modo = 'cb' | 'benfeitoria';

const brl = (v: number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function LancamentosView({
  token, selectedMissaoId, benfeitores, tipos, benfeitorias, onAddBenfeitoria, onDeleteBenfeitoria
}: LancamentosViewProps) {
  const [modo, setModo] = useState<Modo>('cb');

  const apiFetch = useCallback((url: string, options: RequestInit = {}) => {
    return fetch(url, {
      ...options,
      headers: {
        'Authorization': `Bearer ${token || ''}`,
        'X-Missao-Id': selectedMissaoId || '',
        ...(options.headers || {})
      }
    });
  }, [token, selectedMissaoId]);

  const opcoes: { id: Modo; label: string; icon: any }[] = [
    { id: 'cb', label: 'CB (Membros)', icon: HandCoins },
    { id: 'benfeitoria', label: 'Benfeitoria', icon: HeartHandshake }
  ];

  return (
    <div className="max-w-5xl mx-auto p-2 md:p-8 space-y-5">
      <div>
        <h1 className="text-xl font-bold text-gray-800">Lançamentos</h1>
        <p className="text-sm text-gray-500 mt-1">Escolha o tipo de lançamento que quer consultar ou registrar.</p>
      </div>

      <div className="grid grid-cols-2 gap-2 bg-gray-100 p-1 rounded-xl">
        {opcoes.map(o => {
          const Icon = o.icon;
          const ativo = modo === o.id;
          return (
            <button
              key={o.id}
              onClick={() => setModo(o.id)}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                ativo ? 'bg-white text-amber-700 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon className="w-4 h-4" /> {o.label}
            </button>
          );
        })}
      </div>

      {modo === 'cb' && <LancamentosTab apiFetch={apiFetch} />}
      {modo === 'benfeitoria' && (
        <BenfeitoriasLista
          benfeitores={benfeitores}
          tipos={tipos}
          benfeitorias={benfeitorias}
          onAdd={onAddBenfeitoria}
          onDelete={onDeleteBenfeitoria}
        />
      )}
    </div>
  );
}

// ============================================================================
// Lançamentos de Benfeitoria (doações dos benfeitores)
// ============================================================================

const FORM_VAZIO = {
  benfeitor_id: '', tipo_id: '', valor: '', descricao: '',
  data: new Date().toISOString().split('T')[0], confirmado_10: false
};

function BenfeitoriasLista({
  benfeitores, tipos, benfeitorias, onAdd, onDelete
}: {
  benfeitores: Benfeitor[];
  tipos: TipoBenfeitoria[];
  benfeitorias: Benfeitoria[];
  onAdd: (data: any) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [busca, setBusca] = useState('');
  const [limite, setLimite] = useState(50);
  const [modalAberto, setModalAberto] = useState(false);
  const [form, setForm] = useState<typeof FORM_VAZIO>(FORM_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const benfeitorPorId = useMemo(() => new Map(benfeitores.map(b => [b.id, b])), [benfeitores]);
  const tipoPorId = useMemo(() => new Map(tipos.map(t => [t.id, t])), [tipos]);
  const benfeitoresOrdenados = useMemo(
    () => [...benfeitores].sort((a, b) => (a.nome || '').localeCompare(b.nome || '')),
    [benfeitores]
  );

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const lista = benfeitorias.map(d => ({
      d,
      nome: benfeitorPorId.get(d.benfeitor_id)?.nome || '—',
      tipo: tipoPorId.get(d.tipo_id)?.nome || '—'
    }));
    const f = termo ? lista.filter(x => x.nome.toLowerCase().includes(termo)) : lista;
    return f.sort((a, b) => (b.d.data || '').localeCompare(a.d.data || ''));
  }, [benfeitorias, benfeitorPorId, tipoPorId, busca]);

  const totalFiltrado = useMemo(
    () => filtradas.reduce((acc, x) => acc + Number(x.d.valor || 0), 0),
    [filtradas]
  );

  const abrirNovo = () => {
    const dinheiro = tipos.find(t => t.nome === 'Dinheiro');
    setForm({ ...FORM_VAZIO, tipo_id: dinheiro?.id || '' });
    setErro(null);
    setModalAberto(true);
  };

  const salvar = async () => {
    if (!form.benfeitor_id) { setErro('Selecione o benfeitor.'); return; }
    if (!form.tipo_id) { setErro('Selecione o tipo de benfeitoria.'); return; }
    setSalvando(true);
    setErro(null);
    try {
      await onAdd({
        benfeitor_id: form.benfeitor_id,
        tipo_id: form.tipo_id,
        valor: form.valor ? Number(form.valor) : undefined,
        descricao: form.descricao || undefined,
        data: form.data,
        confirmado_10: form.confirmado_10
      });
      setModalAberto(false);
    } catch (e: any) {
      setErro(e?.message || 'Erro ao salvar.');
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (id: string, nome: string, data: string) => {
    if (!confirm(`Excluir a benfeitoria de "${nome}" (${data})?`)) return;
    setExcluindoId(id);
    try { await onDelete(id); } finally { setExcluindoId(null); }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 md:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={busca}
            onChange={e => { setBusca(e.target.value); setLimite(50); }}
            placeholder="Buscar por nome do benfeitor..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
        <button onClick={abrirNovo} className="inline-flex items-center justify-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium px-3 py-2 rounded-lg">
          <Plus className="w-4 h-4" /> Nova Benfeitoria
        </button>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-500">
        <span>{filtradas.length} lançamento(s)</span>
        <span>Soma dos valores: <b className="text-gray-800">{brl(totalFiltrado)}</b></span>
      </div>

      <div className="overflow-x-auto -mx-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-gray-200">
              <th className="px-2 py-2 font-medium">Benfeitor</th>
              <th className="px-2 py-2 font-medium">Data</th>
              <th className="px-2 py-2 font-medium">Tipo</th>
              <th className="px-2 py-2 font-medium text-right">Valor</th>
              <th className="px-2 py-2 font-medium">10%</th>
              <th className="px-2 py-2 font-medium text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtradas.length === 0 && (
              <tr>
                <td colSpan={6} className="px-2 py-8 text-center text-gray-400">
                  Nenhuma benfeitoria encontrada. Os lançamentos do Excel entram aqui depois que a importação de benfeitores for implementada.
                </td>
              </tr>
            )}
            {filtradas.slice(0, limite).map(({ d, nome, tipo }) => (
              <tr key={d.id} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="px-2 py-2 font-medium text-gray-800">{nome}</td>
                <td className="px-2 py-2 text-gray-600 whitespace-nowrap">{d.data || '—'}</td>
                <td className="px-2 py-2 text-gray-600">{tipo}</td>
                <td className="px-2 py-2 text-right text-gray-600 whitespace-nowrap">{d.valor != null ? brl(d.valor) : '—'}</td>
                <td className="px-2 py-2 text-gray-600">{d.confirmado_10 ? 'Sim' : 'Não'}</td>
                <td className="px-2 py-2">
                  <div className="flex justify-end">
                    <button
                      onClick={() => excluir(d.id, nome, d.data)}
                      disabled={excluindoId === d.id}
                      className="p-1.5 text-gray-500 hover:text-red-700 hover:bg-red-50 rounded disabled:opacity-50"
                    >
                      {excluindoId === d.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {limite < filtradas.length && (
        <div className="text-right">
          <button onClick={() => setLimite(l => l + 50)} className="text-xs text-amber-700 hover:underline">Mostrar mais</button>
        </div>
      )}

      {modalAberto && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalAberto(false)}>
          <div className="bg-white rounded-xl w-full max-w-md p-6 space-y-4 max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-800">Nova Benfeitoria</h3>
              <button onClick={() => setModalAberto(false)}><X className="w-4 h-4 text-gray-400" /></button>
            </div>

            {erro && (
              <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /> <span>{erro}</span>
              </div>
            )}

            <div className="space-y-3">
              <Campo label="Benfeitor">
                <select value={form.benfeitor_id} onChange={e => setForm({ ...form, benfeitor_id: e.target.value })} className="bp-input">
                  <option value="">— Selecionar —</option>
                  {benfeitoresOrdenados.map(b => <option key={b.id} value={b.id}>{b.nome}</option>)}
                </select>
              </Campo>
              <Campo label="Tipo">
                <select value={form.tipo_id} onChange={e => setForm({ ...form, tipo_id: e.target.value })} className="bp-input">
                  <option value="">— Selecionar —</option>
                  {tipos.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
                </select>
              </Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Data">
                  <input type="date" value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} className="bp-input" />
                </Campo>
                <Campo label="Valor (R$)">
                  <input type="number" step="0.01" value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} className="bp-input" />
                </Campo>
              </div>
              <Campo label="Observação">
                <textarea value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} className="bp-input" rows={2} />
              </Campo>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.confirmado_10} onChange={e => setForm({ ...form, confirmado_10: e.target.checked })} />
                Confirmado (SIM 10%)
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setModalAberto(false)} className="text-sm px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
              <button onClick={salvar} disabled={salvando} className="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">
                {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Salvar
              </button>
            </div>
          </div>
        </div>
      )}
      <style>{`.bp-input { width: 100%; font-size: 0.875rem; padding: 0.5rem 0.75rem; border: 1px solid #d1d5db; border-radius: 0.5rem; } .bp-input:focus { outline: none; box-shadow: 0 0 0 2px #f59e0b55; }`}</style>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-gray-600 mb-1">{label}</span>
      {children}
    </label>
  );
}
