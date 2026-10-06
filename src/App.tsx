import React, { useState, useEffect, useRef } from 'react';
import { 
  TrendingUp, Users, Heart, Calendar, MessageSquare, 
  Database, Sparkles, Phone, ShieldAlert, Sparkle, Menu, X, Check, HeartHandshake,
  Download, Smartphone, Info, Monitor, Shield, LogOut, Lock, LogIn, ChevronDown, Building2, ListChecks
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Logo from './components/Logo.js';

// Importar sub-componentes das views
// Carregados sob demanda (code-splitting): cada view só é baixada quando o usuário
// realmente clica na aba correspondente, em vez de tudo vir junto no carregamento
// inicial. BenfeitoresView e MembrosView, por exemplo, arrastam a biblioteca "xlsx"
// (exportação para Excel), que sozinha é pesada — antes ela baixava mesmo que o
// usuário só quisesse ver o Dashboard.
const DashboardView = React.lazy(() => import('./components/DashboardView.js'));
const BenfeitoresView = React.lazy(() => import('./components/BenfeitoresView.js'));
const NotificacoesView = React.lazy(() => import('./components/NotificacoesView.js'));
const MensagensView = React.lazy(() => import('./components/MensagensView.js'));
const MembrosView = React.lazy(() => import('./components/MembrosView.js'));
const WopDiffPanel = React.lazy(() => import('./components/WopDiffPanel.js'));
const PoSyncPanel = React.lazy(() => import('./components/PoSyncPanel.js'));
const AdminView = React.lazy(() => import('./components/AdminView.js'));
const LancamentosView = React.lazy(() => import('./components/LancamentosView.js'));
const ProvidenciaSyncView = React.lazy(() => import('./components/ProvidenciaSyncView.js'));

import { supabase } from './lib/supabaseClient.js';

// Importar tipos
import { 
  Benfeitor, TipoBenfeitoria, Benfeitoria, Interacao, 
  Oracao, MensagemPadrao, MembroObra, NotificacaoPendente, EnvioMensal, DashboardStats,
  NivelAcesso
} from './types.js';

type Tab = 'dashboard' | 'benfeitores' | 'lancamentos' | 'notificacoes' | 'mensagens' | 'membros' | 'providencia' | 'admin';

export default function App() {
  
  // Estados de Navegação
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [selectedBenfeitorId, setSelectedBenfeitorId] = useState<string | null>(null);

  // Botão Voltar do Android/navegador: cada nível aberto (aba, detalhe do benfeitor,
  // menu) vira UMA entrada de histórico; voltar desfaz um nível. Sem histórico infinito.
  const navPushedRef = useRef(0);
  const navIgnoreRef = useRef(0);
  const navDepth = (activeTab !== 'dashboard' ? 1 : 0)
    + (activeTab === 'benfeitores' && selectedBenfeitorId ? 1 : 0)
    + (isMobileMenuOpen ? 1 : 0);
  useEffect(() => {
    while (navPushedRef.current < navDepth) {
      window.history.pushState({ bp: navPushedRef.current + 1 }, '');
      navPushedRef.current += 1;
    }
    if (navPushedRef.current > navDepth) {
      const extra = navPushedRef.current - navDepth;
      navPushedRef.current = navDepth;
      navIgnoreRef.current += 1;
      window.history.go(-extra);
    }
  }, [navDepth]);
  useEffect(() => {
    const onPop = () => {
      if (navIgnoreRef.current > 0) { navIgnoreRef.current -= 1; return; }
      navPushedRef.current = Math.max(0, navPushedRef.current - 1);
      if (isMobileMenuOpen) setIsMobileMenuOpen(false);
      else if (activeTab === 'benfeitores' && selectedBenfeitorId) setSelectedBenfeitorId(null);
      else if (activeTab !== 'dashboard') setActiveTab('dashboard');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [isMobileMenuOpen, activeTab, selectedBenfeitorId]);

  // Estados de Autenticação e Multi-tenant
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>('');
  const [userRole, setUserRole] = useState<NivelAcesso>('resp_missao');
  const [userMissoes, setUserMissoes] = useState<any[]>([]);
  const [selectedMissaoId, setSelectedMissaoId] = useState<string>('');
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  // Etapa atual da inicialização — mostrada na tela de carregamento se demorar,
  // para dar pra saber ONDE travou (sessão, servidor ou leitura dos dados).
  const [authStage, setAuthStage] = useState<'sessao' | 'servidor' | 'dados'>('sessao');
  const [slowLoading, setSlowLoading] = useState(false);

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
  const [apiError, setApiError] = useState<string | null>(null);

  // Estados do PWA e Instalação
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showPwaInfo, setShowPwaInfo] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showInstallBanner, setShowInstallBanner] = useState(
    () => localStorage.getItem('shalom_hide_install_banner') !== '1'
  );

  // Guarda a missão cujos dados já vieram junto com a chamada inicial a /api/bootstrap,
  // para o useEffect de troca de missão não buscar os mesmos dados de novo logo em seguida.
  const bootstrapMissaoLoadedRef = useRef<string | null>(null);

  // Wrapper seguro de API com injeção de token e missão ativa.
  // Tem um limite de tempo (20s): se o servidor travar ou demorar demais para
  // responder, a chamada é cancelada e um erro claro é mostrado — em vez do app
  // ficar girando/carregando para sempre sem nunca dar um retorno ao usuário.
  const apiFetch = async (url: string, options: RequestInit = {}) => {
    const token = sessionToken;
    const headers = {
      'Authorization': `Bearer ${token || ''}`,
      'X-Missao-Id': selectedMissaoId || '',
      ...(options.headers || {})
    };
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(url, { ...options, headers, signal: controller.signal });
      return res;
    } catch (e: any) {
      if (e?.name === 'AbortError') {
        throw new Error('O servidor demorou demais para responder. Tente novamente em instantes.');
      }
      throw e;
    } finally {
      clearTimeout(timeoutId);
    }
  };

  // Trava geral contra tela de carregamento infinita: depois de 10s mostra o
  // diagnóstico + botões de recuperação; depois de 40s desiste e cai na tela de
  // login/erro, mesmo que alguma etapa acima nunca tenha respondido.
  useEffect(() => {
    if (!isCheckingAuth) { setSlowLoading(false); return; }
    const slow = setTimeout(() => setSlowLoading(true), 10000);
    const giveUp = setTimeout(() => {
      setApiError((prev) => prev || `A inicialização travou na etapa "${authStage}". Toque em "Limpar cache e recarregar" e tente de novo.`);
      setIsCheckingAuth(false);
    }, 40000);
    return () => { clearTimeout(slow); clearTimeout(giveUp); };
  }, [isCheckingAuth]);

  const limparCacheERecarregar = async () => {
    try {
      const regs = await navigator.serviceWorker?.getRegistrations?.();
      await Promise.all((regs || []).map((r) => r.unregister()));
      const keys = await caches?.keys?.();
      await Promise.all((keys || []).map((k) => caches.delete(k)));
    } catch (e) { console.error(e); }
    sessionStorage.removeItem('sw-reloaded');
    window.location.reload();
  };

  // Gancho de Inicialização de Sessão
  useEffect(() => {
    const checkSession = async () => {
      setIsCheckingAuth(true);
      try {
        // Trava-de-segurança: se getSession() travar (ex: lock preso no navegador),
        // não deixa a tela girando para sempre — cai para a tela de login em 8s.
        const timeout = new Promise<{ data: { session: null } }>((resolve) =>
          setTimeout(() => resolve({ data: { session: null } }), 8000)
        );
        setAuthStage('sessao');
        const { data: { session } } = await Promise.race([
          supabase.auth.getSession(),
          timeout,
        ]);
        if (session) {
          setSessionToken(session.access_token);
          setUserEmail(session.user.email || '');
          setIsAuthenticated(true);
          await verifyBackendAuth(session.access_token);
        } else {
          setIsCheckingAuth(false);
        }
      } catch (e) {
        console.error('Erro ao verificar sessão Supabase:', e);
        setIsCheckingAuth(false);
      }
    };

    checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session) {
        setSessionToken(session.access_token);
        setUserEmail(session.user.email || '');
        setIsAuthenticated(true);
        await verifyBackendAuth(session.access_token);
      } else {
        // NÃO chamar handleLogout() aqui: ele chama supabase.auth.signOut(), que
        // dispara este mesmo listener de novo (SIGNED_OUT) -> laço infinito que
        // trava o navegador. Aqui só limpamos o estado local.
        limparSessaoLocal();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Aplica de uma vez só a resposta de /api/bootstrap nos estados do CRM.
  const applyBootstrapPayload = (data: any) => {
    setBenfeitores(data.benfeitores || []);
    setTipos(data.tipos || []);
    setBenfeitorias(data.benfeitorias || []);
    setInteracoes(data.interacoes || []);
    setOracoes(data.oracoes || []);
    setMensagens(data.mensagens || []);
    setMembros(data.membros || []);
    setNotificacoes(data.notificacoes || []);
    setEnvios(data.envios || []);
    if (data.stats) setStats(data.stats);
  };

  const verifyBackendAuth = async (token: string) => {
    try {
      // Trava-de-segurança: se o backend (ou o Supabase, caso esteja pausado/lento)
      // não responder em 20s, cancela a chamada em vez de travar a tela para sempre.
      setAuthStage('servidor');
      const controller = new AbortController();
      // O timer só é limpo no `finally`, DEPOIS de ler o corpo da resposta: antes
      // ele era limpo assim que os cabeçalhos chegavam, e um `res.json()` lento
      // (payload grande em 4G) ficava sem limite de tempo, travando a tela.
      const timeoutId = setTimeout(() => controller.abort(), 25000);

      // ANTES: /api/auth + 9 tabelas + /api/stats = 11 chamadas HTTP, cada uma
      // reautenticando o usuário do zero (getUser + checagem de admin + consultas
      // de regional/missão) e o dashboard recalculando estatísticas buscando 5
      // tabelas inteiras de novo. AGORA: uma única chamada a /api/bootstrap faz a
      // autenticação uma vez só e devolve login + todos os dados + estatísticas juntos.
      const res = await fetch('/api/bootstrap', {
        headers: { 'Authorization': `Bearer ${token}` },
        signal: controller.signal,
      });
      if (res.ok) {
        setAuthStage('dados');
        const data = await res.json();
        clearTimeout(timeoutId);
        setUserRole(data.nivel_acesso);
        setUserMissoes(data.missoes || []);

        const savedMissaoId = localStorage.getItem('shalom_selected_missao_id');
        const canUseAll = data.nivel_acesso === 'super_admin' || data.nivel_acesso === 'coord_regional';
        const isSavedValid = (data.missoes || []).some((m: any) => m.id === savedMissaoId) || (canUseAll && savedMissaoId === 'all');

        if (savedMissaoId && isSavedValid && savedMissaoId !== data.missaoIdAtiva) {
          // A missão salva pelo usuário é diferente da que o servidor usou como padrão.
          // Só nesse caso (troca de missão salva) é preciso uma segunda chamada,
          // já filtrada por ela — o useEffect de troca de missão cuida disso.
          // Mantém "carregando" ligado: o useEffect de troca de missão busca os dados
          // agora, e desligar aqui fazia o painel mostrar "não foi possível carregar".
          setSelectedMissaoId(savedMissaoId);
        } else {
          const finalMissaoId = data.missaoIdAtiva || (data.nivel_acesso === 'super_admin' ? 'all' : (data.missoes?.[0]?.id || ''));
          localStorage.setItem('shalom_selected_missao_id', finalMissaoId);
          applyBootstrapPayload(data);
          setLoadingData(false);
          setLoadingStats(false);
          // Esses dados já foram carregados agora — evita que o useEffect abaixo
          // dispare uma segunda busca idêntica assim que selectedMissaoId for definido.
          bootstrapMissaoLoadedRef.current = finalMissaoId;
          setSelectedMissaoId(finalMissaoId);
        }
        setIsAuthenticated(true);
      } else {
        clearTimeout(timeoutId);
        const err = await res.json().catch(() => ({}));
        setApiError(err.error || 'Acesso negado ou erro ao obter perfil de usuário.');
        setIsAuthenticated(false);
        // Acesso negado: encerra a sessão deste e-mail para poder entrar com outro.
        // (a mensagem de erro continua na tela; limparSessaoLocal não apaga apiError)
        supabase.auth.signOut().catch(() => {});
      }
    } catch (e: any) {
      console.error('Erro ao verificar backend auth:', e);
      if (e?.name === 'AbortError') {
        setApiError('O servidor demorou demais para responder. Verifique se o projeto Supabase não está pausado (Settings > General no painel do Supabase) e tente novamente.');
      } else {
        setApiError(e.message || 'Erro de rede ao conectar com o gateway de API.');
      }
      setIsAuthenticated(false);
    } finally {
      setIsCheckingAuth(false);
    }
  };

  const handleGoogleLogin = async () => {
    setApiError(null);
    try {
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          // Sempre mostra a lista de contas do Google, para poder trocar de e-mail.
          queryParams: { prompt: 'select_account' }
        }
      });
    } catch (e) {
      console.error(e);
      alert('Erro ao iniciar fluxo do Google Login.');
    }
  };

  // Limpa só o estado local (não fala com o Supabase). Seguro de chamar de dentro
  // do onAuthStateChange.
  const limparSessaoLocal = () => {
    localStorage.removeItem('shalom_selected_missao_id');
    setSessionToken(null);
    setUserEmail('');
    setUserRole('resp_missao');
    setUserMissoes([]);
    setSelectedMissaoId('');
    setIsAuthenticated(false);
    setIsCheckingAuth(false);
  };

  // Sair de verdade (botões "Sair"): limpa o estado e depois encerra no Supabase.
  const handleLogout = async () => {
    limparSessaoLocal();
    await supabase.auth.signOut().catch(() => {});
  };

  useEffect(() => {
    // Detectar se já está rodando em modo standalone (PWA instalado e aberto)
    const checkStandalone = () => {
      const isStandaloneMode = window.matchMedia('(display-mode: standalone)').matches 
        || (window.navigator as any).standalone 
        || document.referrer.includes('android-app://');
      setIsStandalone(isStandaloneMode);
    };
    
    checkStandalone();
    
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      setIsStandalone(e.matches);
    };
    
    try {
      mediaQuery.addEventListener('change', handleDisplayModeChange);
    } catch (err) {
      // Fallback para navegadores antigos
      mediaQuery.addListener(handleDisplayModeChange);
    }

    const handleBeforeInstallPrompt = (e: any) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      try {
        mediaQuery.removeEventListener('change', handleDisplayModeChange);
      } catch (err) {
        mediaQuery.removeListener(handleDisplayModeChange);
      }
    };
  }, []);

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredPrompt(null);
      }
    } else {
      setShowPwaInfo(true);
    }
  };

  // Carregar todos os dados ao iniciar (ou ao trocar de missão).
  // ANTES: 9 chamadas HTTP separadas (uma por tabela), cada uma reautenticando o
  // usuário do zero no servidor. AGORA: uma única chamada a /api/bootstrap, que já
  // busca as 9 tabelas em paralelo no servidor depois de autenticar uma vez só.
  const loadAllData = async () => {
    setLoadingData(true);
    setLoadingStats(true);
    setApiError(null);
    try {
      const res = await apiFetch('/api/bootstrap');
      const data = await res.json().catch(() => ({ error: 'Erro ao processar resposta JSON da API.' }));
      if (!res.ok) {
        throw new Error(data.error || `Erro de servidor: ${res.status}`);
      }
      if (data && data.error) {
        throw new Error(data.error);
      }
      applyBootstrapPayload(data);
    } catch (e: any) {
      console.error('Erro ao buscar dados da API:', e);
      setApiError(e.message || 'Erro de rede ou permissão ao carregar os dados.');
    } finally {
      setLoadingData(false);
      setLoadingStats(false);
    }
  };

  const loadStats = async () => {
    setLoadingStats(true);
    setApiError(null);
    try {
      const res = await apiFetch('/api/stats');
      const data = await res.json().catch(() => ({ error: 'Erro ao processar estatísticas do servidor.' }));
      if (!res.ok) {
        throw new Error(data.error || `Erro de servidor (${res.status})`);
      }
      if (data && data.error) {
        throw new Error(data.error);
      }
      if (data) {
        setStats(data.stats || data);
      }
    } catch (e: any) {
      console.error('Erro ao buscar estatísticas:', e);
      setApiError(e.message || 'Erro de rede ou de configuração ao carregar estatísticas.');
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated && selectedMissaoId) {
      if (bootstrapMissaoLoadedRef.current === selectedMissaoId) {
        // Esses dados já vieram junto com a chamada inicial a /api/bootstrap —
        // evita disparar uma segunda busca idêntica logo em seguida.
        bootstrapMissaoLoadedRef.current = null;
        return;
      }
      loadAllData();
    }
  }, [isAuthenticated, selectedMissaoId]);

  // Atalho para forçar recarga de tudo (dados + estatísticas já vêm juntos)
  const handleFullSync = async () => {
    setApiError(null);
    await loadAllData();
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
      const res = await apiFetch('/api/benfeitores', {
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
      const res = await apiFetch(`/api/benfeitores/${id}`, {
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
      const res = await apiFetch(`/api/benfeitores/${id}`, {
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
      const res = await apiFetch('/api/benfeitorias', {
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

  const handleUpdateBenfeitoria = async (id: string, updates: any) => {
    try {
      const res = await apiFetch(`/api/benfeitorias/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates)
      });
      if (res.ok) {
        const atualizada = await res.json();
        setBenfeitorias(prev => prev.map(d => d.id === id ? atualizada : d));
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao atualizar benfeitoria.');
    }
  };

  const handleDeleteBenfeitoria = async (id: string) => {
    try {
      const res = await apiFetch(`/api/benfeitorias/${id}`, {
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
      const res = await apiFetch('/api/interacoes', {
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
      const res = await apiFetch('/api/oracoes', {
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
      const res = await apiFetch('/api/mensagens', {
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
      const res = await apiFetch(`/api/mensagens/${id}`, {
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
      const res = await apiFetch(`/api/mensagens/${id}`, {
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
      const res = await apiFetch(`/api/notificacoes/${id}`, {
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
      const res = await apiFetch('/api/membros/sync', { method: 'POST' });
      if (res.ok) {
        const resultado = await res.json();
        setMembros(resultado.membros || []);
        
        // recarregar também notificações que podem ter sido geradas
        const resNot = await apiFetch('/api/notificacoes');
        setNotificacoes(await resNot.json());
        
        const count = resultado.count ?? (resultado.membros?.length || 0);
        if (resultado.simulado) {
          alert(`Sincronização simulada concluída! ${count} membros importados e integrados com dados fictícios de exemplo (pois a URL da API do Wopsh está vazia ou contém "example.com").`);
        } else {
          alert(`Sincronização concluída com sucesso! ${count} membros sincronizados da API real do Wopsh.`);
        }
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
      const res = await apiFetch('/api/envios', {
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
    { id: 'lancamentos', label: 'Lançamentos', icon: ListChecks },
    { id: 'notificacoes', label: 'Alertas Aniversário', icon: Calendar },
    { id: 'mensagens', label: 'Templates de Mensagens', icon: MessageSquare },
    { id: 'membros', label: 'Partilha (Membros)', icon: HeartHandshake },
    { id: 'providencia', label: 'Central de Sincronização', icon: Database },
    { id: 'admin', label: 'Painel de Administração', icon: Shield }
  ];

  if (isCheckingAuth) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#FDFBF7] font-sans">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 p-2">
            <Logo className="w-full h-full animate-pulse" variant="onLight" />
          </div>
          <h2 className="text-sm font-semibold text-gray-700">Verificando credenciais e carregando o Benfeitor da Paz...</h2>
          {slowLoading && (
            <div className="flex flex-col items-center gap-3 max-w-xs text-center">
              <p className="text-xs text-gray-500">
                Está demorando mais que o normal (etapa:{' '}
                <b>{authStage === 'sessao' ? 'lendo sessão' : authStage === 'servidor' ? 'aguardando o servidor' : 'baixando os dados'}</b>).
              </p>
              <button onClick={() => window.location.reload()} className="px-4 py-2 rounded-xl bg-[#5D4037] text-white text-xs font-bold">
                Recarregar
              </button>
              <button onClick={limparCacheERecarregar} className="px-4 py-2 rounded-xl border border-gray-300 text-gray-700 text-xs font-bold">
                Limpar cache e recarregar
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#FDFBF7] p-4 font-sans">
        <div className="w-full max-w-md bg-white border border-gray-100 rounded-3xl p-8 shadow-xl text-center space-y-6">
          {/* Logo */}
          <div className="flex flex-col items-center gap-2">
            <div className="w-16 h-16 rounded-2xl bg-white border-2 border-yellow-500 flex items-center justify-center shadow-lg shadow-yellow-500/20 p-3">
              <Logo className="w-full h-full" variant="onLight" />
            </div>
            <h1 className="text-xl font-extrabold text-neutral-900 tracking-tight font-display mt-3">Benfeitor da Paz</h1>
            <p className="text-xs text-yellow-600 font-bold tracking-widest uppercase font-sans">Portal de Benfeitores</p>
          </div>

          <div className="space-y-1">
            <h2 className="text-sm font-bold text-gray-800">Controle Multi-tenant de Missões</h2>
            <p className="text-xs text-gray-500 leading-relaxed">
              Faça login para gerenciar benfeitores, doações, partilhas e interações específicas da sua missão.
            </p>
          </div>

          {apiError && (
            <div className="p-3.5 bg-rose-50 border border-rose-150 rounded-2xl text-rose-800 text-xs text-left leading-relaxed flex items-start gap-2.5 animate-fade-in shadow-xs">
              <ShieldAlert className="w-4.5 h-4.5 text-rose-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold text-rose-900 mb-0.5">Erro de Autenticação:</p>
                <p className="text-[11px] text-rose-700">{apiError}</p>
              </div>
            </div>
          )}

          {/* Botões de Acesso */}
          <div className="space-y-3 pt-2">
            <button
              onClick={handleGoogleLogin}
              className="w-full flex items-center justify-center gap-2 py-3.5 px-4 bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs rounded-xl border border-gray-200 transition-all cursor-pointer shadow-xs active:scale-[0.99]"
            >
              <LogIn className="w-4 h-4 text-gray-500" />
              Entrar com Conta Google
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh bg-[#FDFBF7] text-gray-800 overflow-hidden font-sans">
      
      {/* SIDEBAR PARA DESKTOP */}
      <aside id="desktop-sidebar" className="hidden lg:flex lg:flex-col lg:w-72 bg-neutral-900 text-neutral-100 flex-shrink-0 h-full border-r border-neutral-800 relative z-20">
        
        {/* Logo / Nome da Comunidade */}
        <div className="p-6 border-b border-neutral-800 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shadow-md shadow-yellow-500/10 p-1.5 flex-shrink-0">
            <Logo className="w-full h-full" variant="onLight" />
          </div>
          <div>
            <h1 className="text-sm font-extrabold tracking-wider text-white uppercase font-display">Benfeitor da Paz</h1>
            <p className="text-[10px] text-yellow-500 font-bold tracking-widest uppercase font-sans">Benfeitores</p>
          </div>
        </div>

        {/* Seletor Multi-tenant de Missões */}
        {(userMissoes.length > 0 || userRole === 'super_admin') ? (
          <div className="px-4 pt-4">
            <div className="flex items-center gap-1.5 bg-neutral-800/60 border border-neutral-700/60 py-2 px-3 rounded-xl">
              <Building2 className="w-3.5 h-3.5 text-yellow-500 flex-shrink-0" />
              <select
                value={selectedMissaoId}
                onChange={(e) => {
                  setSelectedMissaoId(e.target.value);
                  localStorage.setItem('shalom_selected_missao_id', e.target.value);
                }}
                className="w-full bg-transparent border-none text-xs font-bold text-neutral-100 focus:outline-hidden cursor-pointer"
              >
                {(userRole === 'super_admin' || userRole === 'coord_regional') && (
                  <option value="all" className="text-neutral-900">
                    {userRole === 'super_admin' ? 'Todas as Missões (Consolidado)' : 'Todas as Missões da Regional (Consolidado)'}
                  </option>
                )}
                {userMissoes.map(m => (
                  <option key={m.id} value={m.id} className="text-neutral-900">{m.nome} ({m.estado})</option>
                ))}
              </select>
            </div>
          </div>
        ) : null}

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

        {/* Bloco de Instalação PWA no Sidebar */}
        <div className="px-4 py-3 mx-4 mb-4 bg-neutral-800/40 rounded-xl border border-neutral-800/80 text-left">
          <p className="text-[10px] text-neutral-400 font-bold uppercase tracking-widest mb-2 flex items-center gap-1 font-sans">
            <Monitor className="w-3 h-3 text-yellow-500" />
            Aplicativo de Trabalho
          </p>
          <div className="space-y-1.5">
            {isStandalone ? (
              <div className="w-full py-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-extrabold rounded-lg text-[11px] flex items-center justify-center gap-2 font-sans select-none">
                <Check className="w-4 h-4 text-emerald-400" />
                App Instalado & Ativo
              </div>
            ) : (
              <button
                onClick={handleInstallApp}
                className="w-full py-2 bg-yellow-500 hover:bg-yellow-600 active:scale-[0.98] text-neutral-950 font-extrabold rounded-lg text-[11px] flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md font-sans"
              >
                <Monitor className="w-3.5 h-3.5 text-neutral-950" />
                Instalar no Computador
              </button>
            )}
            <button
              onClick={() => setShowPwaInfo(true)}
              className="w-full py-1.5 bg-neutral-800 hover:bg-neutral-700 active:scale-[0.98] text-neutral-300 font-bold rounded-lg text-[10px] flex items-center justify-center gap-1.5 cursor-pointer transition-all border border-neutral-700/50 font-sans"
            >
              <Smartphone className="w-3 h-3 text-neutral-400" />
              Como Instalar (Celular/PC)
            </button>
          </div>
        </div>

        {/* Perfil Equipe Operadora */}
        <div className="p-4 border-t border-neutral-800 bg-neutral-950/40 flex flex-col gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-yellow-500/10 border border-yellow-500/20 text-yellow-500 flex items-center justify-center font-bold text-xs flex-shrink-0">
              {userEmail ? userEmail.slice(0, 2).toUpperCase() : 'SH'}
            </div>
            <div className="text-left min-w-0 flex-1">
              <h4 className="text-xs font-bold text-neutral-200 font-sans truncate" title={userEmail}>{userEmail || 'Secretaria'}</h4>
              <p className="text-[10px] text-emerald-500 font-medium flex items-center gap-1 font-sans">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
                {userRole === 'super_admin' ? 'Super Admin' : userRole === 'coord_regional' ? 'Coord. Regional' : 'Resp. Missão'}
              </p>
            </div>
          </div>
          
          <button
            onClick={handleLogout}
            className="w-full py-2 px-3 bg-rose-950/30 hover:bg-rose-900/40 text-rose-300 hover:text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer border border-rose-900/20 active:scale-[0.98]"
            title="Sair do CRM e voltar para tela inicial"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair / Desconectar
          </button>
        </div>
      </aside>

      {/* PAINEL DE CONTEÚDO PRINCIPAL */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">

        {/* Aviso de instalação: discreto, com a logo da marca, alinhado e com
            padding correto. Só aparece 1x por sessão e some sozinho — o
            convite para instalar continua sempre disponível nos botões
            "Instalar no Computador" / "Como Instalar" do menu lateral. */}
        {!isStandalone && showInstallBanner && (
          <div className="flex items-center justify-between gap-3 flex-shrink-0 bg-[#FDF6EC] border-b border-[#5D4037]/15 px-4 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Logo className="w-5 h-5 flex-shrink-0" variant="onLight" />
              <span className="text-[12px] leading-none text-[#5D4037]/80 font-medium truncate">
                Instale o app pelo menu lateral para abrir mais rápido.
              </span>
            </div>
            <button
              onClick={() => {
                localStorage.setItem('shalom_hide_install_banner', '1');
                setShowInstallBanner(false);
              }}
              className="p-1 -m-1 hover:bg-[#5D4037]/10 rounded-full text-[#5D4037]/50 hover:text-[#5D4037] transition-colors cursor-pointer flex-shrink-0 flex items-center justify-center"
              title="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        
        {/* BARRA SUPERIOR MOBILE & HEADER GERAL */}
        <header className="bg-white border-b border-gray-100 px-6 py-3 flex items-center justify-between flex-shrink-0 z-10 relative">
          
          <div className="flex items-center gap-3">
            {/* Botão Hambúrguer Mobile */}
            <button 
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-1.5 bg-gray-50 border border-gray-100 rounded-lg lg:hidden text-gray-600 hover:bg-gray-100"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Logo + Nome, linha única e fina */}
            <div className="flex items-center gap-2">
              <Logo className="w-5 h-5 flex-shrink-0" variant="onLight" />
              <span className="text-sm font-semibold text-gray-800 tracking-tight font-sans">Benfeitor da Paz</span>
            </div>
          </div>
        </header>


        {/* CONTAINER DINÂMICO PARA COMPONENTES */}
        <main className="flex-1 overflow-y-auto p-6 bg-[#FAF8F5]">
          {apiError ? (
            <div className="max-w-3xl mx-auto my-4 bg-white border border-yellow-200 rounded-2xl shadow-sm overflow-hidden font-sans">
              <div className="p-6 bg-yellow-500/10 border-b border-yellow-100 flex items-center gap-3">
                <div className="p-2 bg-yellow-500/20 text-yellow-700 rounded-xl">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-neutral-900 font-sans">Conexão Pendente com o Banco de Dados</h2>
                  <p className="text-xs text-neutral-600 font-sans">O Benfeitor da Paz necessita de configuração para funcionar em produção.</p>
                </div>
              </div>
              
              <div className="p-6 space-y-5">
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 font-sans">O que está acontecendo?</h3>
                  <p className="text-xs text-neutral-700 leading-relaxed font-sans">
                    Sua aplicação está hospedada na Cloudflare Pages, mas as chaves de acesso ao banco de dados Supabase (PostgreSQL) e/ou do Google Gemini não foram configuradas ou não puderam ser acessadas no painel da Cloudflare.
                  </p>
                </div>

                <div className="space-y-3 bg-neutral-50 p-4 rounded-xl border border-neutral-100">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-800 font-sans flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-neutral-600" />
                    Como configurar em 2 minutos:
                  </h3>
                  
                  <ol className="list-decimal pl-4 space-y-2.5 text-xs text-neutral-700 font-sans">
                    <li>
                      Acesse o painel da <strong>Cloudflare</strong> (<a href="https://dash.cloudflare.com" target="_blank" rel="noopener noreferrer" className="text-yellow-600 hover:underline font-bold">dash.cloudflare.com</a>) e vá na aba <strong>Workers & Pages</strong>.
                    </li>
                    <li>
                      Selecione o seu projeto de Pages chamado <strong>benfeitor-da-paz</strong>.
                    </li>
                    <li>
                      Vá na aba superior <strong>Settings</strong> (Configurações) e depois clique em <strong>Environment variables</strong> (Variáveis de ambiente) no menu esquerdo.
                    </li>
                    <li>
                      Na seção <strong>Environment variables</strong>, clique em <strong>Add variables</strong> (Adicionar variáveis) tanto para <em>Production</em> quanto para <em>Preview</em>, e adicione as seguintes variáveis:
                      <div className="mt-2 space-y-1.5 font-mono text-[10px] bg-neutral-900 text-neutral-100 p-2.5 rounded-lg">
                        <div className="flex justify-between border-b border-neutral-800 pb-1 text-yellow-400 font-bold">
                          <span>Variável (Key)</span>
                          <span>Origem do Valor</span>
                        </div>
                        <div className="flex justify-between">
                          <span>SUPABASE_URL</span>
                          <span className="text-neutral-400">URL do seu projeto no Supabase</span>
                        </div>
                        <div className="flex justify-between">
                          <span>SUPABASE_SERVICE_ROLE_KEY</span>
                          <span className="text-neutral-400">Chave service_role (secreta) do Supabase</span>
                        </div>
                        <div className="flex justify-between">
                          <span>GEMINI_API_KEY</span>
                          <span className="text-neutral-400">Chave de API do Google Gemini (IA)</span>
                        </div>
                      </div>
                    </li>
                    <li>
                      Após salvar, vá na aba superior <strong>Deployments</strong> (Implantações), clique nos três pontinhos <strong>(...)</strong> da implantação mais recente e selecione <strong>Retry deployment</strong> (Tentar novamente implantação) para carregar as novas variáveis.
                    </li>
                  </ol>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 font-sans">Detalhes técnicos do erro:</h3>
                  <div className="p-3 bg-rose-50 text-rose-800 rounded-xl border border-rose-100 text-xs font-mono break-words">
                    {apiError}
                  </div>
                </div>

                <div className="pt-2 border-t border-neutral-100 flex items-center justify-between">
                  <span className="text-[11px] text-neutral-500 font-sans">
                    O banco de dados PostgreSQL é gerado automaticamente após a conexão.
                  </span>
                  <button
                    onClick={handleFullSync}
                    className="px-4 py-2 bg-yellow-500 hover:bg-yellow-600 active:scale-95 text-neutral-950 font-extrabold rounded-lg text-xs flex items-center gap-2 cursor-pointer transition-all shadow-md font-sans"
                  >
                    <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                    Tentar Conectar Agora
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.15 }}
                className="h-full"
              >
                <React.Suspense fallback={
                  <div className="flex items-center justify-center h-64 text-gray-400 text-sm font-semibold">
                    Carregando...
                  </div>
                }>
                {activeTab === 'dashboard' && (
                  <DashboardView 
                    stats={stats} 
                    onNavigateToBenfeitores={handleNavigateToBenfeitores}
                    onNavigateToNotificacoes={handleNavigateToNotificacoes}
                    onSync={handleFullSync}
                    loading={loadingStats}
                    token={sessionToken || ''}
                    selectedMissaoId={selectedMissaoId}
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
                    onUpdateBenfeitoria={handleUpdateBenfeitoria}
                    onDeleteBenfeitoria={handleDeleteBenfeitoria}
                    onAddInteracao={handleAddInteracao}
                    onAddOracao={handleAddOracao}
                  />
                )}

                {activeTab === 'lancamentos' && (
                  <LancamentosView
                    token={sessionToken || ''}
                    selectedMissaoId={selectedMissaoId}
                    benfeitores={benfeitores}
                    tipos={tipos}
                    benfeitorias={benfeitorias}
                    onAddBenfeitoria={handleAddBenfeitoria}
                    onDeleteBenfeitoria={handleDeleteBenfeitoria}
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
                  <>
                    <MembrosView 
                      membros={membros}
                      mensagens={mensagens}
                      envios={envios}
                      oracoes={oracoes}
                      onSyncMembros={handleSyncMembros}
                      onAddEnvio={handleAddEnvio}
                      loading={syncingMembros}
                    />
                    <WopDiffPanel />
                  </>
                )}

                {activeTab === 'providencia' && (
                  <ProvidenciaSyncView
                    token={sessionToken || ''}
                    selectedMissaoId={selectedMissaoId}
                  />
                )}

                {activeTab === 'admin' && (
                  <>
                    <AdminView 
                      token={sessionToken} 
                      selectedMissaoId={selectedMissaoId} 
                      onRefreshAll={handleFullSync} 
                      userRole={userRole}
                    />
                    {userRole === 'super_admin' && <PoSyncPanel token={sessionToken || ''} />}
                  </>
                )}
                </React.Suspense>
              </motion.div>
            </AnimatePresence>
          )}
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
                  <div className="w-6 h-6 bg-white rounded-lg p-1 flex-shrink-0">
                    <Logo className="w-full h-full" variant="onLight" />
                  </div>
                  <span className="text-sm font-extrabold text-white font-display">Benfeitor da Paz</span>
                </div>
                <button onClick={() => setIsMobileMenuOpen(false)} className="text-gray-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Seletor Multi-tenant de Missões */}
              {(userMissoes.length > 0 || userRole === 'super_admin') ? (
                <div className="mb-4">
                  <div className="flex items-center gap-1.5 bg-neutral-800/60 border border-neutral-700/60 py-2 px-3 rounded-xl">
                    <Building2 className="w-3.5 h-3.5 text-yellow-500 flex-shrink-0" />
                    <select
                      value={selectedMissaoId}
                      onChange={(e) => {
                        setSelectedMissaoId(e.target.value);
                        localStorage.setItem('shalom_selected_missao_id', e.target.value);
                      }}
                      className="w-full bg-transparent border-none text-xs font-bold text-neutral-100 focus:outline-hidden cursor-pointer"
                    >
                      {(userRole === 'super_admin' || userRole === 'coord_regional') && (
                        <option value="all" className="text-neutral-900">
                          {userRole === 'super_admin' ? 'Todas as Missões (Consolidado)' : 'Todas as Missões da Regional (Consolidado)'}
                        </option>
                      )}
                      {userMissoes.map(m => (
                        <option key={m.id} value={m.id} className="text-neutral-900">{m.nome} ({m.estado})</option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : null}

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

              {/* Instalar App no Mobile Drawer */}
              <div className="px-2 py-3 border-t border-neutral-800/80 my-3 space-y-2">
                {isStandalone ? (
                  <div className="w-full py-2 px-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-extrabold rounded-lg text-xs flex items-center justify-center gap-2 font-sans select-none">
                    <Check className="w-4 h-4 text-emerald-400" />
                    App Instalado & Ativo
                  </div>
                ) : (
                  <button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      handleInstallApp();
                    }}
                    className="w-full py-2 px-3 bg-yellow-500 hover:bg-yellow-600 active:scale-[0.98] text-neutral-950 font-extrabold rounded-lg text-xs flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md font-sans"
                  >
                    <Download className="w-4 h-4 text-neutral-950" />
                    Instalar no Aparelho
                  </button>
                )}
                <button
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setShowPwaInfo(true);
                  }}
                  className="w-full py-2 px-3 bg-neutral-800 hover:bg-neutral-700 active:scale-[0.98] text-neutral-300 font-bold rounded-lg text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-all border border-neutral-700/50 font-sans"
                >
                  <Info className="w-3.5 h-3.5 text-neutral-400" />
                  Como Instalar (Passo a Passo)
                </button>
              </div>

              <div className="pt-4 border-t border-neutral-800 mt-auto text-left flex items-center justify-between gap-2 text-xs text-neutral-400">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
                  <span className="truncate max-w-[130px]" title={userEmail}>{userEmail || 'Secretaria'}</span>
                </div>
                <button
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="p-1 text-neutral-400 hover:text-rose-400 font-bold flex items-center gap-1 text-[10px]"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sair
                </button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Modal de Instruções de Instalação PWA */}
      <AnimatePresence>
        {showPwaInfo && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowPwaInfo(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            ></motion.div>
            
            {/* Card */}
            <motion.div
              initial={{ scale: 0.95, y: 15, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.95, y: 15, opacity: 0 }}
              className="relative bg-white rounded-2xl shadow-xl border border-gray-100 max-w-md w-full overflow-hidden text-left z-10"
            >
              {/* Header */}
              <div className="p-6 bg-neutral-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-yellow-500 animate-pulse" />
                  <div>
                    <h3 className="text-sm font-extrabold font-sans text-white">Como Instalar o Aplicativo</h3>
                    <p className="text-[10px] text-gray-300 font-medium">CRM de Benfeitores na Tela Inicial</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowPwaInfo(false)}
                  className="p-1 rounded-full hover:bg-white/10 text-gray-300 hover:text-white transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Content */}
              <div className="p-6 space-y-4 max-h-[65vh] overflow-y-auto">
                <p className="text-xs text-gray-500 leading-relaxed font-medium">
                  Você pode instalar este CRM diretamente no seu celular (Android ou iPhone) ou computador para utilizá-lo como um aplicativo nativo, com carregamento rápido e acesso offline.
                </p>

                <div className="space-y-3">
                  {/* iOS / Safari */}
                  <div className="flex gap-3 p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                    <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center flex-shrink-0 font-bold text-xs">
                      iOS
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-xs font-bold text-gray-900 font-sans">No iPhone (Safari)</h4>
                      <p className="text-[11px] text-gray-600 leading-relaxed font-sans">
                        1. Toque no botão de <span className="font-bold text-neutral-900">Compartilhar</span> (quadrado com uma seta para cima).<br />
                        2. Role para baixo e toque em <span className="font-semibold text-neutral-900">Adicionar à Tela de Início</span>.<br />
                        3. Confirme clicando em <span className="font-bold text-blue-600">Adicionar</span> no canto superior.
                      </p>
                    </div>
                  </div>

                  {/* Android / Chrome */}
                  <div className="flex gap-3 p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                    <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center flex-shrink-0 font-bold text-xs">
                      AND
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-xs font-bold text-gray-900 font-sans">No Android (Chrome)</h4>
                      <p className="text-[11px] text-gray-600 leading-relaxed font-sans">
                        1. Toque nos <span className="font-bold text-neutral-900">três pontinhos ⋮</span> no canto superior direito.<br />
                        2. Escolha <span className="font-semibold text-neutral-900">Instalar Aplicativo</span> ou <span className="font-semibold text-neutral-900">Adicionar à tela inicial</span>.
                      </p>
                    </div>
                  </div>

                  {/* Desktop */}
                  <div className="flex gap-3 p-3 bg-neutral-50 rounded-xl border border-neutral-100">
                    <div className="w-8 h-8 rounded-full bg-yellow-100 text-yellow-700 flex items-center justify-center flex-shrink-0 font-bold text-xs">
                      PC
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-xs font-bold text-gray-900 font-sans">No Computador (Chrome/Edge)</h4>
                      <p className="text-[11px] text-gray-600 leading-relaxed font-sans">
                        1. Clique no ícone de instalação <span className="font-bold text-neutral-900">⊕</span> na barra de endereços (ao lado da estrela de favoritos).<br />
                        2. <span className="font-semibold text-neutral-900">Caso o ícone não apareça</span>: clique nos <span className="font-bold text-neutral-900">três pontinhos ⋮</span> no canto superior direito, vá em <span className="font-bold text-neutral-900">Salvar e compartilhar</span> e selecione <span className="font-semibold text-neutral-900">Instalar aplicativo...</span> (ou <span className="font-semibold text-neutral-900">Instalar Benfeitor da Paz</span>).
                      </p>
                    </div>
                  </div>
                </div>

                {/* Painel de Diagnóstico de Instalação */}
                <div className="mt-4 p-4 bg-yellow-50/50 rounded-xl border border-yellow-100 space-y-2.5">
                  <h4 className="text-xs font-extrabold text-neutral-900 flex items-center gap-1.5 uppercase tracking-wider font-sans">
                    <ShieldAlert className="w-4 h-4 text-yellow-600" />
                    Diagnóstico de Instalação
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-[10px] font-sans">
                    <div className="bg-white p-2 rounded-lg border border-neutral-100">
                      <span className="text-gray-500 block">Conexão Segura (HTTPS):</span>
                      <span className={`font-bold block mt-0.5 ${window.location.protocol === 'https:' || window.location.hostname === 'localhost' ? 'text-emerald-600' : 'text-red-500'}`}>
                        {window.location.protocol === 'https:' || window.location.hostname === 'localhost' ? 'Sim ✓' : 'Não (Necessário HTTPS) ✗'}
                      </span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-neutral-100">
                      <span className="text-gray-500 block">Suporte PWA (Navegador):</span>
                      <span className="text-emerald-600 font-bold block mt-0.5">
                        {'serviceWorker' in navigator ? 'Disponível ✓' : 'Restrito ✗'}
                      </span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-neutral-100">
                      <span className="text-gray-500 block">Status da Conexão:</span>
                      <span className={`font-bold block mt-0.5 ${navigator.onLine ? 'text-emerald-600' : 'text-yellow-600'}`}>
                        {navigator.onLine ? 'Online ✓' : 'Offline'}
                      </span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-neutral-100">
                      <span className="text-gray-500 block">Instalado como App:</span>
                      <span className={`font-bold block mt-0.5 ${isStandalone ? 'text-emerald-600' : 'text-gray-600'}`}>
                        {isStandalone ? 'Sim ✓' : 'Não (No Navegador)'}
                      </span>
                    </div>
                  </div>
                  <p className="text-[10px] text-gray-500 leading-normal font-sans pt-1">
                    Nota: Se você estiver navegando em uma aba de visualização/iframe de desenvolvedor ou em modo anônimo, o recurso de instalação pode ser bloqueado pelas políticas de segurança do próprio navegador.
                  </p>
                </div>

              </div>

              {/* Footer */}
              <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
                <button
                  onClick={() => setShowPwaInfo(false)}
                  className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold rounded-lg cursor-pointer transition-all shadow-sm"
                >
                  Entendido
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
