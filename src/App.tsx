import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, Users, Heart, Calendar, MessageSquare, 
  Database, Sparkles, Phone, ShieldAlert, Sparkle, Menu, X, Check, HeartHandshake
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Importar sub-componentes das views
import DashboardView from './components/DashboardView.js';
import BenfeitoresView from './components/BenfeitoresView.js';
import NotificacoesView from './components/NotificacoesView.js';
import MensagensView from './components/MensagensView.js';
import MembrosView from './components/MembrosView.js';
import SchemaView from './components/SchemaView.js';

// Importar tipos
import { 
  Benfeitor, TipoBenfeitoria, Benfeitoria, Interacao, 
  Oracao, MensagemPadrao, MembroObra, NotificacaoPendente, EnvioMensal, DashboardStats 
} from './types.js';

type Tab = 'dashboard' | 'benfeitores' | 'notificacoes' | 'mensagens' | 'membros' | 'schema';

export default function App() {
  
  // Estados de Navegação
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedBenfeitorId, setSelectedBenfeitorId] = useState<string | null>(null);

  // Estados de Dados do CRM
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [benfeitores, setBenfeitores] = useState<Benfeitor[]>([]);
  const [tipos, setTipos] = useState<TipoBenfeitoria[]>([]);
  const [benfeitorias, setBenfeitorias] = useState<Benfeitoria[]>([]);
  const [interacoes, setInteracoes] = useState<Interacao[]>([]);
  const [oracoes, setOracoes] = useState<Oracao[]>([]);
  const [mensagens, setMensagens] = useState<MensagemPadrao[]>([]);
  const [membros, setMembros] = useState<MembroObra[]>([]);
  const [notificacoes, setNotificacoes] = useState<NotificacaoPendente[]>([]);
  const [envios, setEnvios] = useState<EnvioMensal[]>([]);

  // Estados de Carregamento
  const [loadingStats, setLoadingStats] = useState(true);
  const [loadingData, setLoadingData] = useState(true);
  const [syncingMembros, setSyncingMembros] = useState(false);

  // Carregar todos os dados ao iniciar
  const loadAllData = async () => {
    setLoadingData(true);
    try {
      const results = await Promise.allSettled([
        fetch('/api/benfeitores').then(r => r.json()),
        fetch('/api/tipos').then(r => r.json()),
        fetch('/api/benfeitorias').then(r => r.json()),
        fetch('/api/interacoes').then(r => r.json()),
        fetch('/api/oracoes').then(r => r.json()),
        fetch('/api/mensagens').then(r => r.json()),
        fetch('/api/membros').then(r => r.json()),
        fetch('/api/notificacoes').then(r => r.json()),
        fetch('/api/envios').then(r => r.json()),
      ]);

      if (results[0].status === 'fulfilled') setBenfeitores(results[0].value);
      if (results[1].status === 'fulfilled') setTipos(results[1].value);
      if (results[2].status === 'fulfilled') setBenfeitorias(results[2].value);
      if (results[3].status === 'fulfilled') setInteracoes(results[3].value);
      if (results[4].status === 'fulfilled') setOracoes(results[4].value);
      if (results[5].status === 'fulfilled') setMensagens(results[5].value);
      if (results[6].status === 'fulfilled') setMembros(results[6].value);
      if (results[7].status === 'fulfilled') setNotificacoes(results[7].value);
      if (results[8].status === 'fulfilled') setEnvios(results[8].value);
    } catch (e) {
      console.error('Erro ao buscar dados da API:', e);
    } finally {
      setLoadingData(false);
    }
  };

  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const res = await fetch('/api/stats');
      const data = await res.json();
      if (data.stats) {
        setStats(data.stats);
      }
    } catch (e) {
      console.error('Erro ao buscar estatísticas:', e);
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    loadAllData();
    loadStats();
  }, []);

  // Atalho para forçar recarga de tudo
  const handleFullSync = async () => {
    await Promise.all([loadAllData(), loadStats()]);
  };

  // Redirecionamento inteligente entre views
  const handleNavigateToBenfeitores = (filterBenfeitorId?: string) => {
    if (filterBenfeitorId) {
      setSelectedBenfeitorId(filterBenfeitorId);
    } else {
      setSelectedBenfeitorId(null);
    }
    setActiveTab('benfeitores');
  };

  const handleNavigateToNotificacoes = () => {
    setActiveTab('notificacoes');
  };

  // ==========================================
  // OPERAÇÕES CRUD - BENFEITORES
  // ==========================================
  const handleAddBenfeitor = async (data: any) => {
    try {
      const res = await fetch('/api/benfeitores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const novo = await res.json();
        setBenfeitores(prev => [novo, ...prev]);
        await loadStats(); // Recarregar estatísticas
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao cadastrar benfeitor.');
    }
  };

  const handleUpdateBenfeitor = async (id: string, data: any) => {
    try {
      const res = await fetch(`/api/benfeitores/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const atualizado = await res.json();
        setBenfeitores(prev => prev.map(b => b.id === id ? atualizado : b));
        await loadStats();
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao atualizar benfeitor.');
    }
  };

  const handleDeleteBenfeitor = async (id: string) => {
    try {
      const res = await fetch(`/api/benfeitores/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setBenfeitores(prev => prev.filter(b => b.id !== id));
        if (selectedBenfeitorId === id) setSelectedBenfeitorId(null);
        await handleFullSync();
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao excluir benfeitor.');
    }
  };

  // ==========================================
  // OPERAÇÕES CRUD - DOAÇÕES (BENFEITORIAS)
  // ==========================================
  const handleAddBenfeitoria = async (data: any) => {
    try {
      const res = await fetch('/api/benfeitorias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const nova = await res.json();
        setBenfeitorias(prev => [nova, ...prev]);
        await handleFullSync();
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao lançar benfeitoria.');
    }
  };

  const handleDeleteBenfeitoria = async (id: string) => {
    try {
      const res = await fetch(`/api/benfeitorias/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setBenfeitorias(prev => prev.filter(d => d.id !== id));
        await handleFullSync();
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao excluir benfeitoria.');
    }
  };

  // ==========================================
  // OPERAÇÕES - INTERAÇÕES
  // ==========================================
  const handleAddInteracao = async (data: any) => {
    try {
      const res = await fetch('/api/interacoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const nova = await res.json();
        setInteracoes(prev => [nova, ...prev]);
        await loadStats();
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao gravar interatividade.');
    }
  };

  // ==========================================
  // OPERAÇÕES - PEDIDOS DE ORAÇÃO
  // ==========================================
  const handleAddOracao = async (data: any) => {
    try {
      const res = await fetch('/api/oracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const nova = await res.json();
        setOracoes(prev => [nova, ...prev]);
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao gravar pedido de oração.');
    }
  };

  // ==========================================
  // OPERAÇÕES CRUD - TEMPLATES DE MENSAGENS
  // ==========================================
  const handleAddMensagem = async (data: any) => {
    try {
      const res = await fetch('/api/mensagens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const nova = await res.json();
        setMensagens(prev => [...prev, nova]);
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao cadastrar template.');
    }
  };

  const handleUpdateMensagem = async (id: string, data: any) => {
    try {
      const res = await fetch(`/api/mensagens/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const atualizado = await res.json();
        setMensagens(prev => prev.map(m => m.id === id ? atualizado : m));
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao atualizar template.');
    }
  };

  const handleDeleteMensagem = async (id: string) => {
    try {
      const res = await fetch(`/api/mensagens/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setMensagens(prev => prev.filter(m => m.id !== id));
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao deletar template.');
    }
  };

  // ==========================================
  // OPERAÇÕES - NOTIFICAÇÕES (ALERTAS/ANIVERSÁRIOS)
  // ==========================================
  const handleUpdateNotifStatus = async (id: string, status: any) => {
    try {
      const res = await fetch(`/api/notificacoes/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        setNotificacoes(prev => prev.map(n => n.id === id ? { ...n, status } : n));
        await loadStats();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // ==========================================
  // OPERAÇÕES - SINCRONIZAÇÃO DE MEMBROS (wopsh)
  // ==========================================
  const handleSyncMembros = async () => {
    setSyncingMembros(true);
    try {
      const res = await fetch('/api/membros/sync', { method: 'POST' });
      if (res.ok) {
        const novosMembros = await res.json();
        setMembros(novosMembros);
        // recarregar também notificações que podem ter sido geradas
        const resNot = await fetch('/api/notificacoes');
        setNotificacoes(await resNot.json());
        alert('Sincronização com wopsh concluída com sucesso! 5 membros importados e integrados.');
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao sincronizar com wopsh.');
    } finally {
      setSyncingMembros(false);
    }
  };

  // ==========================================
  // OPERAÇÕES - ENVIOS MENSAIS PARA MEMBROS
  // ==========================================
  const handleAddEnvio = async (membro_id: string, mensagem_id: string) => {
    try {
      const res = await fetch('/api/envios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ membro_id, mensagem_id })
      });
      if (res.ok) {
        const novoEnvio = await res.json();
        setEnvios(prev => [...prev, novoEnvio]);
      }
    } catch (e) {
      console.error(e);
      throw e;
    }
  };

  // Links do Sidebar
  const sidebarLinks = [
    { id: 'dashboard', label: 'Painel de Métricas', icon: TrendingUp },
    { id: 'benfeitores', label: 'Benfeitores', icon: Users },
    { id: 'notificacoes', label: 'Alertas Aniversário', icon: Calendar },
    { id: 'mensagens', label: 'Templates de Mensagens', icon: MessageSquare },
    { id: 'membros', label: 'Partilha (Membros)', icon: HeartHandshake },
    { id: 'schema', label: 'Acesso Supabase SQL', icon: Database },
  ] as const;

  return (
    <div className="flex h-screen bg-[#FDFBF7] text-gray-800 overflow-hidden font-sans">
      
      {/* SIDEBAR PARA DESKTOP */}
      <aside id="desktop-sidebar" className="hidden lg:flex lg:flex-col lg:w-72 bg-neutral-900 text-neutral-100 flex-shrink-0 h-full border-r border-neutral-800 relative z-20">
        
        {/* Logo / Nome da Comunidade */}
        <div className="p-6 border-b border-neutral-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-yellow-500 flex items-center justify-center text-white font-bold shadow-md shadow-yellow-500/10">
            <Sparkle className="w-5 h-5 text-neutral-950 animate-spin-slow" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold tracking-wider text-white uppercase font-sans">Shalom CRM</h1>
            <p className="text-[10px] text-yellow-500 font-bold tracking-widest uppercase font-sans">Benfeitores</p>
          </div>
        </div>

        {/* Links de Navegação */}
        <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
          {sidebarLinks.map(link => {
            const isActive = activeTab === link.id;
            const Icon = link.icon;
            
            return (
              <button
                key={link.id}
                onClick={() => {
                  setActiveTab(link.id);
                  if (link.id !== 'benfeitores') {
                    setSelectedBenfeitorId(null);
                  }
                }}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold font-sans tracking-wide transition-all cursor-pointer ${
                  isActive 
                    ? 'bg-yellow-500 text-neutral-950 font-bold shadow-lg shadow-yellow-500/10' 
                    : 'text-neutral-400 hover:text-white hover:bg-neutral-800/50'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-neutral-950' : 'text-neutral-400'}`} />
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Perfil Equipe Operadora */}
        <div className="p-4 border-t border-neutral-800 bg-neutral-950/40 flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-yellow-500/10 border border-yellow-500/20 text-yellow-500 flex items-center justify-center font-bold text-xs">
            SH
          </div>
          <div className="text-left">
            <h4 className="text-xs font-bold text-neutral-200 font-sans">Secretaria Shalom</h4>
            <p className="text-[10px] text-emerald-500 font-medium flex items-center gap-1 font-sans">
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
              Admin / Staff
            </p>
          </div>
        </div>
      </aside>

      {/* PAINEL DE CONTEÚDO PRINCIPAL */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        
        {/* BARRA SUPERIOR MOBILE & HEADER GERAL */}
        <header className="bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between flex-shrink-0 z-10 relative">
          
          <div className="flex items-center gap-3">
            {/* Botão Hambúrguer Mobile */}
            <button 
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-1.5 bg-gray-50 border border-gray-100 rounded-lg lg:hidden text-gray-600 hover:bg-gray-100"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Título Dinâmico do Header */}
            <div>
              <h2 className="text-xs uppercase tracking-wider text-gray-400 font-bold font-sans">Comunidade Shalom</h2>
              <h1 className="text-base font-extrabold text-gray-900 tracking-tight font-sans">
                {activeTab === 'dashboard' && 'Painel Consolidado de Fidelidade'}
                {activeTab === 'benfeitores' && 'Cadastro & Atendimento de Benfeitores'}
                {activeTab === 'notificacoes' && 'Alertas de Envio & Aniversariantes'}
                {activeTab === 'mensagens' && 'Gabaritos de Mensagens e Templates'}
                {activeTab === 'membros' && 'Partilha Formativa com Membros da Obra'}
                {activeTab === 'schema' && 'Banco de Dados Supabase (PostgreSQL)'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Indicador de Status Geral */}
            <div className="hidden sm:flex items-center gap-2 px-3 py-1 bg-yellow-50 border border-yellow-100 rounded-lg text-yellow-800 text-[10px] font-semibold">
              <span className="w-1.5 h-1.5 bg-yellow-500 rounded-full"></span>
              Workspace Shalom Ativo
            </div>
          </div>
        </header>

        {/* CONTAINER DINÂMICO PARA COMPONENTES */}
        <main className="flex-1 overflow-y-auto p-6 bg-[#FAF8F5]">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: 0.15 }}
              className="h-full"
            >
              {activeTab === 'dashboard' && (
                <DashboardView 
                  stats={stats} 
                  onNavigateToBenfeitores={handleNavigateToBenfeitores}
                  onNavigateToNotificacoes={handleNavigateToNotificacoes}
                  onSync={handleFullSync}
                  loading={loadingStats}
                />
              )}

              {activeTab === 'benfeitores' && (
                <BenfeitoresView 
                  benfeitores={benfeitores}
                  tipos={tipos}
                  benfeitorias={benfeitorias}
                  interacoes={interacoes}
                  oracoes={oracoes}
                  selectedBenfeitorId={selectedBenfeitorId}
                  onSelectBenfeitor={setSelectedBenfeitorId}
                  onRefresh={handleFullSync}
                  onAddBenfeitor={handleAddBenfeitor}
                  onUpdateBenfeitor={handleUpdateBenfeitor}
                  onDeleteBenfeitor={handleDeleteBenfeitor}
                  onAddBenfeitoria={handleAddBenfeitoria}
                  onDeleteBenfeitoria={handleDeleteBenfeitoria}
                  onAddInteracao={handleAddInteracao}
                  onAddOracao={handleAddOracao}
                />
              )}

              {activeTab === 'notificacoes' && (
                <NotificacoesView 
                  notificacoes={notificacoes}
                  benfeitores={benfeitores}
                  mensagens={mensagens}
                  onUpdateStatus={handleUpdateNotifStatus}
                  onRefresh={handleFullSync}
                  loading={loadingData}
                />
              )}

              {activeTab === 'mensagens' && (
                <MensagensView 
                  mensagens={mensagens}
                  onAddMensagem={handleAddMensagem}
                  onUpdateMensagem={handleUpdateMensagem}
                  onDeleteMensagem={handleDeleteMensagem}
                  loading={loadingData}
                />
              )}

              {activeTab === 'membros' && (
                <MembrosView 
                  membros={membros}
                  mensagens={mensagens}
                  envios={envios}
                  oracoes={oracoes}
                  onSyncMembros={handleSyncMembros}
                  onAddEnvio={handleAddEnvio}
                  loading={syncingMembros}
                />
              )}

              {activeTab === 'schema' && (
                <SchemaView />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* SELETOR MOBILE DRAWER (HAMBÚRGUER) */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/60 z-30 lg:hidden"
            ></motion.div>
            
            <motion.aside 
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.2 }}
              className="fixed inset-y-0 left-0 w-64 bg-neutral-900 text-neutral-100 z-40 p-5 flex flex-col lg:hidden border-r border-neutral-800"
            >
              <div className="flex items-center justify-between pb-5 border-b border-neutral-800 mb-4">
                <div className="flex items-center gap-2">
                  <Sparkle className="w-5 h-5 text-yellow-500 animate-spin-slow" />
                  <span className="text-sm font-extrabold text-white">Shalom CRM</span>
                </div>
                <button onClick={() => setIsMobileMenuOpen(false)} className="text-gray-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="flex-1 space-y-1">
                {sidebarLinks.map(link => {
                  const isActive = activeTab === link.id;
                  const Icon = link.icon;

                  return (
                    <button
                      key={link.id}
                      onClick={() => {
                        setActiveTab(link.id);
                        if (link.id !== 'benfeitores') {
                          setSelectedBenfeitorId(null);
                        }
                        setIsMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isActive 
                          ? 'bg-yellow-500 text-neutral-950 font-bold' 
                          : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {link.label}
                    </button>
                  );
                })}
              </nav>

              <div className="pt-4 border-t border-neutral-800 mt-auto text-left flex items-center gap-2 text-xs text-neutral-400">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                <span>Secretaria Shalom Ativa</span>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

    </div>
  );
}
