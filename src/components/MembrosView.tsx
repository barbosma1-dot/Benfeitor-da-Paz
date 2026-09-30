import React, { useState, useEffect } from 'react';
import { 
  Users, RefreshCw, Sparkles, Settings, FileText, 
  Send, Check, Clock, AlertCircle, Smartphone, Mail, Save, ChevronRight,
  FileSpreadsheet
} from 'lucide-react';
import { MembroObra, MensagemPadrao, EnvioMensal, Oracao } from '../types.js';
import { exportToExcel } from '../utils/excel.js';

interface MembrosViewProps {
  membros: MembroObra[];
  mensagens: MensagemPadrao[];
  envios: EnvioMensal[];
  oracoes: Oracao[];
  onSyncMembros: () => Promise<void>;
  onAddEnvio: (membro_id: string, mensagem_id: string) => Promise<void>;
  loading: boolean;
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

export default function MembrosView({
  membros,
  mensagens,
  envios,
  oracoes,
  onSyncMembros,
  onAddEnvio,
  loading,
  apiFetch
}: MembrosViewProps) {
  
  const [activeTab, setActiveTab] = useState<'fila' | 'membros' | 'config'>('fila');
  const [selectedMembro, setSelectedMembro] = useState<MembroObra | null>(null);
  const [compiledLetter, setCompiledLetter] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Configurações de sincronização
  const [wopshUrl, setWopshUrl] = useState('https://wopsh.pages.dev/api/membros');
  const [wopshKey, setWopshKey] = useState('');
  const [wopshKeyDefinida, setWopshKeyDefinida] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsErro, setSettingsErro] = useState('');

