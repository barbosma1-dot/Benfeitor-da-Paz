import React, { useState, useEffect, useRef } from 'react';
import { 
  Users, Search, Filter, Plus, Calendar, MapPin, 
  Phone, Mail, Check, Trash2, Edit2, MessageSquare, 
  Clock, DollarSign, Award, Heart, HelpCircle, FileText, 
  Activity, X, Sparkles, Mic, Square, Volume2, Save, Send,
  FileSpreadsheet
} from 'lucide-react';
import { Benfeitor, TipoBenfeitoria, Benfeitoria, Interacao, Oracao, CanalInteracao, StatusBenfeitor } from '../types.js';
import { exportToExcel } from '../utils/excel.js';

interface BenfeitoresViewProps {
  benfeitores: Benfeitor[];
  tipos: TipoBenfeitoria[];
  benfeitorias: Benfeitoria[];
  interacoes: Interacao[];
  oracoes: Oracao[];
  selectedBenfeitorId: string | null;
  onSelectBenfeitor: (id: string | null) => void;
  onRefresh: () => void;
  onAddBenfeitor: (data: any) => Promise<void>;
  onUpdateBenfeitor: (id: string, data: any) => Promise<void>;
  onDeleteBenfeitor: (id: string) => Promise<void>;
  onAddBenfeitoria: (data: any) => Promise<void>;
  onUpdateBenfeitoria: (id: string, data: any) => Promise<void>;
  onDeleteBenfeitoria: (id: string) => Promise<void>;
  onAddInteracao: (data: any) => Promise<void>;
  onAddOracao: (data: any) => Promise<void>;
}

// Formata 'YYYY-MM-DD' (ou ISO com hora) sem passar por new Date(), que interpreta
// data sem hora como UTC e mostra um dia a menos no fuso do Brasil.
function formatarDataISO(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : v;
}

