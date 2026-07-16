import React, { useState } from 'react';
import { 
  FileText, MessageSquare, Plus, Edit2, Trash2, 
  Check, X, Eye, Sparkles, HelpCircle, Save 
} from 'lucide-react';
import { MensagemPadrao, TipoMensagem } from '../types.js';

interface MensagensViewProps {
  mensagens: MensagemPadrao[];
  onAddMensagem: (data: any) => Promise<void>;
  onUpdateMensagem: (id: string, data: any) => Promise<void>;
  onDeleteMensagem: (id: string) => Promise<void>;
  loading: boolean;
}

export default function MensagensView({
  mensagens,
  onAddMensagem,
  onUpdateMensagem,
  onDeleteMensagem,
  loading
}: MensagensViewProps) {
  
  const [selectedMsg, setSelectedMsg] = useState<MensagemPadrao | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  // Campos do Formulário
  const [formTipo, setFormTipo] = useState<TipoMensagem>('aniversario');
  const [formTitulo, setFormTitulo] = useState('');
  const [formCorpo, setFormCorpo] = useState('');
  const [formAtivo, setFormAtivo] = useState(true);

  // Valores simulados para o Live Preview
  const previewVars = {
    nome: 'João Silva Bezerra',
    data: new Date().toLocaleDateString('pt-BR'),
    conteudo: 'saúde de minha mãe e harmonia no meu lar'
  };

  const handleOpenForm = (msg?: MensagemPadrao) => {
    if (msg) {
      setSelectedMsg(msg);
      setFormTipo(msg.tipo);
      setFormTitulo(msg.titulo);
      setFormCorpo(msg.corpo);
      setFormAtivo(msg.ativo);
    } else {
      setSelectedMsg(null);
      setFormTipo('aniversario');
      setFormTitulo('');
      setFormCorpo('');
      setFormAtivo(true);
    }
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitulo.trim() || !formCorpo.trim()) return;

    const payload = {
      tipo: formTipo,
      titulo: formTitulo,
      corpo: formCorpo,
      ativo: formAtivo
    };

    if (selectedMsg) {
      await onUpdateMensagem(selectedMsg.id, payload);
    } else {
      await onAddMensagem(payload);
    }
    setIsFormOpen(false);
  };

  // Compilador do Live Preview
  const compilePreview = (corpo: string) => {
    return corpo
      .replace(/{{nome}}/g, previewVars.nome)
      .replace(/{{data}}/g, previewVars.data)
      .replace(/{{conteudo}}/g, previewVars.conteudo);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fade-in h-[calc(100vh-120px)] overflow-hidden font-sans">
      
      {/* Coluna da Esquerda: Lista de Templates */}
      <div className="lg:col-span-1 bg-white border border-gray-100 rounded-2xl flex flex-col h-full overflow-hidden shadow-xs">
        
        {/* Cabeçalho */}
        <div className="p-4 border-b border-gray-100 flex items-center justify-between flex-shrink-0">
          <h2 className="text-sm font-semibold text-gray-900 tracking-tight flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-yellow-500" /> Templates Padrão ({mensagens.length})
          </h2>
          <button
            onClick={() => handleOpenForm()}
            className="bg-yellow-500 hover:bg-yellow-600 text-white font-semibold text-xs py-1.5 px-3 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> Criar
          </button>
        </div>

        {/* Lista de Templates */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {mensagens.length === 0 ? (
            <p className="p-8 text-center text-gray-400 text-xs">Nenhum template cadastrado.</p>
          ) : (
            mensagens.map(m => {
              const badgeColor = m.tipo === 'aniversario' ? 'bg-red-50 text-red-700' :
                                 m.tipo === 'oracao' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700';
              
              return (
                <div
                  key={m.id}
                  onClick={() => handleOpenForm(m)}
                  className={`p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-3 hover:bg-gray-50 ${
                    selectedMsg?.id === m.id && isFormOpen ? 'bg-yellow-50/30 border-r-4 border-yellow-500' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${badgeColor}`}>
                      {m.tipo}
                    </span>
                    <h4 className="text-xs font-bold text-gray-800 truncate">{m.titulo}</h4>
                    <p className="text-[10px] text-gray-400 line-clamp-1">{m.corpo}</p>
                  </div>
                  
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className={`w-1.5 h-1.5 rounded-full ${m.ativo ? 'bg-emerald-500' : 'bg-gray-300'}`} title={m.ativo ? 'Ativo' : 'Inativo'}></span>
                    {m.id !== 'm1' && m.id !== 'm2' && m.id !== 'm3' && (
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (confirm('Excluir este template?')) {
                            await onDeleteMensagem(m.id);
                            setIsFormOpen(false);
                          }
                        }}
                        className="text-gray-400 hover:text-rose-500 transition-colors p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Painel do Formulário & Preview */}
      <div className="lg:col-span-2 bg-white border border-gray-100 rounded-2xl flex flex-col h-full overflow-hidden shadow-xs relative">
        {isFormOpen ? (
          <div className="flex-1 flex flex-col md:flex-row h-full overflow-hidden divide-y md:divide-y-0 md:divide-x divide-gray-100">
            
            {/* Esquerda: Formulário de Edição */}
            <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-left">
              <div className="flex items-center justify-between border-b border-gray-50 pb-3">
                <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                  {selectedMsg ? 'Editar Template' : 'Criar Template'}
                </h3>
                <button type="button" onClick={() => setIsFormOpen(false)} className="text-gray-400 hover:text-gray-600">
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Tipo */}
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Tipo de Template *</label>
                <select
                  value={formTipo}
                  onChange={(e: any) => setFormTipo(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden"
                >
                  <option value="aniversario">Aniversário (Benfeitores)</option>
                  <option value="oracao">Compromisso de Oração (Benfeitores)</option>
                  <option value="mensal_membro">Mensal para Membros da Obra</option>
                </select>
              </div>

              {/* Título */}
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Nome/Título do Template *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Agradecimento de Aniversário"
                  value={formTitulo}
                  onChange={(e) => setFormTitulo(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500"
                />
              </div>

              {/* Corpo */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-gray-600">Corpo do Texto (Suporta Variáveis) *</label>
                  <span className="text-[10px] text-yellow-600 font-mono font-bold bg-yellow-50 px-1.5 py-0.5 rounded">Variáveis suportadas</span>
                </div>
                <textarea
                  rows={8}
                  required
                  placeholder="Olá {{nome}}! Agradecemos sua doação de {{data}}..."
                  value={formCorpo}
                  onChange={(e) => setFormCorpo(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500 font-mono"
                />
                {/* Legenda de variáveis */}
                <div className="bg-blue-50/50 border border-blue-100 rounded-xl p-2.5 space-y-1">
                  <p className="text-[10px] font-bold text-blue-800 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Tags Úteis:
                  </p>
                  <div className="grid grid-cols-3 gap-1 text-[9px] text-blue-700 font-mono">
                    <span><strong>{"{{nome}}"}</strong>: Nome do doador</span>
                    <span><strong>{"{{data}}"}</strong>: Data corrente</span>
                    <span><strong>{"{{conteudo}}"}</strong>: Pedido de Oração</span>
                  </div>
                </div>
              </div>

              {/* Ativo */}
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="formAtivo"
                  checked={formAtivo}
                  onChange={(e) => setFormAtivo(e.target.checked)}
                  className="rounded border-gray-300 text-yellow-500 focus:ring-yellow-500"
                />
                <label htmlFor="formAtivo" className="text-xs font-semibold text-gray-700 select-none">Mensagem ativa para uso imediato</label>
              </div>

              {/* Botões */}
              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-xs py-2 px-4 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-yellow-500 hover:bg-yellow-600 text-white font-semibold text-xs py-2 px-4 rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                >
                  <Save className="w-4 h-4" /> Salvar Template
                </button>
              </div>
            </form>

            {/* Direita: Live Preview Dinâmico */}
            <div className="flex-1 bg-gray-50/50 p-5 overflow-y-auto flex flex-col justify-between">
              <div className="space-y-4">
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1.5 border-b border-gray-100 pb-2">
                  <Eye className="w-4 h-4" /> Visualização em Tempo Real (Live Preview)
                </h4>

                <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-2xs space-y-3 max-w-sm mx-auto text-left">
                  {/* WhatsApp Header Mock */}
                  <div className="flex items-center gap-2 pb-2 border-b border-gray-100">
                    <div className="w-8 h-8 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-xs">
                      S
                    </div>
                    <div>
                      <p className="text-[11px] font-bold text-gray-800">Comunidade Shalom CRM</p>
                      <p className="text-[8px] text-gray-400">Online</p>
                    </div>
                  </div>

                  {/* Message Bubble Mock */}
                  <div className="bg-[#DCF8C6] border border-[#C5EB9E] text-gray-800 text-[11px] rounded-xl p-3 leading-relaxed relative font-sans">
                    {formCorpo.trim() ? (
                      <p className="whitespace-pre-wrap">{compilePreview(formCorpo)}</p>
                    ) : (
                      <p className="text-gray-400 italic">Escreva o corpo da mensagem para visualizar o preview dinâmico com variáveis substituídas...</p>
                    )}
                    <span className="text-[8px] text-gray-400 block text-right mt-1.5">09:50</span>
                  </div>
                </div>
              </div>

              <div className="bg-yellow-50 border border-yellow-100 rounded-xl p-3 text-[10px] text-yellow-800 max-w-md mx-auto text-left space-y-1">
                <p className="font-bold flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> Como funciona?</p>
                <p className="leading-relaxed">A IA do CRM substitui as chaves como <code>{"{{nome}}"}</code> pelo nome real do benfeitor antes de compor a caixa de texto final, evitando erros manuais ou esquecimento de personalização.</p>
              </div>
            </div>

          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 space-y-4 text-center">
            <div className="w-16 h-16 rounded-full bg-yellow-50 flex items-center justify-center text-yellow-500">
              <FileText className="w-8 h-8" />
            </div>
            <div className="max-w-sm space-y-1.5">
              <h3 className="text-sm font-bold text-gray-800">Editor de Mensagens Padrão</h3>
              <p className="text-xs text-gray-500">Selecione um template padrão na lista à esquerda ou clique em "Criar" para criar novos modelos. O editor possui ferramentas de preview interativas que mostram o preenchimento de variáveis em tempo real.</p>
            </div>
          </div>
        )}
      </div>

    </div>
  );
}
