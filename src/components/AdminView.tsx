import React, { useState, useEffect } from 'react';
import { 
  Building2, MapPin, ShieldCheck, UserPlus, Trash2, Edit2, 
  Check, X, RefreshCw, Layers, Plus, Shield, Mail, CheckSquare, Square
} from 'lucide-react';
import { Regional, Missao, UsuarioAdmin, NivelAcesso } from '../types.js';

interface AdminViewProps {
  token: string;
  selectedMissaoId: string;
  onRefreshAll: () => void;
  userRole?: NivelAcesso;
}

export default function AdminView({ token, selectedMissaoId, onRefreshAll, userRole = 'resp_missao' }: AdminViewProps) {
  const [regionais, setRegionais] = useState<Regional[]>([]);
  const [missoes, setMissoes] = useState<Missao[]>([]);
  const [admins, setAdmins] = useState<(UsuarioAdmin & { missaoIds: string[]; regionalIds: string[] })[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modais / Estados de Edição
  const [activeSubTab, setActiveSubTab] = useState<'missoes' | 'regionais' | 'acesso'>('missoes');

  // Formulários - Regional
  const [showRegForm, setShowRegForm] = useState(false);
  const [regNome, setRegNome] = useState('');
  const [regDesc, setRegDesc] = useState('');
  // Tocar na linha abre a edição (mesmo efeito do lápis)
  const abrirEdicao = (e: React.MouseEvent<HTMLTableRowElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const linha = e.currentTarget;
    const lapis = linha.querySelector<HTMLButtonElement>('button[title^="Editar"]');
    if (!lapis) return;
    lapis.click();
    setTimeout(() => document.querySelector('form')?.scrollIntoView({ behavior: 'smooth' }), 80);
  };

  const [editingReg, setEditingReg] = useState<Regional | null>(null);

  // Formulários - Missão
  const [showMissaoForm, setShowMissaoForm] = useState(false);
  const [missaoNome, setMissaoNome] = useState('');
  const [missaoCidade, setMissaoCidade] = useState('');
  const [missaoEstado, setMissaoEstado] = useState('');
  const [missaoRegId, setMissaoRegId] = useState('');
  const [editingMissao, setEditingMissao] = useState<Missao | null>(null);

  // Formulários - Acesso/Admins
  const [showAdminForm, setShowAdminForm] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminNivel, setAdminNivel] = useState<NivelAcesso>('resp_missao');
  const [adminSelectedMissoes, setAdminSelectedMissoes] = useState<string[]>([]);
  const [adminSelectedRegionais, setAdminSelectedRegionais] = useState<string[]>([]);
  const [editingAdmin, setEditingAdmin] = useState<(UsuarioAdmin & { missaoIds: string[]; regionalIds: string[] }) | null>(null);

  const fetchAdminData = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = {
        'Authorization': `Bearer ${token}`,
        'X-Missao-Id': selectedMissaoId
      };

      const [resReg, resMis, resAdm] = await Promise.all([
        fetch('/api/regionais', { headers }),
        fetch('/api/missoes', { headers }),
        fetch('/api/admins', { headers }).catch(() => null)
      ]);

      if (!resReg.ok || !resMis.ok) {
        throw new Error('Não foi possível carregar as informações de Regionais e Cidades/Missões. Por favor, tente novamente.');
      }

      setRegionais(await resReg.json());
      setMissoes(await resMis.json());

      if (resAdm && resAdm.ok) {
        setAdmins(await resAdm.json());
      } else {
        setAdmins([]);
      }
    } catch (e: any) {
      setError(e.message || 'Erro ao carregar dados do painel administrativo.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdminData();
  }, [token, selectedMissaoId]);

  const showSuccessMsg = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(null), 4000);
  };

  // --- REGIONAIS HANDLERS ---
  const handleSaveRegional = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regNome.trim()) return;

    try {
      const isEdit = !!editingReg;
      const url = isEdit ? `/api/regionais/${editingReg.id}` : '/api/regionais';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Missao-Id': selectedMissaoId
        },
        body: JSON.stringify({ nome: regNome, descricao: regDesc })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar regional.');

      showSuccessMsg(isEdit ? 'Regional atualizada!' : 'Regional criada!');
      setShowRegForm(false);
      setEditingReg(null);
      setRegNome('');
      setRegDesc('');
      fetchAdminData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  // --- MISSÕES HANDLERS ---
  const handleSaveMissao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!missaoNome.trim() || (!editingMissao && !missaoRegId)) return;

    try {
      const isEdit = !!editingMissao;
      const url = isEdit ? `/api/missoes/${editingMissao.id}` : '/api/missoes';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Missao-Id': selectedMissaoId
        },
        body: JSON.stringify({
          nome: missaoNome,
          cidade: missaoCidade,
          estado: missaoEstado,
          regional_id: missaoRegId,
          ativo: editingMissao ? editingMissao.ativo : true
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar missão.');

      showSuccessMsg(isEdit ? 'Missão atualizada!' : 'Missão criada com sucesso!');
      setShowMissaoForm(false);
      setEditingMissao(null);
      setMissaoNome('');
      setMissaoCidade('');
      setMissaoEstado('');
      setMissaoRegId('');
      fetchAdminData();
      onRefreshAll(); // Alerta o App para recarregar o cabeçalho se houver novas missões
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleMissaoStatus = async (missao: Missao) => {
    try {
      const res = await fetch(`/api/missoes/${missao.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Missao-Id': selectedMissaoId
        },
        body: JSON.stringify({
          nome: missao.nome,
          cidade: missao.cidade,
          estado: missao.estado,
          ativo: !missao.ativo
        })
      });
      if (res.ok) {
        showSuccessMsg(`Missão de ${missao.nome} foi ${!missao.ativo ? 'ativada' : 'inativada'}.`);
        fetchAdminData();
        onRefreshAll();
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  // --- GESTÃO DE ACESSO HANDLERS ---
  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminEmail.trim()) return;

    try {
      const isEdit = !!editingAdmin;
      const url = isEdit ? `/api/admins/${editingAdmin.id}` : '/api/admins';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          'X-Missao-Id': selectedMissaoId
        },
        body: JSON.stringify({
          email: adminEmail,
          nivel_acesso: adminNivel,
          missaoIds: adminNivel === 'resp_missao' ? adminSelectedMissoes : [],
          regionalIds: adminNivel === 'coord_regional' ? adminSelectedRegionais : []
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar acesso.');

      showSuccessMsg(isEdit ? 'Permissões atualizadas com sucesso!' : 'Novo administrador cadastrado!');
      setShowAdminForm(false);
      setEditingAdmin(null);
      setAdminEmail('');
      setAdminNivel('resp_missao');
      setAdminSelectedMissoes([]);
      setAdminSelectedRegionais([]);
      fetchAdminData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDeleteAdmin = async (id: string, email: string) => {
    if (!confirm(`Deseja realmente revogar permanentemente todos os acessos do e-mail ${email}?`)) return;

    try {
      const res = await fetch(`/api/admins/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-Missao-Id': selectedMissaoId
        }
      });
      if (res.ok) {
        showSuccessMsg(`Acessos do e-mail ${email} revogados.`);
        fetchAdminData();
      } else {
        const d = await res.json();
        throw new Error(d.error || 'Erro ao deletar.');
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const toggleMissionSelectInForm = (mId: string) => {
    if (adminSelectedMissoes.includes(mId)) {
      setAdminSelectedMissoes(prev => prev.filter(id => id !== mId));
    } else {
      setAdminSelectedMissoes(prev => [...prev, mId]);
    }
  };

  const toggleRegionalSelectInForm = (rId: string) => {
    if (adminSelectedRegionais.includes(rId)) {
      setAdminSelectedRegionais(prev => prev.filter(id => id !== rId));
    } else {
      setAdminSelectedRegionais(prev => [...prev, rId]);
    }
  };

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto pb-12 font-sans">
      
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between border-b border-gray-100 pb-5 gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 tracking-tight flex items-center gap-2">
            <Shield className="w-6 h-6 text-yellow-500 animate-pulse" /> Administração Multi-Tenant
          </h1>
          <p className="text-xs text-gray-500 mt-1">Gestão isolada de Regionais, Cidades (Missões) e controle unificado de níveis de acesso de administradores.</p>
        </div>
        <button
          onClick={fetchAdminData}
          className="px-3.5 py-1.5 border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all self-start cursor-pointer shadow-sm"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Atualizar Listagens
        </button>
      </div>

      {/* Alertas */}
      {error && (
        <div className="p-4 bg-rose-50 border border-rose-100 rounded-xl text-rose-800 text-xs font-medium flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="font-extrabold text-rose-950 p-1 hover:bg-rose-100 rounded">X</button>
        </div>
      )}
      {success && (
        <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Banner de permissões para níveis que não são Super Admin */}
      {userRole !== 'super_admin' && (
        <div className="p-4 bg-amber-50 border border-amber-100 rounded-xl text-amber-800 text-xs leading-relaxed">
          <p className="font-bold mb-1">Acesso de Leitura / Visualização Ativo:</p>
          {userRole === 'coord_regional' ? (
            <>Como Coordenador Regional, você pode visualizar todas as Cidades e Missões da sua Regional, mas a criação, edição ou remoção de entidades e a gestão de acessos de novos usuários são reservadas para <strong>Super Administradores</strong>.</>
          ) : (
            <>Como Responsável de Missão, você pode visualizar as Cidades, Missões e Regionais registradas, mas a criação, edição ou remoção de entidades e a gestão de acessos de novos usuários são reservadas para <strong>Super Administradores</strong>.</>
          )}
        </div>
      )}

      {/* Sub-abas de Administração */}
      <div className="flex border-b border-gray-100 gap-1">
        <button
          onClick={() => setActiveSubTab('missoes')}
          className={`px-4 py-2.5 text-xs font-extrabold tracking-wider border-b-2 transition-all cursor-pointer ${
            activeSubTab === 'missoes' 
              ? 'border-yellow-500 text-neutral-950' 
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Cidades & Missões ({missoes.length})
        </button>
        <button
          onClick={() => setActiveSubTab('regionais')}
          className={`px-4 py-2.5 text-xs font-extrabold tracking-wider border-b-2 transition-all cursor-pointer ${
            activeSubTab === 'regionais' 
              ? 'border-yellow-500 text-neutral-950' 
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Regionais ({regionais.length})
        </button>
        {userRole === 'super_admin' && (
          <button
            onClick={() => setActiveSubTab('acesso')}
            className={`px-4 py-2.5 text-xs font-extrabold tracking-wider border-b-2 transition-all cursor-pointer ${
              activeSubTab === 'acesso' 
                ? 'border-yellow-500 text-neutral-950' 
                : 'border-transparent text-gray-500 hover:text-gray-900'
            }`}
          >
            Gestão de Acesso ({admins.length})
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-3">
          <RefreshCw className="w-8 h-8 text-yellow-500 animate-spin" />
          <p className="text-xs text-gray-500 font-bold">Verificando credenciais e carregando tabelas...</p>
        </div>
      ) : (
        <div className="space-y-6">
          
          {/* ==========================================
              SUB-TAB 1: CIDADES & MISSÕES
             ========================================== */}
          {activeSubTab === 'missoes' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center bg-neutral-50 p-4 rounded-xl border border-neutral-100">
                <div>
                  <h3 className="text-xs font-extrabold text-neutral-900">Missões de Trabalho</h3>
                  <p className="text-[10px] text-gray-500">Cidades operadoras que hospedam doadores e partilhas.</p>
                </div>
                {userRole === 'super_admin' && (
                  <button
                    onClick={() => {
                      setEditingMissao(null);
                      setMissaoNome('');
                      setMissaoCidade('');
                      setMissaoEstado('');
                      setMissaoRegId(regionais[0]?.id || '');
                      setShowMissaoForm(true);
                    }}
                    className="px-3.5 py-1.5 bg-yellow-500 hover:bg-yellow-600 active:scale-95 text-neutral-950 text-xs font-extrabold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar Cidade/Missão
                  </button>
                )}
              </div>

              {/* Form de Missão */}
              {showMissaoForm && (
                <form onSubmit={handleSaveMissao} className="p-5 bg-white border border-gray-100 rounded-xl shadow-sm space-y-4 max-w-xl">
                  <h4 className="text-xs font-extrabold text-neutral-900 uppercase tracking-wider">
                    {editingMissao ? 'Editar Missão' : 'Nova Missão / Cidade'}
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2 space-y-1">
                      <label className="text-[10px] text-gray-500 font-bold uppercase">Nome da Missão</label>
                      <input
                        type="text"
                        value={missaoNome}
                        onChange={(e) => setMissaoNome(e.target.value)}
                        placeholder="Ex: Guarulhos"
                        className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:ring-1 focus:ring-yellow-500 focus:outline-none"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-500 font-bold uppercase">Cidade</label>
                      <input
                        type="text"
                        value={missaoCidade}
                        onChange={(e) => setMissaoCidade(e.target.value)}
                        placeholder="Ex: Guarulhos"
                        className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:ring-1 focus:ring-yellow-500 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-500 font-bold uppercase">Estado (Sigla)</label>
                      <input
                        type="text"
                        value={missaoEstado}
                        onChange={(e) => setMissaoEstado(e.target.value)}
                        placeholder="Ex: SP"
                        maxLength={2}
                        className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:ring-1 focus:ring-yellow-500 focus:outline-none"
                      />
                    </div>
                    {!editingMissao && (
                      <div className="col-span-2 space-y-1">
                        <label className="text-[10px] text-gray-500 font-bold uppercase">Regional Vinculada</label>
                        <select
                          value={missaoRegId}
                          onChange={(e) => setMissaoRegId(e.target.value)}
                          className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-yellow-500"
                          required
                        >
                          <option value="">Selecione uma Regional...</option>
                          {regionais.map(r => (
                            <option key={r.id} value={r.id}>{r.nome}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setShowMissaoForm(false)}
                      className="px-3 py-1.5 border border-gray-200 text-gray-600 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white font-extrabold rounded-lg text-xs cursor-pointer"
                    >
                      Salvar Missão
                    </button>
                  </div>
                </form>
              )}

              {/* Lista de Missões */}
              <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto shadow-sm">
                <table className="w-full min-w-[620px] text-left border-collapse">
                  <thead>
                    <tr className="bg-neutral-900 text-white font-bold text-[10px] uppercase tracking-wider border-b border-gray-100">
                      <th className="py-3 px-4">Cidade / Missão</th>
                      <th className="py-3 px-4">Estado</th>
                      <th className="py-3 px-4">Regional</th>
                      <th className="py-3 px-4">Status</th>
                      {userRole === 'super_admin' && <th className="py-3 px-4 text-right">Ações</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {missoes.map(miss => {
                      const reg = regionais.find(r => r.id === miss.regional_id);
                      return (
                        <tr key={miss.id} onClick={abrirEdicao} className="border-b border-gray-50 text-xs hover:bg-neutral-50/50 cursor-pointer">
                          <td className="py-3 px-4 font-extrabold text-neutral-900 flex items-center gap-2">
                            <MapPin className="w-3.5 h-3.5 text-gray-400" />
                            {miss.nome}
                          </td>
                          <td className="py-3 px-4 text-gray-600">{miss.cidade ? `${miss.cidade} - ${miss.estado}` : 'Sem cidade'}</td>
                          <td className="py-3 px-4 font-semibold text-gray-700">{reg ? reg.nome : 'Nenhuma'}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold ${
                              miss.ativo 
                                ? 'bg-emerald-50 border border-emerald-100 text-emerald-700' 
                                : 'bg-rose-50 border border-rose-100 text-rose-700'
                            }`}>
                              {miss.ativo ? 'Ativo' : 'Inativo'}
                            </span>
                          </td>
                          {userRole === 'super_admin' && (
                            <td className="py-3 px-4 text-right">
                              <div className="flex gap-1.5 justify-end">
                                <button
                                  onClick={() => {
                                    setEditingMissao(miss);
                                    setMissaoNome(miss.nome);
                                    setMissaoCidade(miss.cidade || '');
                                    setMissaoEstado(miss.estado || '');
                                    setMissaoRegId(miss.regional_id);
                                    setShowMissaoForm(true);
                                  }}
                                  className="p-1 hover:bg-gray-100 text-gray-600 rounded transition-colors cursor-pointer"
                                  title="Editar missão"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => toggleMissaoStatus(miss)}
                                  className={`p-1 rounded text-xs font-bold cursor-pointer transition-colors ${
                                    miss.ativo 
                                      ? 'hover:bg-rose-50 text-rose-600' 
                                      : 'hover:bg-emerald-50 text-emerald-600'
                                  }`}
                                  title={miss.ativo ? 'Desativar Missão' : 'Ativar Missão'}
                                >
                                  {miss.ativo ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                    {missoes.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-xs text-gray-400 font-bold">Nenhuma missão cadastrada.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              SUB-TAB 2: REGIONAIS
             ========================================== */}
          {activeSubTab === 'regionais' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center bg-neutral-50 p-4 rounded-xl border border-neutral-100">
                <div>
                  <h3 className="text-xs font-extrabold text-neutral-900">Regionais Shalom</h3>
                  <p className="text-[10px] text-gray-500">Divisão territorial que agrupa múltiplas missões sob uma mesma coordenação.</p>
                </div>
                {userRole === 'super_admin' && (
                  <button
                    onClick={() => {
                      setEditingReg(null);
                      setRegNome('');
                      setRegDesc('');
                      setShowRegForm(true);
                    }}
                    className="px-3.5 py-1.5 bg-yellow-500 hover:bg-yellow-600 active:scale-95 text-neutral-950 text-xs font-extrabold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" /> Criar Regional
                  </button>
                )}
              </div>

              {/* Form de Regional */}
              {showRegForm && (
                <form onSubmit={handleSaveRegional} className="p-5 bg-white border border-gray-100 rounded-xl shadow-sm space-y-4 max-w-xl">
                  <h4 className="text-xs font-extrabold text-neutral-900 uppercase tracking-wider">
                    {editingReg ? 'Editar Regional' : 'Nova Regional'}
                  </h4>
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-500 font-bold uppercase">Nome da Regional</label>
                      <input
                        type="text"
                        value={regNome}
                        onChange={(e) => setRegNome(e.target.value)}
                        placeholder="Ex: Regional Nordeste"
                        className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:ring-1 focus:ring-yellow-500 focus:outline-none"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-500 font-bold uppercase">Descrição / Estados Cobertos</label>
                      <textarea
                        value={regDesc}
                        onChange={(e) => setRegDesc(e.target.value)}
                        placeholder="Estados atendidos e detalhes..."
                        rows={2}
                        className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:ring-1 focus:ring-yellow-500 focus:outline-none resize-none"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setShowRegForm(false)}
                      className="px-3 py-1.5 border border-gray-200 text-gray-600 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white font-extrabold rounded-lg text-xs cursor-pointer"
                    >
                      Salvar Regional
                    </button>
                  </div>
                </form>
              )}

              {/* Lista de Regionais */}
              <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto shadow-sm">
                <table className="w-full min-w-[620px] text-left border-collapse">
                  <thead>
                    <tr className="bg-neutral-900 text-white font-bold text-[10px] uppercase tracking-wider border-b border-gray-100">
                      <th className="py-3 px-4">Regional</th>
                      <th className="py-3 px-4">Descrição</th>
                      {userRole === 'super_admin' && <th className="py-3 px-4 text-right">Ações</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {regionais.map(reg => (
                      <tr key={reg.id} onClick={abrirEdicao} className="border-b border-gray-50 text-xs hover:bg-neutral-50/50 cursor-pointer">
                        <td className="py-3 px-4 font-extrabold text-neutral-900 flex items-center gap-2">
                          <Layers className="w-3.5 h-3.5 text-gray-400" />
                          {reg.nome}
                        </td>
                        <td className="py-3 px-4 text-gray-600 max-w-sm break-words">{reg.descricao || 'Sem descrição.'}</td>
                        {userRole === 'super_admin' && (
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => {
                                  setEditingReg(reg);
                                  setRegNome(reg.nome);
                                  setRegDesc(reg.descricao || '');
                                  setShowRegForm(true);
                              }}
                              className="p-1 hover:bg-gray-100 text-gray-600 rounded transition-colors cursor-pointer"
                              title="Editar regional"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {regionais.length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-12 text-center text-xs text-gray-400 font-bold">Nenhuma regional cadastrada.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ==========================================
              SUB-TAB 3: GESTÃO DE ACESSO
             ========================================== */}
          {activeSubTab === 'acesso' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center bg-neutral-50 p-4 rounded-xl border border-neutral-100">
                <div>
                  <h3 className="text-xs font-extrabold text-neutral-900">Controle de Administradores</h3>
                  <p className="text-[10px] text-gray-500">Gerenciamento de quem pode operar dados, conceder acesso e selecionar quais missões o administrador pode gerenciar.</p>
                </div>
                <button
                  onClick={() => {
                    setEditingAdmin(null);
                    setAdminEmail('');
                    setAdminNivel('resp_missao');
                    setAdminSelectedMissoes([]);
                    setAdminSelectedRegionais([]);
                    setShowAdminForm(true);
                  }}
                  className="px-3.5 py-1.5 bg-yellow-500 hover:bg-yellow-600 active:scale-95 text-neutral-950 text-xs font-extrabold rounded-lg flex items-center gap-1.5 cursor-pointer shadow-sm transition-all"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Conceder Acesso (Admin)
                </button>
              </div>

              {/* Form de Admin / Acesso */}
              {showAdminForm && (
                <form onSubmit={handleSaveAdmin} className="p-5 bg-white border border-gray-100 rounded-xl shadow-sm space-y-4 max-w-2xl">
                  <h4 className="text-xs font-extrabold text-neutral-900 uppercase tracking-wider">
                    {editingAdmin ? 'Atualizar Administrador' : 'Conceder Novo Acesso'}
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-500 font-bold uppercase">E-mail Google</label>
                      <input
                        type="email"
                        value={adminEmail}
                        onChange={(e) => setAdminEmail(e.target.value)}
                        placeholder="exemplo@gmail.com"
                        className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:ring-1 focus:ring-yellow-500 focus:outline-none"
                        required
                        disabled={!!editingAdmin}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] text-gray-500 font-bold uppercase">Nível de Acesso</label>
                      <select
                        value={adminNivel}
                        onChange={(e) => setAdminNivel(e.target.value as NivelAcesso)}
                        className="w-full px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-yellow-500"
                        required
                      >
                        <option value="resp_missao">Responsável de Missão (1 Cidade/Missão)</option>
                        <option value="coord_regional">Coordenador Regional (Todas as missões da Regional)</option>
                        <option value="super_admin">Super Administrador (Vê tudo, todas as regionais e missões)</option>
                      </select>
                    </div>

                    {adminNivel === 'coord_regional' && (
                      <div className="col-span-2 space-y-2 pt-1">
                        <label className="text-[10px] text-neutral-500 font-extrabold uppercase block border-b border-gray-100 pb-1">
                          Vincular Regional(is)
                        </label>
                        <p className="text-[10px] text-gray-400">Este coordenador enxergará automaticamente os dados de todas as missões pertencentes à(s) regional(is) marcada(s):</p>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 max-h-48 overflow-y-auto">
                          {regionais.map(r => {
                            const selected = adminSelectedRegionais.includes(r.id);
                            return (
                              <button
                                type="button"
                                key={r.id}
                                onClick={() => toggleRegionalSelectInForm(r.id)}
                                className={`flex items-center gap-2 p-2 border rounded-xl text-left transition-all text-xs cursor-pointer ${
                                  selected 
                                    ? 'bg-blue-50 border-blue-300 font-bold text-blue-900' 
                                    : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-600'
                                }`}
                              >
                                {selected ? <CheckSquare className="w-4 h-4 text-blue-600 flex-shrink-0" /> : <Square className="w-4 h-4 text-gray-300 flex-shrink-0" />}
                                <span className="truncate">{r.nome}</span>
                              </button>
                            );
                          })}
                        </div>
                        {regionais.length === 0 && (
                          <p className="text-xs text-rose-500 font-semibold">Crie regionais primeiro para poder vinculá-las.</p>
                        )}
                      </div>
                    )}

                    {adminNivel === 'resp_missao' && (
                      <div className="col-span-2 space-y-2 pt-1">
                        <label className="text-[10px] text-neutral-500 font-extrabold uppercase block border-b border-gray-100 pb-1">
                          Vincular Cidades / Missões Permitidas
                        </label>
                        <p className="text-[10px] text-gray-400">Este responsável conseguirá ver e alterar apenas os dados destas missões:</p>
                        
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 max-h-48 overflow-y-auto">
                          {missoes.map(m => {
                            const selected = adminSelectedMissoes.includes(m.id);
                            return (
                              <button
                                type="button"
                                key={m.id}
                                onClick={() => toggleMissionSelectInForm(m.id)}
                                className={`flex items-center gap-2 p-2 border rounded-xl text-left transition-all text-xs cursor-pointer ${
                                  selected 
                                    ? 'bg-yellow-50 border-yellow-300 font-bold text-yellow-900' 
                                    : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-600'
                                }`}
                              >
                                {selected ? <CheckSquare className="w-4 h-4 text-yellow-600 flex-shrink-0" /> : <Square className="w-4 h-4 text-gray-300 flex-shrink-0" />}
                                <span className="truncate">{m.nome}</span>
                              </button>
                            );
                          })}
                        </div>
                        {missoes.length === 0 && (
                          <p className="text-xs text-rose-500 font-semibold">Crie missões/cidades primeiro para poder vinculá-las.</p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 justify-end pt-3 border-t border-gray-50">
                    <button
                      type="button"
                      onClick={() => setShowAdminForm(false)}
                      className="px-3 py-1.5 border border-gray-200 text-gray-600 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 bg-neutral-900 hover:bg-neutral-800 text-white font-extrabold rounded-lg text-xs cursor-pointer"
                    >
                      Confirmar Permissão
                    </button>
                  </div>
                </form>
              )}

              {/* Lista de Administradores */}
              <div className="bg-white rounded-xl border border-gray-100 overflow-x-auto shadow-sm">
                <table className="w-full min-w-[620px] text-left border-collapse">
                  <thead>
                    <tr className="bg-neutral-900 text-white font-bold text-[10px] uppercase tracking-wider border-b border-gray-100">
                      <th className="py-3 px-4">E-mail do Operador</th>
                      <th className="py-3 px-4">Nível</th>
                      <th className="py-3 px-4">Escopo de Acesso</th>
                      <th className="py-3 px-4">Concedido por</th>
                      <th className="py-3 px-4 text-right">Revogar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {admins.map(adm => {
                      const isSuper = adm.nivel_acesso === 'super_admin';
                      const isCoordRegional = adm.nivel_acesso === 'coord_regional';
                      return (
                        <tr key={adm.id} onClick={abrirEdicao} className="border-b border-gray-50 text-xs hover:bg-neutral-50/50 cursor-pointer">
                          <td className="py-3 px-4 font-bold text-neutral-900 flex items-center gap-2">
                            <Mail className="w-3.5 h-3.5 text-gray-400" />
                            {adm.email}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold flex items-center gap-1 w-max ${
                              isSuper 
                                ? 'bg-purple-50 border border-purple-100 text-purple-700' 
                                : isCoordRegional
                                ? 'bg-blue-50 border border-blue-100 text-blue-700'
                                : 'bg-emerald-50 border border-emerald-100 text-emerald-700'
                            }`}>
                              <Shield className="w-2.5 h-2.5" />
                              {isSuper ? 'Super Admin' : isCoordRegional ? 'Coord. Regional' : 'Resp. Missão'}
                            </span>
                          </td>
                          <td className="py-3 px-4 max-w-xs truncate font-semibold text-gray-700">
                            {isSuper ? (
                              <span className="text-purple-600 font-extrabold">Todas as Regionais e Missões (Global)</span>
                            ) : isCoordRegional ? (
                              adm.regionalIds && adm.regionalIds.length > 0 ? (
                                adm.regionalIds.map(id => {
                                  const r = regionais.find(x => x.id === id);
                                  return r ? r.nome : '';
                                }).filter(Boolean).join(', ')
                              ) : (
                                <span className="text-rose-500 font-bold">Nenhuma Regional (Acesso Bloqueado)</span>
                              )
                            ) : (
                              adm.missaoIds && adm.missaoIds.length > 0 ? (
                                adm.missaoIds.map(id => {
                                  const m = missoes.find(x => x.id === id);
                                  return m ? m.nome : '';
                                }).filter(Boolean).join(', ')
                              ) : (
                                <span className="text-rose-500 font-bold">Nenhuma (Acesso Bloqueado)</span>
                              )
                            )}
                          </td>
                          <td className="py-3 px-4 text-gray-500">{adm.criado_por || 'Sistema'}</td>
                          <td className="py-3 px-4 text-right">
                            {adm.email.toLowerCase() === 'barbosma1@gmail.com' ? (
                              <span className="text-[10px] text-gray-400 font-bold px-2 py-1 select-none">Proprietário</span>
                            ) : (
                              <div className="flex gap-1 justify-end">
                                <button
                                  onClick={() => {
                                    setEditingAdmin(adm);
                                    setAdminEmail(adm.email);
                                    setAdminNivel(adm.nivel_acesso);
                                    setAdminSelectedMissoes(adm.missaoIds || []);
                                    setAdminSelectedRegionais(adm.regionalIds || []);
                                    setShowAdminForm(true);
                                  }}
                                  className="p-1 hover:bg-gray-100 text-gray-600 rounded transition-colors cursor-pointer"
                                  title="Editar permissões"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteAdmin(adm.id, adm.email)}
                                  className="p-1 hover:bg-rose-50 text-rose-600 rounded cursor-pointer transition-colors"
                                  title="Revogar acesso"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </div>
      )}

    </div>
  );
}
