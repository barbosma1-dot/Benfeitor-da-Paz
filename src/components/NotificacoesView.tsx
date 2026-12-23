import React, { useState } from 'react';
import { 
  Calendar, Check, AlertCircle, MessageSquare, 
  Smartphone, Share2, Clipboard, ChevronRight, RefreshCw, Clock 
} from 'lucide-react';
import { NotificacaoPendente, Benfeitor, MensagemPadrao } from '../types.js';

interface NotificacoesViewProps {
  notificacoes: NotificacaoPendente[];
  benfeitores: Benfeitor[];
  membros: any[];
  mensagens: MensagemPadrao[];
  onUpdateStatus: (id: string, status: any) => Promise<void>;
  onRefresh: () => void;
  loading: boolean;
}

// 'YYYY-MM-DD' -> 'DD/MM' sem new Date() (evita o recuo de um dia por fuso UTC).
function formatarDiaMesISO(v: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(v || '');
  return m ? `${m[2]}/${m[1]}` : v;
}

export default function NotificacoesView({
  notificacoes,
  benfeitores,
  membros,
  mensagens,
  onUpdateStatus,
  onRefresh,
  loading
}: NotificacoesViewProps) {
  const [selectedNotif, setSelectedNotif] = useState<NotificacaoPendente | null>(null);
  const [compiledBody, setCompiledBody] = useState('');
  const [copied, setCopied] = useState(false);

  // Filtrar apenas as notificações "pendentes" ou mostrar histórico
  const [filterType, setFilterType] = useState<'pendente' | 'todas'>('pendente');

  // Um só quadro: alertas dos benfeitores + aniversários de membros (Comunidade e Obra)
  const pessoas: any[] = [...benfeitores, ...membros];
  const tipoDe = (id: string) => {
    const m = membros.find(x => x.id === id);
    return !m ? 'Benfeitor' : /obra/i.test(m.tipo_membro || '') ? 'Obra' : 'Comunidade';
  };
  const distancia = (n: any) => {
    const d = pessoas.find(x => x.id === n.benfeitor_id)?.data_nascimento;
    if (!d) return 999;
    const hoje = new Date();
    const dias = Math.abs(Date.UTC(hoje.getFullYear(), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) - Date.UTC(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86400000;
    return Math.min(dias, 365 - dias);
  };
  const mesAtual = new Date().getMonth() + 1;
  const deMembros = membros
    .filter(m => m.data_nascimento && m.situacao !== 'inativo' && (filterType === 'todas' || Number(m.data_nascimento.slice(5, 7)) === mesAtual))
    .map(m => ({ id: `m:${m.id}`, benfeitor_id: m.id, status: 'membro', data_gatilho: '' }) as any);
  const listNotificacoes = [...notificacoes.filter(n => filterType === 'todas' || n.status === 'pendente'), ...deMembros]
    .sort((a, b) => distancia(a) - distancia(b));

  const handleSelectNotif = (n: NotificacaoPendente) => {
    setSelectedNotif(n);
    setCopied(false);

    // Encontrar benfeitor
    const b = pessoas.find(x => x.id === n.benfeitor_id);
    if (!b) {
      setCompiledBody('');
      return;
    }

    // Encontrar template padrão de aniversário
    const template = mensagens.find(x => x.tipo === 'aniversario' && x.ativo);
    if (template) {
      // Substituir variáveis
      const text = template.corpo
        .replace(/{{nome}}/g, b.nome)
        .replace(/{{data}}/g, new Date().toLocaleDateString('pt-BR'))
        .replace(/{{conteudo}}/g, 'sua amizade');
      setCompiledBody(text);
    } else {
      setCompiledBody(`Parabéns, ${b.nome}! Que Deus te abençoe ricamente hoje no seu aniversário! Shalom!`);
    }
  };

  const handleCopyText = () => {
    navigator.clipboard.writeText(compiledBody);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendWhatsApp = (phone?: string) => {
    if (!phone) return;
    // Formatar telefone apenas para números
    const cleanPhone = phone.replace(/\D/g, '');
    const prefix = cleanPhone.length <= 11 && !cleanPhone.startsWith('55') ? '55' : '';
    const url = `https://wa.me/${prefix}${cleanPhone}?text=${encodeURIComponent(compiledBody)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in h-[calc(100vh-120px)] overflow-hidden font-sans">
      
      {/* Coluna da Esquerda: Notificações */}
      <div className="lg:col-span-1 bg-white border border-gray-100 rounded-2xl flex flex-col h-full overflow-hidden shadow-xs">
        
        {/* Cabeçalho */}
        <div className="p-4 border-b border-gray-100 space-y-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 tracking-tight flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-yellow-500" /> Alertas & Aniversários ({listNotificacoes.length})
            </h2>
            <button
              onClick={onRefresh}
              disabled={loading}
              className="text-gray-400 hover:text-gray-600 p-1 rounded-md hover:bg-gray-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex bg-gray-50 p-1 rounded-lg">
            <button
              onClick={() => { setFilterType('pendente'); setSelectedNotif(null); }}
              className={`flex-1 text-center py-1 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                filterType === 'pendente' ? 'bg-white shadow-xs text-gray-800' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Pendentes
            </button>
            <button
              onClick={() => { setFilterType('todas'); setSelectedNotif(null); }}
              className={`flex-1 text-center py-1 text-xs font-semibold rounded-md cursor-pointer transition-all ${
                filterType === 'todas' ? 'bg-white shadow-xs text-gray-800' : 'text-gray-400 hover:text-gray-600'
              }`}
            >
              Todas Históricas
            </button>
          </div>
        </div>

        {/* Lista de Alertas */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {listNotificacoes.length === 0 ? (
            <div className="p-8 text-center text-gray-400 text-xs py-20">
              Nenhum alerta {filterType === 'pendente' ? 'pendente' : 'cadastrado'}.
            </div>
          ) : (
            listNotificacoes.map(n => {
              const b = pessoas.find(x => x.id === n.benfeitor_id);
              const isSelected = selectedNotif?.id === n.id;
              const bData = b?.data_nascimento 
                ? formatarDiaMesISO(b.data_nascimento) 
                : '';

              return (
                <div
                  key={n.id}
                  onClick={() => handleSelectNotif(n)}
                  className={`p-3.5 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    isSelected ? 'bg-yellow-50/40 border-r-4 border-yellow-500' : 'hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-red-50 text-red-600 flex items-center justify-center font-bold text-xs flex-shrink-0">
                      🍰
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-gray-800 truncate">{b ? b.nome : 'Benfeitor Desconhecido'}</h4>
                      <h4 className="text-[9px] font-bold uppercase text-amber-600">{tipoDe(n.benfeitor_id)}</h4>
                      <p className="text-[10px] text-gray-500 flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3 text-gray-400" />
                        Aniversário {bData && `em ${bData}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                      n.status === 'pendente' ? 'bg-amber-50 text-amber-700 border border-amber-100' :
                      n.status === 'enviada' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-gray-100 text-gray-500'
                    }`}>
                      {n.status === 'membro' ? tipoDe(n.benfeitor_id) : n.status}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Painel de Processamento da Notificação */}
      <div className="lg:col-span-2 bg-white border border-gray-100 rounded-2xl flex flex-col h-full overflow-hidden shadow-xs">
        {selectedNotif ? (
          (() => {
            const b = pessoas.find(x => x.id === selectedNotif.benfeitor_id);
            if (!b) return null;

            return (
              <div className="flex-1 flex flex-col h-full overflow-hidden">
                {/* Header */}
                <div className="p-5 border-b border-gray-100 flex-shrink-0 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-yellow-50 flex items-center justify-center font-bold text-yellow-600 text-sm">
                      {b.nome.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-gray-900 font-sans">Enviar Mensagem para {b.nome}</h3>
                      <p className="text-[10px] text-gray-500 font-mono mt-0.5">{b.telefone || 'Sem telefone cadastrado'}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {selectedNotif.status === 'pendente' && (
                      <>
                        <button
                          onClick={async () => {
                            await onUpdateStatus(selectedNotif.id, 'enviada');
                            setSelectedNotif(null);
                          }}
                          className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-[10px] py-1.5 px-3 rounded-lg transition-colors flex items-center gap-1 cursor-pointer border border-emerald-200"
                        >
                          <Check className="w-3.5 h-3.5" /> Marcar Enviada
                        </button>
                        <button
                          onClick={async () => {
                            await onUpdateStatus(selectedNotif.id, 'ignorada');
                            setSelectedNotif(null);
                          }}
                          className="bg-gray-100 hover:bg-gray-200 text-gray-600 font-semibold text-[10px] py-1.5 px-3 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          Ignorar Alerta
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Editor e Preview */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-gray-600 block">Personalizar Corpo da Mensagem (WhatsApp)</label>
                    <p className="text-[10px] text-gray-400 mb-2">Preenchido automaticamente a partir do template "Aniversário". Você pode alterar o texto livremente antes de enviar.</p>
                    <textarea
                      rows={8}
                      value={compiledBody}
                      onChange={(e) => setCompiledBody(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500 font-sans leading-relaxed"
                    />
                  </div>

                  {/* Ações de Envio */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2">
                    <button
                      onClick={handleCopyText}
                      className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      {copied ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-600" /> Copiado!
                        </>
                      ) : (
                        <>
                          <Clipboard className="w-4 h-4" /> Copiar para Área de Transferência
                        </>
                      )}
                    </button>
                    
                    {b.telefone ? (
                      <button
                        onClick={() => handleSendWhatsApp(b.telefone)}
                        className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                      >
                        <Smartphone className="w-4 h-4" /> Chamar no WhatsApp
                      </button>
                    ) : (
                      <div className="flex-1 bg-red-50 text-red-700 border border-red-200 rounded-xl p-2.5 flex items-center gap-2 text-xs font-medium">
                        <AlertCircle className="w-4 h-4 flex-shrink-0" />
                        <span>Este benfeitor não possui número de telefone cadastrado para o envio direto.</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 space-y-4 text-center">
            <div className="w-16 h-16 rounded-full bg-yellow-50 flex items-center justify-center text-yellow-500">
              <Calendar className="w-8 h-8" />
            </div>
            <div className="max-w-sm space-y-1.5">
              <h3 className="text-sm font-bold text-gray-800">Gerador de Mensagens Shalom</h3>
              <p className="text-xs text-gray-500">Selecione uma notificação de aniversário à esquerda para gerar o cartão de aniversário com o template padrão, preenchendo o nome e os dados automaticamente. Permite personalização rápida e clique direto para chamar no WhatsApp!</p>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