export default function BenfeitoresView({
  benfeitores,
  tipos,
  benfeitorias,
  interacoes,
  oracoes,
  selectedBenfeitorId,
  onSelectBenfeitor,
  onRefresh,
  onAddBenfeitor,
  onUpdateBenfeitor,
  onDeleteBenfeitor,
  onAddBenfeitoria,
  onUpdateBenfeitoria,
  onDeleteBenfeitoria,
  onAddInteracao,
  onAddOracao
}: BenfeitoresViewProps) {
  
  // Estados para Busca e Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'ativo' | 'inativo'>('todos');
  const [origemFilter, setOrigemFilter] = useState('todos');

  // Modal de Cadastro
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBenfeitor, setEditingBenfeitor] = useState<Benfeitor | null>(null);
  const [formNome, setFormNome] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formTelefone, setFormTelefone] = useState('');
  const [formEndereco, setFormEndereco] = useState('');
  const [formDataNascimento, setFormDataNascimento] = useState('');
  const [formDataEntrada, setFormDataEntrada] = useState('');
  const [formDataSaida, setFormDataSaida] = useState('');
  const [formStatus, setFormStatus] = useState<StatusBenfeitor>('ativo');
  const [formOrigem, setFormOrigem] = useState('');
  const [formFotoBase64, setFormFotoBase64] = useState<string>('');

  // Estados de Registro de Sub-Tabelas (Doação, Interação, Oração)
  const [isAddDoacaoOpen, setIsAddDoacaoOpen] = useState(false);
  const [doacaoTipo, setDoacaoTipo] = useState('');
  const [doacaoValor, setDoacaoValor] = useState('');
  const [doacaoDesc, setDoacaoDesc] = useState('');
  const [doacaoData, setDoacaoData] = useState(new Date().toISOString().split('T')[0]);
  const [doacaoConfirmado10, setDoacaoConfirmado10] = useState(false);

  const [isAddInteracaoOpen, setIsAddInteracaoOpen] = useState(false);
  const [interacaoCanal, setInteracaoCanal] = useState<CanalInteracao>('whatsapp');
  const [interacaoResumo, setInteracaoResumo] = useState('');
  const [interacaoTranscricao, setInteracaoTranscricao] = useState('');
  const [audioBase64, setAudioBase64] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);

  const [isAddOracaoOpen, setIsAddOracaoOpen] = useState(false);
  const [oracaoConteudo, setOracaoConteudo] = useState('');

  // Refs de Gravador
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<any>(null);

  // Auto-focar ou abrir benfeitor específico
  const activeBenfeitor = benfeitores.find(b => b.id === selectedBenfeitorId) || null;

  // Filtrar Origens Únicas para o Dropdown de Filtro
  const origensDisponiveis = Array.from(new Set(benfeitores.map(b => b.origem).filter(Boolean)));

  // Doações, Interações e Orações do Benfeitor Ativo
  const activeDoacoes = activeBenfeitor 
    ? benfeitorias.filter(d => d.benfeitor_id === activeBenfeitor.id).sort((a,b) => b.data.localeCompare(a.data))
    : [];
  const activeInteracoes = activeBenfeitor
    ? interacoes.filter(i => i.benfeitor_id === activeBenfeitor.id).sort((a,b) => b.data.localeCompare(a.data))
    : [];
  const activeOracoes = activeBenfeitor
    ? oracoes.filter(o => o.benfeitor_id === activeBenfeitor.id).sort((a,b) => b.data.localeCompare(a.data))
    : [];

  const ltvAtivo = activeDoacoes.reduce((sum, d) => sum + (d.valor || 0), 0);

  // Filtragem dos Benfeitores na Lista
  const filteredBenfeitores = benfeitores.filter(b => {
    const matchesSearch = b.nome.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          (b.email && b.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
                          (b.telefone && b.telefone.includes(searchTerm));
    const matchesStatus = statusFilter === 'todos' || b.status === statusFilter;
    const matchesOrigem = origemFilter === 'todos' || b.origem === origemFilter;
    return matchesSearch && matchesStatus && matchesOrigem;
  });

  // Gravação de Áudio
  useEffect(() => {
    if (isRecording) {
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds(s => s + 1);
      }, 1000);
    } else {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      setRecordingSeconds(0);
    }
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    };
  }, [isRecording]);

  const startAudioRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        // Converter blob para base64
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64 = reader.result as string;
          setAudioBase64(base64);
        };
        // fechar as tracks do stream para desligar o microfone
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error('Falha ao acessar microfone:', err);
      alert('Por favor, conceda permissão de microfone para gravar.');
    }
  };

  const stopAudioRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  // Transcrever ligação usando a API com IA
  const handleTranscribeWithIA = async () => {
    if (!audioBase64) return;
    setTranscribing(true);
    try {
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audio_base64: audioBase64,
          benfeitor_nome: activeBenfeitor?.nome,
          description: interacaoResumo
        })
      });
      const data = await response.json();
      if (data.text) {
        setInteracaoTranscricao(data.text);
      } else if (data.error) {
        alert('Erro na transcrição: ' + data.error);
      }
    } catch (e) {
      console.error(e);
      alert('Erro ao conectar com servidor de transcrição.');
    } finally {
      setTranscribing(false);
    }
  };

  // Abrir modal de edição/cadastro
  const openModal = (ben?: Benfeitor) => {
    if (ben) {
      setEditingBenfeitor(ben);
      setFormNome(ben.nome);
      setFormEmail(ben.email || '');
      setFormTelefone(ben.telefone || '');
      setFormEndereco(ben.endereco || '');
      setFormDataNascimento(ben.data_nascimento || '');
      setFormDataEntrada(ben.data_entrada || '');
      setFormDataSaida(ben.data_saida || '');
      setFormStatus(ben.status);
      setFormOrigem(ben.origem || '');
      setFormFotoBase64('');
    } else {
      setEditingBenfeitor(null);
      setFormNome('');
      setFormEmail('');
      setFormTelefone('');
      setFormEndereco('');
      setFormDataNascimento('');
      setFormDataEntrada('');
      setFormDataSaida('');
      setFormStatus('ativo');
      setFormOrigem('');
      setFormFotoBase64('');
    }
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNome.trim()) return;

    const payload = {
      nome: formNome,
      email: formEmail || undefined,
      telefone: formTelefone || undefined,
      endereco: formEndereco || undefined,
      data_nascimento: formDataNascimento || undefined,
      data_entrada: formDataEntrada || undefined,
      data_saida: formDataSaida || undefined,
      status: formStatus,
      origem: formOrigem || undefined,
      foto_base64: formFotoBase64 || undefined
    };

    if (editingBenfeitor) {
      await onUpdateBenfeitor(editingBenfeitor.id, payload);
    } else {
      await onAddBenfeitor(payload);
    }
    setIsModalOpen(false);
  };

  // Conversão de arquivo local para foto de perfil
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onloadend = () => {
        setFormFotoBase64(reader.result as string);
      };
    }
  };

  // Submissões rápidas das sub-tabelas
  const submitDoacao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBenfeitor || !doacaoTipo) return;
    await onAddBenfeitoria({
      benfeitor_id: activeBenfeitor.id,
      tipo_id: doacaoTipo,
      valor: doacaoValor ? Number(doacaoValor) : undefined,
      descricao: doacaoDesc || undefined,
      data: doacaoData,
      confirmado_10: doacaoConfirmado10
    });
    setDoacaoTipo('');
    setDoacaoValor('');
    setDoacaoDesc('');
    setDoacaoConfirmado10(false);
    setIsAddDoacaoOpen(false);
  };

  const submitInteracao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBenfeitor || !interacaoResumo.trim()) return;
    await onAddInteracao({
      benfeitor_id: activeBenfeitor.id,
      canal: interacaoCanal,
      resumo: interacaoResumo,
      transcricao_completa: interacaoTranscricao || undefined,
      audio_base64: audioBase64 || undefined
    });
    setInteracaoResumo('');
    setInteracaoTranscricao('');
    setAudioBase64('');
    setIsAddInteracaoOpen(false);
  };

  const submitOracao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBenfeitor || !oracaoConteudo.trim()) return;
    await onAddOracao({
      benfeitor_id: activeBenfeitor.id,
      conteudo: oracaoConteudo
    });
    setOracaoConteudo('');
    setIsAddOracaoOpen(false);
  };

  const handleExportExcel = () => {
    const dataToExport = filteredBenfeitores.map(b => ({
      'ID': b.id,
      'Nome': b.nome,
      'E-mail': b.email || '',
      'Telefone': b.telefone || '',
      'Endereço': b.endereco || '',
      'Data de Nascimento': b.data_nascimento || '',
      'Status': b.status,
      'Data de Entrada': b.data_entrada || '',
      'Data de Saída': b.data_saida || '',
      'Origem / Campanha': b.origem || '',
      'Data de Cadastro': b.data_cadastro ? new Date(b.data_cadastro).toLocaleDateString('pt-BR') : ''
    }));
    exportToExcel(dataToExport, `Benfeitores_Shalom_${new Date().toISOString().split('T')[0]}`, 'Benfeitores');
  };

  return (
    <div className="flex flex-col lg:grid lg:grid-cols-3 gap-6 animate-fade-in h-[calc(100dvh-120px)] overflow-hidden">
      
      {/* Coluna da Esquerda: Lista e Filtros */}
      <div className={`lg:col-span-1 bg-white border border-gray-100 rounded-2xl flex-col h-full min-h-0 overflow-hidden shadow-xs ${activeBenfeitor ? 'hidden lg:flex' : 'flex'}`}>
        
        {/* Cabeçalho, Busca e Botão Novo */}
        <div className="p-4 border-b border-gray-100 space-y-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-900 tracking-tight flex items-center gap-1.5 font-sans">
              <Users className="w-4 h-4 text-yellow-500" /> Benfeitores ({filteredBenfeitores.length})
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleExportExcel}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs py-1.5 px-3 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
                title="Exportar para Excel"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Exportar
              </button>
              <button
                onClick={() => openModal()}
                className="bg-yellow-500 hover:bg-yellow-600 text-neutral-950 font-bold text-xs py-1.5 px-3 rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-sm"
              >
                <Plus className="w-3.5 h-3.5 font-bold" /> Novo
              </button>
            </div>
          </div>

          {/* Campo Busca */}
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Buscar por nome, email ou fone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 pl-9 pr-4 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500 transition-all font-sans"
            />
          </div>

          {/* Filtros Dropdowns */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] uppercase tracking-wider text-gray-400 font-bold font-sans block mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e: any) => setStatusFilter(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-lg p-1.5 text-[11px] text-gray-600 focus:outline-hidden font-sans"
              >
                <option value="todos">Todos Status</option>
                <option value="ativo">Ativos</option>
                <option value="inativo">Inativos</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] uppercase tracking-wider text-gray-400 font-bold font-sans block mb-1">Campanha/Origem</label>
              <select
                value={origemFilter}
                onChange={(e) => setOrigemFilter(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-lg p-1.5 text-[11px] text-gray-600 focus:outline-hidden font-sans"
              >
                <option value="todos">Todas Origens</option>
                {origensDisponiveis.map(org => (
                  <option key={org} value={org}>{org}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Lista de Doadores */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
          {filteredBenfeitores.length === 0 ? (
            <div className="p-8 text-center text-gray-400 text-xs font-sans">
              Nenhum benfeitor encontrado com os filtros atuais.
            </div>
          ) : (
            filteredBenfeitores.map(b => {
              const isSelected = b.id === selectedBenfeitorId;
              const dNascimento = b.data_nascimento 
                ? formatarDataISO(b.data_nascimento) 
                : 'Não cadastrado';

              return (
                <div
                  key={b.id}
                  onClick={() => onSelectBenfeitor(b.id)}
                  className={`p-4 min-h-[72px] text-left transition-all cursor-pointer flex items-center justify-between gap-3 active:bg-yellow-50 ${
                    isSelected ? 'bg-yellow-50/40 border-r-4 border-yellow-500' : 'hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {b.foto_url ? (
                      <img 
                        src={b.foto_url} 
                        alt={b.nome} 
                        className="w-10 h-10 rounded-full object-cover border border-gray-200 flex-shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-yellow-50 border border-yellow-200 flex items-center justify-center font-bold text-yellow-600 flex-shrink-0">
                        {b.nome.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-gray-800 truncate font-sans">{b.nome}</h4>
                      <p className="text-[10px] text-gray-400 truncate font-mono">{b.telefone || b.email || 'Sem contato'}</p>
                      <p className="text-[9px] text-gray-400 mt-0.5 truncate font-sans">Nasc: {dNascimento}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                      b.status === 'ativo' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'
                    }`}>
                      {b.status}
                    </span>
                    <span className="text-[9px] text-gray-400 bg-gray-50 border border-gray-100 px-1.5 py-0.5 rounded font-sans truncate max-w-[80px]">
                      {b.origem || 'Outros'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Coluna da Direita (2/3): Painel de Detalhes ou Scratchpad */}
      <div className={`lg:col-span-2 bg-white border border-gray-100 rounded-2xl flex-col h-full min-h-0 overflow-hidden shadow-xs relative ${activeBenfeitor ? 'flex' : 'hidden lg:flex'}`}>
        {activeBenfeitor ? (
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            
            {/* Header do Painel */}
            <div className="p-5 border-b border-gray-100 flex-shrink-0 bg-gray-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {activeBenfeitor.foto_url ? (
                  <img 
                    src={activeBenfeitor.foto_url} 
                    alt={activeBenfeitor.nome} 
                    className="w-14 h-14 rounded-full object-cover border border-gray-200 shadow-xs"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-yellow-100 border border-yellow-300 flex items-center justify-center font-bold text-yellow-700 text-lg">
                    {activeBenfeitor.nome.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold text-gray-900 tracking-tight font-sans">{activeBenfeitor.nome}</h3>
                  <div className="flex flex-wrap gap-2 mt-1.5 items-center">
                    <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      activeBenfeitor.status === 'ativo' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'
                    }`}>
                      {activeBenfeitor.status}
                    </span>
                    <span className="text-[10px] text-gray-500 flex items-center gap-1 font-sans">
                      <MapPin className="w-3 h-3 text-gray-400" />
                      {activeBenfeitor.endereco || 'Endereço não cadastrado'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Ações Rápidas */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => openModal(activeBenfeitor)}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold p-2 rounded-lg transition-colors cursor-pointer"
                  title="Editar Benfeitor"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={async () => {
                    if (confirm('Tem certeza que deseja excluir este benfeitor de forma permanente? Todas as doações, orações e interações vinculadas serão apagadas.')) {
                      await onDeleteBenfeitor(activeBenfeitor.id);
                    }
                  }}
                  className="bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold p-2 rounded-lg transition-colors cursor-pointer"
                  title="Excluir Benfeitor"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onSelectBenfeitor(null)}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-600 font-bold p-2 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Corpo de Informações (Scatollable) */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              
              {/* Info Detalhes Pessoais */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-gray-50 p-4 rounded-xl">
                <div className="space-y-0.5">
                  <span className="text-[10px] uppercase tracking-wider text-gray-400 font-bold font-sans">Telefone</span>
                  <p className="text-xs font-semibold text-gray-800 font-mono flex items-center gap-1">
                    <Phone className="w-3 h-3 text-gray-400" />
                    {activeBenfeitor.telefone || 'Não informado'}
                  </p>
                </div>
                <div className="space-y-0.5">
                  <span className="text-[10px] uppercase tracking-wider text-gray-400 font-bold font-sans">E-mail</span>
                  <p className="text-xs font-semibold text-gray-800 truncate font-mono flex items-center gap-1">
                    <Mail className="w-3 h-3 text-gray-400" />
                    {activeBenfeitor.email || 'Não informado'}
                  </p>
                </div>
                <div className="space-y-0.5">
                  <span className="text-[10px] uppercase tracking-wider text-gray-400 font-bold font-sans">Origem / Campanha</span>
                  <p className="text-xs font-semibold text-yellow-700 bg-yellow-50 inline-block px-1.5 py-0.5 rounded font-sans">
                    {activeBenfeitor.origem || 'Cadastro avulso'}
                  </p>
                </div>
              </div>

              {/* Grade de Sub-Módulos (Esquerda: Doações, Direita: Interações e Orações) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* 1. HISTÓRICO DE BENFEITORIAS (DOAÇÕES) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                    <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                      <DollarSign className="w-3.5 h-3.5 text-yellow-500" /> Histórico de Benfeitorias
                    </h4>
                    <button
                      onClick={() => setIsAddDoacaoOpen(!isAddDoacaoOpen)}
                      className="text-[10px] bg-yellow-50 text-yellow-700 hover:bg-yellow-100 font-bold px-2 py-1 rounded-md flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Registrar
                    </button>
                  </div>

                  {/* Formulario de Registro Rápido */}
                  {isAddDoacaoOpen && (
                    <form onSubmit={submitDoacao} className="bg-yellow-50/30 border border-yellow-200/50 rounded-xl p-3 space-y-2.5 animate-slide-down">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[9px] font-bold text-gray-500">Tipo *</label>
                          <select
                            required
                            value={doacaoTipo}
                            onChange={(e) => setDoacaoTipo(e.target.value)}
                            className="w-full bg-white border border-gray-200 rounded p-1 text-xs focus:outline-hidden"
                          >
                            <option value="">Selecione...</option>
                            {tipos.map(t => (
                              <option key={t.id} value={t.id}>{t.nome}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[9px] font-bold text-gray-500">Valor (BRL) - se dinheiro</label>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="0,00"
                            value={doacaoValor}
                            onChange={(e) => setDoacaoValor(e.target.value)}
                            className="w-full bg-white border border-gray-200 rounded p-1 text-xs focus:outline-hidden"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[9px] font-bold text-gray-500">Data *</label>
                          <input
                            type="date"
                            required
                            value={doacaoData}
                            onChange={(e) => setDoacaoData(e.target.value)}
                            className="w-full bg-white border border-gray-200 rounded p-1 text-xs focus:outline-hidden"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] font-bold text-gray-500">Descrição</label>
                          <input
                            type="text"
                            placeholder="Ex: Mensalidade Julho"
                            value={doacaoDesc}
                            onChange={(e) => setDoacaoDesc(e.target.value)}
                            className="w-full bg-white border border-gray-200 rounded p-1 text-xs focus:outline-hidden"
                          />
                        </div>
                      </div>
                      <label className="flex items-center gap-1.5 text-[10px] font-bold text-gray-600 pt-0.5">
                        <input
                          type="checkbox"
                          checked={doacaoConfirmado10}
                          onChange={(e) => setDoacaoConfirmado10(e.target.checked)}
                          className="rounded border-gray-300 text-yellow-500 focus:ring-yellow-500"
                        />
                        Confirmado (SIM 10%)
                      </label>
                      <div className="flex justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsAddDoacaoOpen(false)}
                          className="bg-gray-100 hover:bg-gray-200 text-gray-600 font-semibold text-[10px] py-1 px-2.5 rounded cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="bg-yellow-500 hover:bg-yellow-600 text-white font-semibold text-[10px] py-1 px-2.5 rounded shadow-xs cursor-pointer"
                        >
                          Gravar
                        </button>
                      </div>
                    </form>
                  )}

                  {/* LTV */}
                  <div className="bg-emerald-50 text-emerald-800 p-2.5 rounded-xl flex items-center justify-between text-xs font-semibold">
                    <span>Soma Histórica em Dinheiro (LTV):</span>
                    <span className="font-mono text-emerald-900 font-bold">
                      {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(ltvAtivo)}
                    </span>
                  </div>

                  {/* Lista de Doações */}
                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {activeDoacoes.length === 0 ? (
                      <p className="text-[11px] text-gray-400 py-4 text-center">Nenhuma doação lançada.</p>
                    ) : (
                      activeDoacoes.map(d => {
                        const tipoNome = tipos.find(x => x.id === d.tipo_id)?.nome || 'Outros';
                        return (
                          <div key={d.id} className="flex items-center justify-between p-2 rounded-lg border border-gray-100 bg-white hover:bg-gray-50/50 transition-colors">
                            <div className="text-left space-y-0.5">
                              <p className="text-xs font-bold text-gray-800">
                                {tipoNome} {d.valor ? `- ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(d.valor)}` : ''}
                              </p>
                              <p className="text-[10px] text-gray-400 font-sans">
                                {d.descricao || 'Sem descrição'} | {new Date(d.data).toLocaleDateString('pt-BR')}
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={async () => {
                                  await onUpdateBenfeitoria(d.id, { confirmado_10: !d.confirmado_10 });
                                }}
                                title={d.confirmado_10 ? 'Confirmado — clique para desmarcar' : 'Marcar como confirmado (SIM 10%)'}
                                className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-1 cursor-pointer transition-colors ${
                                  d.confirmado_10
                                    ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                    : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                                }`}
                              >
                                <Check className="w-3 h-3" /> {d.confirmado_10 ? 'Confirmado' : 'Confirmar'}
                              </button>
                              <button
                                onClick={async () => {
                                  if (confirm('Excluir este lançamento de benfeitoria?')) {
                                    await onDeleteBenfeitoria(d.id);
                                  }
                                }}
                                className="text-gray-400 hover:text-rose-500 transition-colors p-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Direita: INTERACOES & ORAÇÕES */}
                <div className="space-y-6">
                  
                  {/* 2. REGISTRO DE INTERACOES */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                      <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-yellow-500" /> Histórico de Contatos
                      </h4>
                      <button
                        onClick={() => setIsAddInteracaoOpen(!isAddInteracaoOpen)}
                        className="text-[10px] bg-yellow-50 text-yellow-700 hover:bg-yellow-100 font-bold px-2 py-1 rounded-md flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Lançar Contato
                      </button>
                    </div>

                    {/* Formulário Interações */}
                    {isAddInteracaoOpen && (
                      <form onSubmit={submitInteracao} className="bg-yellow-50/30 border border-yellow-200/50 rounded-xl p-3.5 space-y-3.5 animate-slide-down">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[9px] font-bold text-gray-500 block">Canal *</label>
                            <select
                              value={interacaoCanal}
                              onChange={(e: any) => setInteracaoCanal(e.target.value)}
                              className="w-full bg-white border border-gray-200 rounded p-1 text-xs focus:outline-hidden"
                            >
                              <option value="ligacao">Ligação Telefônica</option>
                              <option value="whatsapp">Whatsapp</option>
                              <option value="presencial">Presencial / Missa</option>
                              <option value="outro">Outro canal</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[9px] font-bold text-gray-500 block">Resumo do Contato *</label>
                            <input
                              type="text"
                              required
                              placeholder="Ex: Ligação de agradecimento"
                              value={interacaoResumo}
                              onChange={(e) => setInteracaoResumo(e.target.value)}
                              className="w-full bg-white border border-gray-200 rounded p-1 text-xs focus:outline-hidden"
                            />
                          </div>
                        </div>

                        {/* GRAVADOR DE ÁUDIO INTEGRADO (WHATSAPP) */}
                        {interacaoCanal === 'whatsapp' && (
                          <div className="bg-white border border-gray-200 rounded-xl p-2.5 space-y-2">
                            <span className="text-[9px] uppercase tracking-wider text-gray-400 font-bold block">Gravação de Áudio/Mensagem de Voz WhatsApp (Opcional)</span>
                            <div className="flex items-center gap-2">
                              {!isRecording ? (
                                <button
                                  type="button"
                                  onClick={startAudioRecording}
                                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-[10px] py-1.5 px-3 rounded-lg flex items-center gap-1 cursor-pointer transition-colors border border-emerald-200"
                                >
                                  <Mic className="w-3.5 h-3.5" /> Iniciar Gravação
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={stopAudioRecording}
                                  className="bg-gray-800 text-white font-semibold text-[10px] py-1.5 px-3 rounded-lg flex items-center gap-1 cursor-pointer animate-pulse"
                                >
                                  <Square className="w-3.5 h-3.5 text-rose-500" /> Parar (
                                  {Math.floor(recordingSeconds / 60).toString().padStart(2, '0')}:
                                  {(recordingSeconds % 60).toString().padStart(2, '0')})
                                </button>
                              )}

                              {audioBase64 && !isRecording && (
                                <div className="flex-1 flex items-center justify-between pl-2">
                                  <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-1">
                                    <Volume2 className="w-3.5 h-3.5" /> Áudio pronto!
                                  </span>
                                  <button
                                    type="button"
                                    onClick={handleTranscribeWithIA}
                                    disabled={transcribing}
                                    className="bg-yellow-500 hover:bg-yellow-600 disabled:bg-yellow-300 text-white font-bold text-[10px] py-1.5 px-2.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all shadow-sm"
                                  >
                                    <Sparkles className="w-3 h-3" /> 
                                    {transcribing ? 'Transcrevendo...' : 'Transcrever c/ IA'}
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        <div>
                          <label className="text-[9px] font-bold text-gray-500 block">Transcrição Completa (se houver gravado)</label>
                          <textarea
                            placeholder="Texto transcrito da ligação..."
                            rows={3}
                            value={interacaoTranscricao}
                            onChange={(e) => setInteracaoTranscricao(e.target.value)}
                            className="w-full bg-white border border-gray-200 rounded p-1 text-xs focus:outline-hidden font-sans"
                          />
                        </div>

                        <div className="flex justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setIsAddInteracaoOpen(false)}
                            className="bg-gray-100 hover:bg-gray-200 text-gray-600 font-semibold text-[10px] py-1 px-2.5 rounded cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            className="bg-yellow-500 hover:bg-yellow-600 text-white font-semibold text-[10px] py-1 px-2.5 rounded shadow-xs cursor-pointer"
                          >
                            Gravar
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Lista de Contatos */}
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {activeInteracoes.length === 0 ? (
                        <p className="text-[11px] text-gray-400 py-3 text-center">Nenhum contato lançado.</p>
                      ) : (
                        activeInteracoes.map(i => {
                          const iconColor = i.canal === 'ligacao' ? 'text-blue-500 bg-blue-50' :
                                            i.canal === 'whatsapp' ? 'text-emerald-500 bg-emerald-50' : 'text-gray-500 bg-gray-50';
                          return (
                            <div key={i.id} className="p-3 border border-gray-100 rounded-xl text-left bg-white space-y-1.5 hover:shadow-xs transition-shadow">
                              <div className="flex items-center justify-between">
                                <span className={`text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded-md ${iconColor}`}>
                                  {i.canal}
                                </span>
                                <span className="text-[10px] text-gray-400 font-mono">
                                  {new Date(i.data).toLocaleString('pt-BR')}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-gray-800">{i.resumo}</p>
                              {i.transcricao_completa && (
                                <div className="bg-gray-50 border border-gray-100 rounded-lg p-2 mt-1.5">
                                  <p className="text-[9px] uppercase tracking-wider font-bold text-gray-400 mb-1">Transcrição da Ligação:</p>
                                  <p className="text-[10px] text-gray-600 whitespace-pre-wrap font-sans leading-relaxed">{i.transcricao_completa}</p>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* 3. PEDIDOS DE ORAÇÃO */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                      <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Heart className="w-3.5 h-3.5 text-rose-500 animate-pulse" /> Intenções de Oração
                      </h4>
                      <button
                        onClick={() => setIsAddOracaoOpen(!isAddOracaoOpen)}
                        className="text-[10px] bg-yellow-50 text-yellow-700 hover:bg-yellow-100 font-bold px-2 py-1 rounded-md flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" /> Registrar Pedido
                      </button>
                    </div>

                    {/* Formulário Orações */}
                    {isAddOracaoOpen && (
                      <form onSubmit={submitOracao} className="bg-yellow-50/30 border border-yellow-200/50 rounded-xl p-3 space-y-2.5 animate-slide-down">
                        <div>
                          <label className="text-[9px] font-bold text-gray-500 block mb-1">Conteúdo da Intenção *</label>
                          <textarea
                            required
                            placeholder="Anote o pedido de oração trazido pelo benfeitor..."
                            rows={2}
                            value={oracaoConteudo}
                            onChange={(e) => setOracaoConteudo(e.target.value)}
                            className="w-full bg-white border border-gray-200 rounded p-1.5 text-xs focus:outline-hidden font-sans"
                          />
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setIsAddOracaoOpen(false)}
                            className="bg-gray-100 hover:bg-gray-200 text-gray-600 font-semibold text-[10px] py-1 px-2.5 rounded cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            className="bg-yellow-500 hover:bg-yellow-600 text-white font-semibold text-[10px] py-1 px-2.5 rounded shadow-xs cursor-pointer"
                          >
                            Gravar
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Lista de Orações */}
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {activeOracoes.length === 0 ? (
                        <p className="text-[11px] text-gray-400 py-3 text-center">Nenhum pedido de oração lançado.</p>
                      ) : (
                        activeOracoes.map(o => (
                          <div key={o.id} className="p-2.5 rounded-xl border border-rose-100/50 bg-rose-50/10 text-left space-y-1">
                            <p className="text-xs italic text-gray-700">"{o.conteudo}"</p>
                            <p className="text-[9px] text-gray-400 font-sans">Registrado em {new Date(o.data).toLocaleDateString('pt-BR')}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                </div>

              </div>

            </div>

          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 space-y-4 text-center">
            <div className="w-16 h-16 rounded-full bg-yellow-50 flex items-center justify-center text-yellow-500">
              <Users className="w-8 h-8" />
            </div>
            <div className="max-w-sm space-y-1.5">
              <h3 className="text-sm font-bold text-gray-800 font-sans">Selecione um Benfeitor</h3>
              <p className="text-xs text-gray-500 font-sans">Navegue na lista à esquerda e clique sobre um doador para gerenciar contatos, lançar doações em dinheiro ou alimentos, registrar pedidos de oração e transcrever ligações gravadas com IA.</p>
            </div>
          </div>
        )}
      </div>

      {/* ========================================== */}
      {/* MODAL DE CADASTRO / EDIÇÃO DE BENFEITOR */}
      {/* ========================================== */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 font-sans animate-fade-in">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden animate-scale-up flex flex-col max-h-[calc(100dvh-2rem)]">
            <div className="p-4 bg-gray-50 border-b border-gray-100 flex items-center justify-between flex-shrink-0">
              <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-yellow-500" />
                {editingBenfeitor ? 'Editar Cadastro de Benfeitor' : 'Cadastrar Novo Benfeitor'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0 overscroll-contain">
              
              {/* Nome e Foto */}
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="relative">
                  {formFotoBase64 ? (
                    <img src={formFotoBase64} alt="Preview" className="w-16 h-16 rounded-full object-cover border-2 border-yellow-500" referrerPolicy="no-referrer" />
                  ) : editingBenfeitor?.foto_url ? (
                    <img src={editingBenfeitor.foto_url} alt="Preview" className="w-16 h-16 rounded-full object-cover border-2 border-yellow-500" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-yellow-50 border border-yellow-200 flex flex-col items-center justify-center text-yellow-600 font-bold text-xs">
                      Foto
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    title="Adicionar Foto"
                  />
                </div>
                <div className="flex-1 w-full">
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Nome Completo *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Maria de Fátima"
                    value={formNome}
                    onChange={(e) => setFormNome(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500 transition-all"
                  />
                </div>
              </div>

              {/* Contatos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">E-mail</label>
                  <input
                    type="email"
                    placeholder="maria.fatima@email.com"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500 transition-all"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Telefone / WhatsApp</label>
                  <input
                    type="text"
                    placeholder="(85) 99123-4567"
                    value={formTelefone}
                    onChange={(e) => setFormTelefone(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500 transition-all"
                  />
                </div>
              </div>

              {/* Endereço */}
              <div>
                <label className="text-xs font-semibold text-gray-600 block mb-1">Endereço (Bairro, Cidade)</label>
                <input
                  type="text"
                  placeholder="Ex: Rua Nunes Valente, 1200 - Aldeota, Fortaleza - CE"
                  value={formEndereco}
                  onChange={(e) => setFormEndereco(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500 transition-all"
                />
              </div>

              {/* Nascimento, Status, Origem */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Data de Nascimento</label>
                  <input
                    type="date"
                    value={formDataNascimento}
                    onChange={(e) => setFormDataNascimento(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Status</label>
                  <select
                    value={formStatus}
                    onChange={(e: any) => setFormStatus(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="inativo">Inativo</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Campanha / Origem</label>
                  <input
                    type="text"
                    placeholder="Ex: Rádio Shalom, Redes"
                    value={formOrigem}
                    onChange={(e) => setFormOrigem(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500"
                  />
                </div>
              </div>

              {/* Entrada/Saída — janela usada na seção "Benfeitor da Paz" do Resumo de Providência */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Data de Entrada</label>
                  <input
                    type="date"
                    value={formDataEntrada}
                    onChange={(e) => setFormDataEntrada(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-600 block mb-1">Data de Saída</label>
                  <input
                    type="date"
                    value={formDataSaida}
                    onChange={(e) => setFormDataSaida(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl py-2 px-3 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-yellow-500"
                  />
                </div>
              </div>

              {/* Botões do Formulário */}
              <div className="flex justify-end gap-2 pt-3 pb-1 border-t border-gray-100 flex-shrink-0 sticky bottom-0 bg-white -mb-1">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-xs py-2 px-4 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-yellow-500 hover:bg-yellow-600 text-white font-semibold text-xs py-2 px-4 rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                >
                  <Save className="w-4 h-4" /> Salvar Cadastro
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