  // Carregar configurações do servidor ao iniciar
  useEffect(() => {
    apiFetch('/api/settings')
      .then(res => res.json())
      .then(data => {
        if (data.wopsh_api_url) setWopshUrl(data.wopsh_api_url);
        setWopshKeyDefinida(!!data.wopsh_api_key_definida);
      })
      .catch(e => console.error('Erro ao ler ajustes de sincronização', e));
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSettingsErro('');
      const response = await apiFetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wopsh_api_url: wopshUrl, wopsh_api_key: wopshKey })
      });
      if (response.ok) {
        if (wopshKey.trim()) setWopshKeyDefinida(true);
        setWopshKey('');
        setSettingsSaved(true);
        setTimeout(() => setSettingsSaved(false), 2000);
      } else {
        const err = await response.json().catch(() => ({} as any));
        setSettingsErro(err.error || 'Não foi possível salvar. Saia e entre de novo no app.');
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao salvar ajustes de sincronização.');
    }
  };

  // Encontrar template mensal_membro
  const templateMensal = mensagens.find(x => x.tipo === 'mensal_membro' && x.ativo);

  const handleSelectMembro = (m: MembroObra) => {
    setSelectedMembro(m);
    
    // Reunir as intenções de orações dos benfeitores coletadas para repassar aos membros rezarem!
    const intencoesList = oracoes.slice(0, 5).map(o => `"${o.conteudo}"`).join('\n - ');
    const intencoesFinal = intencoesList 
      ? `Lista de Intercessões de Benfeitores:\n - ${intencoesList}`
      : 'Continuar em oração permanente por todas as famílias dos benfeitores.';

    if (templateMensal) {
      // Compilar template
      const text = templateMensal.corpo
        .replace(/{{nome}}/g, m.nome)
        .replace(/{{data}}/g, 'Julho de 2026')
        .replace(/{{conteudo}}/g, intencoesFinal);
      setCompiledLetter(text);
    } else {
      setCompiledLetter(`Caro(a) ${m.nome},\n\nSegue a escala de intercessão deste mês de Julho/2026. Rezemos especialmente pelos benfeitores da nossa obra.\n\n${intencoesFinal}\n\nShalom!`);
    }
  };

  const handleSendLetter = async () => {
    if (!selectedMembro || !templateMensal) return;
    setIsSending(true);
    try {
      // Registrar envio mensal
      await onAddEnvio(selectedMembro.id, templateMensal.id);
      alert(`Conteúdo mensal registrado para ${selectedMembro.nome}! Notificação em fila enviada.`);
      setSelectedMembro(null);
    } catch (e) {
      console.error(e);
      alert('Erro ao registrar envio.');
    } finally {
      setIsSending(false);
    }
  };

  const handleExportExcel = () => {
    const dataToExport = membros.map(m => ({
      'ID': m.id,
      'Nome': m.nome,
      'E-mail': m.email || '',
      'Telefone': m.telefone || '',
      'ID Externo (Ref)': m.ref_externo_id || '',
      'Data de Sincronização': m.data_sincronizacao ? new Date(m.data_sincronizacao).toLocaleString('pt-BR') : ''
    }));
    exportToExcel(dataToExport, `Membros_Shalom_${new Date().toISOString().split('T')[0]}`, 'Membros');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in h-[calc(100vh-120px)] overflow-hidden font-sans">
      
      {/* Coluna da Esquerda: Navegação e Sincronização */}
      <div className="lg:col-span-1 bg-white border border-gray-100 rounded-2xl flex flex-col h-full overflow-hidden shadow-xs">
        
        {/* Cabeçalho */}
        <div className="p-4 border-b border-gray-100 space-y-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 tracking-tight flex items-center gap-1.5">
              <Users className="w-4 h-4 text-yellow-500" /> Membros da Obra ({membros.length})
            </h2>
            <div className="flex items-center gap-1">
              <button
                onClick={handleExportExcel}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs py-1.5 px-2.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                title="Exportar Membros para Excel"
              >
                <FileSpreadsheet className="w-3 h-3" /> Exportar
              </button>
              <button
                onClick={onSyncMembros}
                disabled={loading}
                className="bg-yellow-50 hover:bg-yellow-100 border border-yellow-200 text-yellow-700 font-bold text-xs py-1.5 px-3 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-xs disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Sincronizar
              </button>
            </div>
          </div>

          {/* Abas */}
          <div className="flex bg-gray-50 p-1 rounded-lg">
            <button
              onClick={() => { setActiveTab('fila'); setSelectedMembro(null); }}
              className={`flex-1 text-center py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                activeTab === 'fila' ? 'bg-white shadow-xs text-gray-800' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Envio Mensal
            </button>
            <button
              onClick={() => { setActiveTab('membros'); setSelectedMembro(null); }}
              className={`flex-1 text-center py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                activeTab === 'membros' ? 'bg-white shadow-xs text-gray-800' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Lista ({membros.length})
            </button>
            <button
              onClick={() => { setActiveTab('config'); setSelectedMembro(null); }}
              className={`flex-1 text-center py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                activeTab === 'config' ? 'bg-white shadow-xs text-gray-800' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Integração wopsh
            </button>
          </div>
        </div>

        {/* Listas Conforme Aba Selecionada */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          
          {/* ABA 1: FILA DE ENVIOS MENSAIS */}
          {activeTab === 'fila' && (
            membros.length === 0 ? (
              <p className="p-8 text-center text-gray-400 text-xs py-20">Sincronize os membros da obra para listar.</p>
            ) : (
              membros.map(m => {
                // Checar se já foi enviado este mês
                const jaEnviado = envios.some(e => e.membro_id === m.id && e.status === 'enviado');
                const isSelected = selectedMembro?.id === m.id;

                return (
                  <div
                    key={m.id}
                    onClick={() => handleSelectMembro(m)}
                    className={`p-3.5 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected ? 'bg-yellow-50/40 border-r-4 border-yellow-500' : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-xs flex-shrink-0">
                        {m.nome.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-gray-800 truncate">{m.nome}</h4>
                        <p className="text-[9px] text-gray-400 font-mono">Último envio: {jaEnviado ? 'Julho/2026 (Enviado)' : 'Pendente este mês'}</p>
                      </div>
                    </div>
                    <div className="flex-shrink-0">
                      <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        jaEnviado ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                      }`}>
                        {jaEnviado ? 'Enviado' : 'Pendente'}
                      </span>
                    </div>
                  </div>
                );
              })
            )
          )}

          {/* ABA 2: LISTA COMPLETA DE MEMBROS */}
          {activeTab === 'membros' && (
            membros.length === 0 ? (
              <p className="p-8 text-center text-gray-400 text-xs py-20">Nenhum membro carregado.</p>
            ) : (
              membros.map(m => (
                <div key={m.id} className="p-4 text-left hover:bg-gray-50 flex flex-col space-y-1">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-gray-800">{m.nome}</h4>
                    <span className="text-[9px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded font-mono">
                      Ref: {m.ref_externo_id || 'N/A'}
                    </span>
                  </div>
                  <p className="text-[10px] text-gray-400 font-mono">{m.email || 'Sem e-mail'} | {m.telefone || 'Sem fone'}</p>
                  <p className="text-[9px] text-gray-400">Sincronizado: {new Date(m.data_sincronizacao).toLocaleString('pt-BR')}</p>
                </div>
              ))
            )
          )}

          {/* ABA 3: AJUSTES DE CONFIGURAÇÃO DE SINCRONIZAÇÃO */}
          {activeTab === 'config' && (
            <form onSubmit={handleSaveSettings} className="p-5 space-y-4 text-left">
              <div className="bg-blue-50/50 border border-blue-100 p-3.5 rounded-xl space-y-1.5">
                <h4 className="text-xs font-bold text-blue-800 flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5" /> Conexão wopsh.pages.dev
                </h4>
                <p className="text-[10px] text-blue-700 leading-relaxed">
                  O CRM sincroniza a tabela de <code>membros_obra</code> diretamente com o banco de dados principal do app da obra em <strong>wopsh.pages.dev</strong> por meio de requisições de API REST seguras.
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">API REST Endpoint (wopsh)</label>
                <input
                  type="url"
                  required
                  value={wopshUrl}
                  onChange={(e) => setWopshUrl(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Authorization Token (Bearer/Secret)</label>
                <input
                  type="password"
                  required={!wopshKeyDefinida}
                  autoComplete="off"
                  placeholder={wopshKeyDefinida ? '•••••• chave já cadastrada (deixe vazio para manter)' : 'Cole a chave do wopsh'}
                  value={wopshKey}
                  onChange={(e) => setWopshKey(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden"
                />
              </div>

              {settingsErro && (
                <p className="text-xs text-red-600 font-medium">{settingsErro}</p>
              )}

              <button
                type="submit"
                className="w-full bg-yellow-500 hover:bg-yellow-600 text-white font-bold text-xs py-2 px-4 rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              >
                <Save className="w-4 h-4" /> 
                {settingsSaved ? 'Configurações Salvas!' : 'Salvar Ajustes'}
              </button>
            </form>
          )}

        </div>
      </div>

      {/* Painel do Corpo Mensal e Envio */}
      <div className="lg:col-span-2 bg-white border border-gray-100 rounded-2xl flex flex-col h-full overflow-hidden shadow-xs">
        {selectedMembro ? (
          <div className="flex-1 flex flex-col h-full overflow-hidden text-left">
            
            {/* Header */}
            <div className="p-5 border-b border-gray-100 flex-shrink-0 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center font-bold text-blue-600 text-sm">
                  {selectedMembro.nome.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-xs font-bold text-gray-900">Carta de Oração Mensal - {selectedMembro.nome}</h3>
                  <p className="text-[10px] text-gray-400 font-mono mt-0.5">Fila de envio de material formativo e intenções de orações dos doadores.</p>
                </div>
              </div>
            </div>

            {/* Editor de Carta */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="bg-yellow-50/50 border border-yellow-100/50 rounded-xl p-3 text-[10px] text-yellow-800 space-y-1 leading-relaxed">
                <p className="font-bold flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> Sincronização Inteligente de Intercessões</p>
                <p>O corpo abaixo foi gerado automaticamente a partir do template <strong>"mensal_membro"</strong>. O CRM buscou e consolidou as últimas intenções de oração trazidas pelos doadores nos atendimentos telefônicos para repassar ao membro rezar este mês!</p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-gray-600 block mb-1">Visualizar e Editar Texto de Partilha</label>
                <textarea
                  rows={11}
                  value={compiledLetter}
                  onChange={(e) => setCompiledLetter(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500 font-sans leading-relaxed"
                />
              </div>

              {/* Botões */}
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedMembro(null)}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs py-2 px-4 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSendLetter}
                  disabled={isSending}
                  className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold text-xs py-2 px-5 rounded-xl flex items-center justify-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4" /> 
                  {isSending ? 'Registrando...' : 'Registrar Envio Mensal'}
                </button>
              </div>
            </div>

          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 space-y-4 text-center">
            <div className="w-16 h-16 rounded-full bg-yellow-50 flex items-center justify-center text-yellow-500">
              <FileText className="w-8 h-8" />
            </div>
            <div className="max-w-sm space-y-1.5">
              <h3 className="text-sm font-bold text-gray-800">Partilha Mensal com Membros</h3>
              <p className="text-xs text-gray-500">Selecione um membro da obra listado na fila de envios à esquerda para preencher e emitir o conteúdo de oração e formação mensal. O sistema consolida automaticamente os pedidos de intercessão registrados para os doadores rezarem!</p>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
