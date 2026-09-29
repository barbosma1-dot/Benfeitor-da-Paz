/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UploadCloud, FileSpreadsheet, CheckCircle2, AlertTriangle, Download, Loader2,
  Users, RefreshCw, Plus, Edit2, Trash2, X, Save, Search, Target, Paperclip
} from 'lucide-react';
import ComprovantesPanel from './ComprovantesPanel.js';
import ComprovantesLote from './ComprovantesLote.js';
import {
  parseProvidenciaWorkbook, exportProvidenciaWorkbook, downloadBlob,
  ImportWarning, ImportBackendReport
} from '../utils/Excel/providencia.js';
import { Grupo, LancamentoCB, MembroObra, SecaoMeta } from '../types.js';

interface ProvidenciaSyncViewProps {
  token: string;
  selectedMissaoId: string;
}

type Etapa = 'ocioso' | 'lendo' | 'enviando' | 'concluido' | 'erro';
type SubTab = 'sincronizacao' | 'grupos' | 'metas';

// ============================================================================
// Componente principal — abas: Sincronização / Grupos / Lançamentos CB
// ============================================================================

export default function ProvidenciaSyncView({ token, selectedMissaoId }: ProvidenciaSyncViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('sincronizacao');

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

  const subTabs: { id: SubTab; label: string; icon: any }[] = [
    { id: 'sincronizacao', label: 'Sincronização', icon: FileSpreadsheet },
    { id: 'grupos', label: 'Grupos', icon: Users },
    { id: 'metas', label: 'Metas', icon: Target }
  ];

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-800">Central de Sincronização</h1>
        <p className="text-sm text-gray-500 mt-1">Importe/exporte a Planilha da Providência (.xlsx) ou gerencie Grupos e Metas manualmente. Os Lançamentos agora têm menu próprio.</p>
      </div>

      <div className="flex gap-1 border-b border-gray-200">
        {subTabs.map(t => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`flex items-center gap-1.5 text-sm font-medium px-4 py-2.5 border-b-2 transition-colors ${
                active ? 'border-amber-600 text-amber-700' : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {subTab === 'sincronizacao' && <SincronizacaoTab apiFetch={apiFetch} />}
      {subTab === 'grupos' && <GruposTab apiFetch={apiFetch} />}
      {subTab === 'metas' && <MetasTab apiFetch={apiFetch} />}
    </div>
  );
}

// ============================================================================
// Aba 1 — Sincronização (importar/exportar .xlsx) — comportamento original
// ============================================================================

function SincronizacaoTab({ apiFetch }: { apiFetch: (url: string, options?: RequestInit) => Promise<Response> }) {
  const [etapa, setEtapa] = useState<Etapa>('ocioso');
  const [etapaLabel, setEtapaLabel] = useState('');
  const [avisosLeitura, setAvisosLeitura] = useState<ImportWarning[]>([]);
  const [relatorio, setRelatorio] = useState<ImportBackendReport | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [exportando, setExportando] = useState(false);
  // Ano a que este cadastro de membros pertence ('auto' = ano mais comum das datas dos lançamentos).
  const [anoCadastro, setAnoCadastro] = useState<string>('auto');

  const processarArquivo = useCallback(async (file: File) => {
    setErro(null);
    setRelatorio(null);
    setAvisosLeitura([]);

    try {
      setEtapa('lendo');
      setEtapaLabel('Lendo Grupos, Membros, Lançamentos e Benfeitores do arquivo...');
      const { payload, avisos } = await parseProvidenciaWorkbook(file);
      setAvisosLeitura(avisos);

      if (
        payload.grupos.length === 0 && payload.membros.length === 0 && payload.lancamentos.length === 0 &&
        payload.benfeitores.length === 0 && payload.benfeitorias.length === 0
      ) {
        setErro('Nenhum dado foi encontrado nas abas "Cadastro de Grupos", "Cadastro de Membros", "Lançamento CB", "Cadastro dos Benfeitores" ou "Lançamento Benfeitor". Confira se este é o arquivo certo.');
        setEtapa('erro');
        return;
      }

      // Ano do cadastro: escolhido na tela ou, no automático, o ano mais comum das datas de recebimento.
      let anoParaEnviar: number | undefined = anoCadastro === 'auto' ? undefined : Number(anoCadastro);
      if (anoParaEnviar === undefined) {
        const cont = new Map<number, number>();
        for (const l of payload.lancamentos as any[]) {
          const a = Number(String(l.data_recebimento || '').slice(0, 4));
          if (a >= 2000 && a <= 2100) cont.set(a, (cont.get(a) || 0) + 1);
        }
        let melhor = 0;
        cont.forEach((n, a) => { if (n > melhor) { melhor = n; anoParaEnviar = a; } });
      }

      setEtapa('enviando');
      setEtapaLabel(
        `Gravando ${payload.grupos.length} grupos, ${payload.membros.length} membros, ${payload.lancamentos.length} lançamentos CB, ` +
        `${payload.benfeitores.length} benfeitores e ${payload.benfeitorias.length} lançamentos de benfeitores...`
      );

      const res = await apiFetch('/api/importar-providencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, ano_cadastro: anoParaEnviar })
      });

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        throw new Error(`Falha ao gravar no servidor (HTTP ${res.status}). ${bodyText}`);
      }

      const relatorioBackend: ImportBackendReport = await res.json();
      setRelatorio(relatorioBackend);
      setEtapa('concluido');
    } catch (e: any) {
      console.error('[ProvidenciaSyncView] erro na importação:', e);
      setErro(e?.message || 'Erro inesperado ao importar o arquivo.');
      setEtapa('erro');
    }
  }, [apiFetch, anoCadastro]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processarArquivo(file);
  }, [processarArquivo]);

  const onSelecionarArquivo = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processarArquivo(file);
    e.target.value = '';
  }, [processarArquivo]);

  const exportar = useCallback(async () => {
    setExportando(true);
    setErro(null);
    try {
      const anoExport = new Date().getFullYear();
      const [resGrupos, resMembros, resLancamentos, resMetas, resBenfeitores, resBenfeitorias] = await Promise.all([
        apiFetch('/api/grupos'),
        apiFetch('/api/membros'),
        apiFetch('/api/lancamentos-cb'),
        apiFetch(`/api/metas-providencia?ano=${anoExport}`),
        apiFetch('/api/benfeitores'),
        apiFetch('/api/benfeitorias')
      ]);
      if (!resGrupos.ok || !resMembros.ok || !resLancamentos.ok) {
        throw new Error('Falha ao buscar os dados atuais do servidor para exportação.');
      }
      const grupos = await resGrupos.json();
      const membrosRaw = await resMembros.json();
      const lancamentosRaw = await resLancamentos.json();
      const metasRaw = resMetas.ok ? await resMetas.json() : [];
      const metas: Record<string, number> = {};
      for (const m of metasRaw) metas[`${m.secao}-${m.mes}`] = Number(m.valor_previsto) || 0;

      // Benfeitor da Paz: domínio separado (CRM). Se as rotas falharem, a
      // seção simplesmente some do Resumo em vez de quebrar a exportação.
      let benfeitores: { id: string; nome: string; data_entrada?: string; data_saida?: string }[] | undefined;
      let benfeitorias: { benfeitor_id: string; data?: string; valor?: number; confirmado_10?: boolean }[] | undefined;
      try {
        if (resBenfeitores.ok && resBenfeitorias.ok) {
          const benfeitoresRaw = await resBenfeitores.json();
          const benfeitoriasRaw = await resBenfeitorias.json();
          benfeitores = benfeitoresRaw.map((b: any) => ({
            id: b.id, nome: b.nome, data_entrada: b.data_entrada, data_saida: b.data_saida
          }));
          benfeitorias = benfeitoriasRaw.map((d: any) => ({
            benfeitor_id: d.benfeitor_id, data: d.data,
            valor: d.valor !== undefined && d.valor !== null ? Number(d.valor) : undefined,
            confirmado_10: !!d.confirmado_10
          }));
        }
      } catch (e) {
        console.error('[ProvidenciaSyncView] erro ao buscar benfeitores/benfeitorias (seção Benfeitor da Paz ficará de fora):', e);
        benfeitores = undefined;
        benfeitorias = undefined;
      }

      const grupoPorId = new Map<string, any>(grupos.map((g: any) => [g.id, g] as [string, any]));

      const membros = membrosRaw.map((m: any) => ({
        ref_externo_id: m.ref_externo_id, nome: m.nome, cv: m.cv,
        data_nascimento: m.data_nascimento, telefone: m.telefone, email: m.email,
        data_entrada: m.data_entrada, grupo_nome: grupoPorId.get(m.grupo_id)?.nome,
        tipo_membro: m.tipo_membro,
        is_formador_comunitario: !!m.is_formador_comunitario, is_formador_assistente: !!m.is_formador_assistente,
        is_formador_pessoal: !!m.is_formador_pessoal, is_pastor_grupo: !!m.is_pastor_grupo,
        is_nucleo_grupo: !!m.is_nucleo_grupo, is_acompanhador_vocacional: !!m.is_acompanhador_vocacional,
        is_vocacionado: !!m.is_vocacionado, data_saida: m.data_saida,
        situacao: m.situacao || 'ativo', centro_evangelizacao: m.centro_evangelizacao,
        grupo_difusao: !!m.grupo_difusao,
        formador_pastor_do_grupo: grupoPorId.get(m.grupo_id)?.formador_pastor_nome
      }));
      const membroPorId = new Map(membrosRaw.map((m: any) => [m.id, m]));

      const lancamentos = lancamentosRaw.map((l: any) => {
        const membro: any = l.membro_id ? membroPorId.get(l.membro_id) : null;
        const grupo: any = membro?.grupo_id ? grupoPorId.get(membro.grupo_id) : null;
        return {
          membro_nome: membro?.nome || l.membro_nome_bruto,
          membro_ref_externo_id: membro?.ref_externo_id,
          data_recebimento: l.data_recebimento, disponivel: l.disponivel,
          valor_10: Number(l.valor_10 || 0), valor_5: Number(l.valor_5 || 0),
          observacao: l.observacao, mensagem_enviada: !!l.mensagem_enviada,
          data_ultimo_envio: l.data_ultimo_envio,
          grupo_nome: grupo?.nome, telefone: membro?.telefone
        };
      });

      // A aba "Cadastro de Grupos" leva só os grupos do ano exportado (a tabela guarda 1 conjunto por ano).
      // O mapa grupoPorId acima continua com todos, porque o cadastro atual dos membros aponta para ele.
      const gruposDoAno = grupos.filter((g: any) => Number(g.ano) === anoExport);
      const blob = exportProvidenciaWorkbook({ grupos: gruposDoAno.length > 0 ? gruposDoAno : grupos, membros, lancamentos, ano: anoExport, metas, benfeitores, benfeitorias });
      downloadBlob(blob, `Planilha_da_Providencia_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e: any) {
      console.error('[ProvidenciaSyncView] erro na exportação:', e);
      setErro(e?.message || 'Erro inesperado ao exportar.');
    } finally {
      setExportando(false);
    }
  }, [apiFetch]);

  const reiniciar = () => {
    setEtapa('ocioso'); setEtapaLabel(''); setAvisosLeitura([]); setRelatorio(null); setErro(null);
  };

  return (
    <div className="space-y-6">
      {/* Área de importação */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4" /> Importar Planilha da Providência
        </h2>

        {(etapa === 'ocioso' || etapa === 'erro') && (
          <>
          <div className="mb-3 flex items-center gap-2 text-sm text-gray-700">
            <span>Ano deste cadastro:</span>
            <select
              value={anoCadastro}
              onChange={(e) => setAnoCadastro(e.target.value)}
              className="border border-gray-300 rounded-md px-2 py-1 bg-white"
            >
              <option value="auto">Automático (pelas datas)</option>
              <option value="2024">2024</option>
              <option value="2025">2025</option>
              <option value="2026">2026</option>
            </select>
          </div>
          <label
            onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
            onDragLeave={() => setArrastando(false)}
            onDrop={onDrop}
            className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-lg p-10 cursor-pointer transition-colors ${
              arrastando ? 'border-amber-500 bg-amber-50' : 'border-gray-300 hover:border-gray-400'
            }`}
          >
            <UploadCloud className="w-8 h-8 text-gray-400" />
            <span className="text-sm text-gray-600">Arraste o arquivo .xlsx aqui ou clique para selecionar</span>
            <input type="file" accept=".xlsx" className="hidden" onChange={onSelecionarArquivo} />
          </label>
          </>
        )}

        {(etapa === 'lendo' || etapa === 'enviando') && (
          <div className="flex flex-col items-center justify-center gap-3 p-10">
            <Loader2 className="w-8 h-8 text-amber-600 animate-spin" />
            <span className="text-sm text-gray-600">{etapaLabel}</span>
          </div>
        )}

        {etapa === 'erro' && erro && (
          <div className="mt-4 flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
            <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <span>{erro}</span>
          </div>
        )}

        {etapa === 'concluido' && relatorio && (
          <div className="space-y-3">
            <div className="flex items-start gap-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg p-3">
              <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>
                Importação concluída: {relatorio.grupos} grupos e {relatorio.membros} membros atualizados; {relatorio.lancamentos} lançamentos CB novos;{' '}
                {relatorio.benfeitores ?? 0} benfeitores atualizados; {relatorio.benfeitorias ?? 0} lançamentos de benfeitores novos
                {(relatorio.benfeitorias_confirmadas ?? 0) > 0 && ` (mais ${relatorio.benfeitorias_confirmadas} confirmados como SIM 10%)`}.
                {relatorio.grupo_nome_ano && ` Nome do grupo guardado para ${relatorio.grupo_nome_ano.atualizados} membros em ${relatorio.grupo_nome_ano.ano}${relatorio.grupo_nome_ano.sem_cadastro_no_ano > 0 ? ` (${relatorio.grupo_nome_ano.sem_cadastro_no_ano} sem cadastro nesse ano ficaram de fora)` : ''}.`}
              </span>
            </div>

            {(avisosLeitura.length > 0 || relatorio.avisos.length > 0) && (
              <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 max-h-56 overflow-y-auto">
                <div className="font-semibold mb-1 flex items-center gap-1"><AlertTriangle className="w-4 h-4" /> Avisos ({avisosLeitura.length + relatorio.avisos.length})</div>
                <ul className="list-disc list-inside space-y-0.5">
                  {avisosLeitura.map((a, i) => <li key={`l${i}`}>[{a.aba}, linha {a.linha}] {a.mensagem}</li>)}
                  {relatorio.avisos.map((a, i) => <li key={`b${i}`}>{a}</li>)}
                </ul>
              </div>
            )}

            <button onClick={reiniciar} className="text-sm text-amber-700 hover:underline">Importar outro arquivo</button>
          </div>
        )}
      </div>

      {/* Área de exportação */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
          <Download className="w-4 h-4" /> Exportar Planilha da Providência
        </h2>
        <p className="text-xs text-gray-500 mb-4">
          Gera um novo .xlsx com os dados atuais do banco, no formato de 3 abas da Providência. A aba "Resumo" exportada inclui valor previsto/% de realização (CAL, OBRA e Benfeitor da Paz, a partir das metas cadastradas em "Metas") e as seções "Benfeitor da Paz" e "Comunidade de Vida".
        </p>
        <button
          onClick={exportar}
          disabled={exportando}
          className="inline-flex items-center gap-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
        >
          {exportando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {exportando ? 'Gerando arquivo...' : 'Exportar .xlsx'}
        </button>
      </div>

      {/* Comprovantes em lote (exportar/importar ZIP) */}
      <ComprovantesLote apiFetch={apiFetch} />
    </div>
  );
}

// ============================================================================
// Aba 2 — Gestão manual de Grupos
// ============================================================================

const GRUPO_VAZIO = {
  nome: '', tipo: '', cev_irradiacao: '', formador_pastor_nome: '',
  data_inicio: '', data_encerramento: '', grupo_difusao: false,
  ano: new Date().getFullYear()
};

function GruposTab({ apiFetch }: { apiFetch: (url: string, options?: RequestInit) => Promise<Response> }) {
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');

  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<Grupo | null>(null);
  const [form, setForm] = useState<typeof GRUPO_VAZIO>(GRUPO_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  // Filtro de ano: 'todos' ou o ano escolhido. Começa vazio e assume o ano mais recente após carregar.
  const [anoFiltro, setAnoFiltro] = useState<string>('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const res = await apiFetch('/api/grupos');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setGrupos(data);
      const anosData = data.map((g: any) => Number(g.ano)).filter((a: number) => Number.isInteger(a));
      if (anosData.length > 0) {
        setAnoFiltro(atual => atual || String(Math.max(...anosData)));
      } else {
        setAnoFiltro(atual => atual || 'todos');
      }
    } catch (e: any) {
      setErro(e?.message || 'Erro ao carregar grupos.');
    } finally {
      setCarregando(false);
    }
  }, [apiFetch]);

  useEffect(() => { carregar(); }, [carregar]);

  const abrirNovo = () => {
    setEditando(null);
    const anoInicial = /^\d{4}$/.test(anoFiltro) ? Number(anoFiltro) : new Date().getFullYear();
    setForm({ ...GRUPO_VAZIO, ano: anoInicial });
    setModalAberto(true);
  };
  const abrirEdicao = (g: Grupo) => {
    setEditando(g);
    setForm({
      nome: g.nome || '', tipo: g.tipo || '', cev_irradiacao: g.cev_irradiacao || '',
      formador_pastor_nome: g.formador_pastor_nome || '', data_inicio: g.data_inicio || '',
      data_encerramento: g.data_encerramento || '', grupo_difusao: !!g.grupo_difusao,
      ano: Number((g as any).ano) || new Date().getFullYear()
    });
    setModalAberto(true);
  };

  const salvar = async () => {
    if (!form.nome.trim()) { setErro('O nome do grupo é obrigatório.'); return; }
    const anoForm = Number(form.ano);
    if (!Number.isInteger(anoForm) || anoForm < 2000 || anoForm > 2100) { setErro('Informe um ano válido (ex.: 2026).'); return; }
    setSalvando(true);
    setErro(null);
    try {
      // O ano só é definido ao criar; editar um grupo existente não muda o ano dele.
      const { ano: _ano, ...formSemAno } = form;
      const res = editando
        ? await apiFetch(`/api/grupos/${editando.id}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(formSemAno)
          })
        : await apiFetch('/api/grupos', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...formSemAno, ano: anoForm })
          });
      if (!editando && (res.status === 409 || res.status === 500)) {
        throw new Error(`Não foi possível salvar. Talvez já exista um grupo com este nome em ${anoForm}.`);
      }
      if (!res.ok) throw new Error(`Falha ao salvar (HTTP ${res.status})`);
      setModalAberto(false);
      await carregar();
    } catch (e: any) {
      setErro(e?.message || 'Erro ao salvar grupo.');
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (g: Grupo) => {
    // Quantos membros do cadastro atual apontam para este grupo (perderiam o grupo ao excluir).
    let qtdMembros: number | null = null;
    try {
      const rm = await apiFetch('/api/membros');
      if (rm.ok) {
        const lista = await rm.json();
        qtdMembros = lista.filter((m: any) => m.grupo_id === g.id).length;
      }
    } catch { /* segue sem a contagem */ }
    const anoG = (g as any).ano ? ` (${(g as any).ano})` : '';
    const aviso = qtdMembros === null
      ? 'Membros vinculados a ele ficarão sem grupo.'
      : qtdMembros > 0
        ? `${qtdMembros} membro(s) do cadastro atual ficarão SEM grupo.`
        : 'Nenhum membro do cadastro atual aponta para ele.';
    if (!confirm(`Excluir o grupo "${g.nome}"${anoG}? ${aviso}`)) return;
    setExcluindoId(g.id);
    setErro(null);
    try {
      const res = await apiFetch(`/api/grupos/${g.id}`, { method: 'DELETE' });
      if (res.status === 500) throw new Error('Não foi possível excluir: este grupo tem vínculos no histórico de membros. Nada foi apagado.');
      if (!res.ok) throw new Error(`Falha ao excluir (HTTP ${res.status})`);
      await carregar();
    } catch (e: any) {
      setErro(e?.message || 'Erro ao excluir grupo.');
    } finally {
      setExcluindoId(null);
    }
  };

  const anosDisponiveis = useMemo(() => {
    const set = new Set<number>();
    for (const g of grupos) { const a = Number((g as any).ano); if (Number.isInteger(a)) set.add(a); }
    return Array.from(set).sort((a, b) => b - a);
  }, [grupos]);

  const gruposDoAno = useMemo(() => {
    if (!/^\d{4}$/.test(anoFiltro)) return grupos;
    return grupos.filter(g => Number((g as any).ano) === Number(anoFiltro));
  }, [grupos, anoFiltro]);

  const gruposFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return gruposDoAno;
    return gruposDoAno.filter(g =>
      g.nome?.toLowerCase().includes(termo) ||
      g.tipo?.toLowerCase().includes(termo) ||
      g.formador_pastor_nome?.toLowerCase().includes(termo)
    );
  }, [gruposDoAno, busca]);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={busca} onChange={e => setBusca(e.target.value)}
            placeholder="Buscar por nome, tipo ou formador..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={anoFiltro}
            onChange={e => setAnoFiltro(e.target.value)}
            className="text-sm border border-gray-300 rounded-lg px-2 py-2 bg-white"
            title="Ano dos grupos"
          >
            {anosDisponiveis.map(a => <option key={a} value={String(a)}>{a}</option>)}
            <option value="todos">Todos os anos</option>
          </select>
          <button onClick={carregar} className="p-2 text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg" title="Atualizar">
            <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={abrirNovo} className="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium px-3 py-2 rounded-lg">
            <Plus className="w-4 h-4" /> Novo Grupo
          </button>
        </div>
      </div>

      {erro && (
        <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /> <span>{erro}</span>
        </div>
      )}

      <div className="overflow-x-auto -mx-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-gray-200">
              <th className="px-2 py-2 font-medium">Nome</th>
              <th className="px-2 py-2 font-medium">Ano</th>
              <th className="px-2 py-2 font-medium">Tipo</th>
              <th className="px-2 py-2 font-medium">Formador/Pastor</th>
              <th className="px-2 py-2 font-medium">G. Difusão</th>
              <th className="px-2 py-2 font-medium text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {carregando && grupos.length === 0 && (
              <tr><td colSpan={6} className="px-2 py-8 text-center text-gray-400"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
            )}
            {!carregando && gruposFiltrados.length === 0 && (
              <tr><td colSpan={6} className="px-2 py-8 text-center text-gray-400">Nenhum grupo encontrado.</td></tr>
            )}
            {gruposFiltrados.map(g => (
              <tr key={g.id} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="px-2 py-2 font-medium text-gray-800">{g.nome}</td>
                <td className="px-2 py-2 text-gray-600">{(g as any).ano || '—'}</td>
                <td className="px-2 py-2 text-gray-600">{g.tipo || '—'}</td>
                <td className="px-2 py-2 text-gray-600">{g.formador_pastor_nome || '—'}</td>
                <td className="px-2 py-2 text-gray-600">{g.grupo_difusao ? 'Sim' : 'Não'}</td>
                <td className="px-2 py-2">
                  <div className="flex justify-end gap-1">
                    <button onClick={() => abrirEdicao(g)} className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded"><Edit2 className="w-4 h-4" /></button>
                    <button onClick={() => excluir(g)} disabled={excluindoId === g.id} className="p-1.5 text-gray-500 hover:text-red-700 hover:bg-red-50 rounded disabled:opacity-50">
                      {excluindoId === g.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-400">{gruposFiltrados.length} de {gruposDoAno.length} grupo(s){/^\d{4}$/.test(anoFiltro) ? ` em ${anoFiltro}` : ''} · {grupos.length} no total</p>

      {modalAberto && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalAberto(false)}>
          <div className="bg-white rounded-xl w-full max-w-md p-6 space-y-4 max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-800">{editando ? 'Editar Grupo' : 'Novo Grupo'}</h3>
              <button onClick={() => setModalAberto(false)}><X className="w-4 h-4 text-gray-400" /></button>
            </div>

            <div className="space-y-3">
              <Campo label="Nome *">
                <input value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} className="input" />
              </Campo>
              <Campo label={editando ? 'Ano (não muda ao editar)' : 'Ano do grupo *'}>
                <input
                  type="number" min={2000} max={2100}
                  value={form.ano}
                  disabled={!!editando}
                  onChange={e => setForm({ ...form, ano: Number(e.target.value) })}
                  className="input disabled:bg-gray-100"
                />
              </Campo>
              <Campo label="Tipo (ex.: Célula, G.O)">
                <input value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value })} className="input" />
              </Campo>
              <Campo label="CEV / Irradiação">
                <input value={form.cev_irradiacao} onChange={e => setForm({ ...form, cev_irradiacao: e.target.value })} className="input" />
              </Campo>
              <Campo label="Formador/Pastor do grupo">
                <input value={form.formador_pastor_nome} onChange={e => setForm({ ...form, formador_pastor_nome: e.target.value })} className="input" />
              </Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Data de início">
                  <input type="date" value={form.data_inicio} onChange={e => setForm({ ...form, data_inicio: e.target.value })} className="input" />
                </Campo>
                <Campo label="Data de encerramento">
                  <input type="date" value={form.data_encerramento} onChange={e => setForm({ ...form, data_encerramento: e.target.value })} className="input" />
                </Campo>
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.grupo_difusao} onChange={e => setForm({ ...form, grupo_difusao: e.target.checked })} />
                Grupo de Difusão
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
      <style>{`.input { width: 100%; font-size: 0.875rem; padding: 0.5rem 0.75rem; border: 1px solid #d1d5db; border-radius: 0.5rem; } .input:focus { outline: none; box-shadow: 0 0 0 2px #f59e0b55; }`}</style>
    </div>
  );
}

// ============================================================================
// Busca de membros (typeahead) — consulta o banco via /api/membros/busca.
// Debounce de 250 ms, cancela a requisição anterior e ignora respostas fora
// de ordem. Reutilizável em qualquer tela que precise escolher um membro.
// ============================================================================

export interface MembroBuscaItem { id: string; nome: string; ref_externo_id?: string | null; situacao?: string | null; }

export function MembroBusca({
  apiFetch, selecionado, onSelecionar
}: {
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>;
  selecionado: { id: string; nome: string } | null;
  onSelecionar: (m: MembroBuscaItem | null) => void;
}) {
  const [termo, setTermo] = useState('');
  const [resultados, setResultados] = useState<MembroBuscaItem[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const seq = React.useRef(0);              // número da última busca disparada
  const controlador = React.useRef<AbortController | null>(null);

  useEffect(() => {
    const t = termo.trim();
    if (t.length < 2) {
      controlador.current?.abort();
      seq.current++;                        // invalida qualquer resposta em voo
      setResultados([]); setBuscando(false); setErroBusca(null);
      return;
    }
    setBuscando(true);
    const espera = setTimeout(async () => {
      controlador.current?.abort();
      const ctrl = new AbortController();
      controlador.current = ctrl;
      const minha = ++seq.current;
      try {
        const res = await apiFetch(`/api/membros/busca?q=${encodeURIComponent(t)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const dados = await res.json();
        if (minha !== seq.current) return;  // resposta antiga: descarta
        setResultados(Array.isArray(dados) ? dados : []);
        setErroBusca(null);
      } catch (e: any) {
        if (e?.name === 'AbortError' || minha !== seq.current) return;
        setErroBusca('Não foi possível buscar. Tente novamente.');
        setResultados([]);
      } finally {
        if (minha === seq.current) setBuscando(false);
      }
    }, 250);
    return () => clearTimeout(espera);
  }, [termo, apiFetch]);

  useEffect(() => () => controlador.current?.abort(), []);

  if (selecionado) {
    return (
      <div className="flex items-center justify-between gap-2 border border-gray-300 rounded-lg px-3 py-2 bg-amber-50/40">
        <span className="text-sm font-medium text-gray-800 truncate">{selecionado.nome}</span>
        <button type="button" onClick={() => { onSelecionar(null); setTermo(''); setAberto(true); }} className="text-gray-400 hover:text-gray-600 flex-shrink-0" title="Trocar membro">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        value={termo}
        onChange={e => { setTermo(e.target.value); setAberto(true); }}
        onFocus={() => setAberto(true)}
        placeholder="Digite o nome ou o código do membro..."
        className="input"
        style={{ paddingLeft: '2.25rem' }}
        autoComplete="off"
      />
      {aberto && termo.trim().length >= 2 && (
        <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
          {buscando && <div className="px-3 py-2 text-xs text-gray-400 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Buscando...</div>}
          {erroBusca && <div className="px-3 py-2 text-xs text-red-600">{erroBusca}</div>}
          {!buscando && !erroBusca && resultados.length === 0 && <div className="px-3 py-2 text-xs text-gray-400">Nenhum membro encontrado.</div>}
          {resultados.map(m => (
            <button
              type="button" key={m.id}
              onClick={() => { onSelecionar(m); setAberto(false); setTermo(''); setResultados([]); }}
              className="w-full text-left px-3 py-2 text-sm hover:bg-amber-50 flex items-center justify-between gap-2"
            >
              <span className="truncate text-gray-800">{m.nome}</span>
              <span className="text-[11px] text-gray-400 flex-shrink-0">
                {m.ref_externo_id ? `#${m.ref_externo_id}` : ''}{m.situacao === 'inativo' ? ' · inativo' : ''}
              </span>
            </button>
          ))}
          {resultados.length >= 50 && <div className="px-3 py-1.5 text-[11px] text-gray-400 border-t border-gray-100">Mostrando os 50 primeiros. Digite mais letras para refinar.</div>}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Aba 3 — Gestão manual de Lançamentos CB
// ============================================================================

const LANCAMENTO_VAZIO = {
  membro_id: '', membro_nome_bruto: '', data_recebimento: '', disponivel: '',
  valor_10: '', valor_5: '', observacao: '', mensagem_enviada: false, data_ultimo_envio: ''
};

export function LancamentosTab({ apiFetch }: { apiFetch: (url: string, options?: RequestInit) => Promise<Response> }) {
  const [lancamentos, setLancamentos] = useState<LancamentoCB[]>([]);
  const [membros, setMembros] = useState<MembroObra[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [limite, setLimite] = useState(50);

  const [modalAberto, setModalAberto] = useState(false);
  const [editando, setEditando] = useState<LancamentoCB | null>(null);
  const [form, setForm] = useState<typeof LANCAMENTO_VAZIO>(LANCAMENTO_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [excluindoId, setExcluindoId] = useState<string | null>(null);
  const [membroEscolhidoNome, setMembroEscolhidoNome] = useState('');
  const [anexosPorLancamento, setAnexosPorLancamento] = useState<Map<string, number>>(new Map());

  // Falha aqui (ex.: migration ainda não aplicada) não pode derrubar a lista de lançamentos.
  const carregarAnexos = useCallback(async () => {
    try {
      const res = await apiFetch('/api/comprovantes');
      if (!res.ok) return;
      const lista: { lancamento_id: string }[] = await res.json();
      const m = new Map<string, number>();
      lista.forEach(c => m.set(c.lancamento_id, (m.get(c.lancamento_id) || 0) + 1));
      setAnexosPorLancamento(m);
    } catch { /* ignora */ }
  }, [apiFetch]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    carregarAnexos();
    try {
      const [resL, resM] = await Promise.all([apiFetch('/api/lancamentos-cb'), apiFetch('/api/membros')]);
      if (!resL.ok) throw new Error(`HTTP ${resL.status}`);
      if (!resM.ok) throw new Error(`HTTP ${resM.status}`);
      const dataL = await resL.json();
      const dataM = await resM.json();
      setLancamentos(dataL);
      setMembros(dataM);
    } catch (e: any) {
      setErro(e?.message || 'Erro ao carregar lançamentos.');
    } finally {
      setCarregando(false);
    }
  }, [apiFetch, carregarAnexos]);

  useEffect(() => { carregar(); }, [carregar]);

  const membroPorId = useMemo(() => new Map(membros.map(m => [m.id, m])), [membros]);

  const abrirNovo = () => { setEditando(null); setMembroEscolhidoNome(''); setForm(LANCAMENTO_VAZIO); setModalAberto(true); };
  const abrirEdicao = (l: LancamentoCB) => {
    setEditando(l);
    setMembroEscolhidoNome('');
    setForm({
      membro_id: l.membro_id || '', membro_nome_bruto: l.membro_nome_bruto || '',
      data_recebimento: l.data_recebimento || '', disponivel: l.disponivel || '',
      valor_10: l.valor_10 != null ? String(l.valor_10) : '', valor_5: l.valor_5 != null ? String(l.valor_5) : '',
      observacao: l.observacao || '', mensagem_enviada: !!l.mensagem_enviada,
      data_ultimo_envio: l.data_ultimo_envio || ''
    });
    setModalAberto(true);
  };

  const salvar = async () => {
    if (!form.membro_id && !form.membro_nome_bruto.trim()) {
      setErro('Selecione um membro cadastrado ou informe o nome (quando o membro ainda não está no banco).');
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const payload = {
        ...form,
        membro_id: form.membro_id || undefined,
        membro_nome_bruto: form.membro_id ? undefined : form.membro_nome_bruto,
        valor_10: form.valor_10 ? Number(form.valor_10) : 0,
        valor_5: form.valor_5 ? Number(form.valor_5) : 0
      };
      const res = editando
        ? await apiFetch(`/api/lancamentos-cb/${editando.id}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
          })
        : await apiFetch('/api/lancamentos-cb', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
          });
      if (!res.ok) throw new Error(`Falha ao salvar (HTTP ${res.status})`);
      setModalAberto(false);
      await carregar();
    } catch (e: any) {
      setErro(e?.message || 'Erro ao salvar lançamento.');
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (l: LancamentoCB) => {
    const nome = l.membro_id ? membroPorId.get(l.membro_id)?.nome : l.membro_nome_bruto;
    if (!confirm(`Excluir o lançamento de "${nome || 'membro desconhecido'}" (${l.data_recebimento || 'sem data'})?`)) return;
    setExcluindoId(l.id);
    setErro(null);
    try {
      const res = await apiFetch(`/api/lancamentos-cb/${l.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`Falha ao excluir (HTTP ${res.status})`);
      await carregar();
    } catch (e: any) {
      setErro(e?.message || 'Erro ao excluir lançamento.');
    } finally {
      setExcluindoId(null);
    }
  };

  const lancamentosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const enriquecidos = lancamentos.map(l => ({
      ...l,
      _nome: (l.membro_id ? membroPorId.get(l.membro_id)?.nome : l.membro_nome_bruto) || ''
    }));
    const filtrados = termo ? enriquecidos.filter(l => l._nome.toLowerCase().includes(termo)) : enriquecidos;
    return filtrados.sort((a, b) => (b.data_recebimento || '').localeCompare(a.data_recebimento || ''));
  }, [lancamentos, membroPorId, busca]);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={busca} onChange={e => { setBusca(e.target.value); setLimite(50); }}
            placeholder="Buscar por nome do membro..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>
        <div className="flex gap-2">
          <button onClick={carregar} className="p-2 text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg" title="Atualizar">
            <RefreshCw className={`w-4 h-4 ${carregando ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={abrirNovo} className="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium px-3 py-2 rounded-lg">
            <Plus className="w-4 h-4" /> Novo Lançamento
          </button>
        </div>
      </div>

      {erro && (
        <div className="flex items-start gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /> <span>{erro}</span>
        </div>
      )}

      <div className="overflow-x-auto -mx-2">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-gray-200">
              <th className="px-2 py-2 font-medium">Membro</th>
              <th className="px-2 py-2 font-medium">Data</th>
              <th className="px-2 py-2 font-medium text-right">10%</th>
              <th className="px-2 py-2 font-medium text-right">5%</th>
              <th className="px-2 py-2 font-medium">Msg. enviada</th>
              <th className="px-2 py-2 font-medium text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {carregando && lancamentos.length === 0 && (
              <tr><td colSpan={6} className="px-2 py-8 text-center text-gray-400"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
            )}
            {!carregando && lancamentosFiltrados.length === 0 && (
              <tr><td colSpan={6} className="px-2 py-8 text-center text-gray-400">Nenhum lançamento encontrado.</td></tr>
            )}
            {lancamentosFiltrados.slice(0, limite).map(l => (
              <tr key={l.id} className="border-b border-gray-100 hover:bg-gray-50">
                <td className="px-2 py-2 font-medium text-gray-800">{(l as any)._nome || '—'}</td>
                <td className="px-2 py-2 text-gray-600">{l.data_recebimento || '—'}</td>
                <td className="px-2 py-2 text-right text-gray-600">{Number(l.valor_10 || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                <td className="px-2 py-2 text-right text-gray-600">{Number(l.valor_5 || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                <td className="px-2 py-2 text-gray-600">{l.mensagem_enviada ? 'Sim' : 'Não'}</td>
                <td className="px-2 py-2">
                  <div className="flex justify-end gap-1">
                    {(anexosPorLancamento.get(l.id) || 0) > 0 && (
                      <button onClick={() => abrirEdicao(l)} title="Comprovantes" className="inline-flex items-center gap-0.5 px-1.5 text-xs text-amber-700 hover:bg-amber-50 rounded">
                        <Paperclip className="w-3.5 h-3.5" />{anexosPorLancamento.get(l.id)}
                      </button>
                    )}
                    <button onClick={() => abrirEdicao(l)} className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded"><Edit2 className="w-4 h-4" /></button>
                    <button onClick={() => excluir(l)} disabled={excluindoId === l.id} className="p-1.5 text-gray-500 hover:text-red-700 hover:bg-red-50 rounded disabled:opacity-50">
                      {excluindoId === l.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-400">Mostrando {Math.min(limite, lancamentosFiltrados.length)} de {lancamentosFiltrados.length} lançamento(s){busca ? '' : ` (total: ${lancamentos.length})`}</p>
        {limite < lancamentosFiltrados.length && (
          <button onClick={() => setLimite(l => l + 50)} className="text-xs text-amber-700 hover:underline">Mostrar mais</button>
        )}
      </div>

      {modalAberto && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => setModalAberto(false)}>
          <div className="bg-white rounded-xl w-full max-w-md p-6 space-y-4 max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-gray-800">{editando ? 'Editar Lançamento' : 'Novo Lançamento'}</h3>
              <button onClick={() => setModalAberto(false)}><X className="w-4 h-4 text-gray-400" /></button>
            </div>

            <div className="space-y-3">
              <Campo label="Membro cadastrado">
                <MembroBusca
                  apiFetch={apiFetch}
                  selecionado={form.membro_id ? { id: form.membro_id, nome: membroEscolhidoNome || membroPorId.get(form.membro_id)?.nome || 'Membro selecionado' } : null}
                  onSelecionar={m => { setMembroEscolhidoNome(m?.nome || ''); setForm({ ...form, membro_id: m?.id || '' }); }}
                />
              </Campo>
              {!form.membro_id && (
                <Campo label="Ou nome (se membro não está cadastrado)">
                  <input value={form.membro_nome_bruto} onChange={e => setForm({ ...form, membro_nome_bruto: e.target.value })} className="input" />
                </Campo>
              )}
              <Campo label="Data de recebimento">
                <input type="date" value={form.data_recebimento} onChange={e => setForm({ ...form, data_recebimento: e.target.value })} className="input" />
              </Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo label="Valor 10%">
                  <input type="number" step="0.01" value={form.valor_10} onChange={e => setForm({ ...form, valor_10: e.target.value })} className="input" />
                </Campo>
                <Campo label="Valor 5%">
                  <input type="number" step="0.01" value={form.valor_5} onChange={e => setForm({ ...form, valor_5: e.target.value })} className="input" />
                </Campo>
              </div>
              <Campo label="Disponível">
                <input value={form.disponivel} onChange={e => setForm({ ...form, disponivel: e.target.value })} className="input" />
              </Campo>
              <Campo label="Observação">
                <textarea value={form.observacao} onChange={e => setForm({ ...form, observacao: e.target.value })} className="input" rows={2} />
              </Campo>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.mensagem_enviada} onChange={e => setForm({ ...form, mensagem_enviada: e.target.checked })} />
                Mensagem já enviada
              </label>
            </div>

            {editando ? (
              <ComprovantesPanel apiFetch={apiFetch} lancamentoId={editando.id} onChange={carregarAnexos} />
            ) : (
              <p className="text-xs text-gray-400 border-t border-gray-100 pt-3">Salve o lançamento para anexar comprovantes.</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setModalAberto(false)} className="text-sm px-3 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
              <button onClick={salvar} disabled={salvando} className="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">
                {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Salvar
              </button>
            </div>
          </div>
        </div>
      )}
      <style>{`.input { width: 100%; font-size: 0.875rem; padding: 0.5rem 0.75rem; border: 1px solid #d1d5db; border-radius: 0.5rem; } .input:focus { outline: none; box-shadow: 0 0 0 2px #f59e0b55; }`}</style>
    </div>
  );
}

// ============================================================================
// Aba 4 — Metas (VALOR PREVISTO mensal: CAL-10%, CAL-5%, OBRA-10%, Benfeitor da Paz)
// ============================================================================

const MESES_METAS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const SECOES_METAS: { id: SecaoMeta; label: string }[] = [
  { id: 'CAL_10', label: 'CAL - 10%' },
  { id: 'CAL_5', label: 'CAL - 5%' },
  { id: 'OBRA_10', label: 'OBRA - 10%' },
  { id: 'BENFEITOR', label: 'Benfeitor da Paz' }
];

function MetasTab({ apiFetch }: { apiFetch: (url: string, options?: RequestInit) => Promise<Response> }) {
  const [ano, setAno] = useState(new Date().getFullYear());
  const [valores, setValores] = useState<Record<string, string>>({});
  const [carregando, setCarregando] = useState(false);
  const [salvandoChave, setSalvandoChave] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const chave = (secao: SecaoMeta, mes: number) => `${secao}-${mes}`;

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const res = await apiFetch(`/api/metas-providencia?ano=${ano}`);
      if (!res.ok) throw new Error('Falha ao carregar metas.');
      const lista = await res.json();
      const mapa: Record<string, string> = {};
      for (const m of lista) mapa[chave(m.secao, m.mes)] = String(m.valor_previsto ?? 0);
      setValores(mapa);
    } catch (e: any) {
      setErro(e?.message || 'Erro ao carregar metas.');
    } finally {
      setCarregando(false);
    }
  }, [apiFetch, ano]);

  useEffect(() => { carregar(); }, [carregar]);

  const salvarCelula = useCallback(async (secao: SecaoMeta, mes: number, valorTexto: string) => {
    const k = chave(secao, mes);
    const valor_previsto = Number(valorTexto.replace(',', '.')) || 0;
    setSalvandoChave(k);
    setErro(null);
    try {
      const res = await apiFetch('/api/metas-providencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ano, mes, secao, valor_previsto })
      });
      if (!res.ok) throw new Error('Falha ao salvar meta.');
    } catch (e: any) {
      setErro(e?.message || 'Erro ao salvar meta.');
    } finally {
      setSalvandoChave(null);
    }
  }, [apiFetch, ano]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">
          Valor previsto (meta) mensal — usado no Resumo para calcular % de realização. Na planilha original esses valores eram digitados manualmente.
        </p>
        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-600">Ano:</label>
          <input
            type="number"
            value={ano}
            onChange={e => setAno(Number(e.target.value) || new Date().getFullYear())}
            className="w-24 text-sm px-2 py-1.5 border border-gray-300 rounded-lg"
          />
        </div>
      </div>

      {erro && (
        <div className="flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {erro}
        </div>
      )}

      {carregando ? (
        <div className="flex items-center gap-2 text-sm text-gray-500 py-8 justify-center">
          <Loader2 className="w-4 h-4 animate-spin" /> Carregando metas...
        </div>
      ) : (
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-xs">
                <th className="text-left px-3 py-2 sticky left-0 bg-gray-50">Seção</th>
                {MESES_METAS.map(m => <th key={m} className="text-right px-2 py-2 min-w-[90px]">{m}</th>)}
              </tr>
            </thead>
            <tbody>
              {SECOES_METAS.map(sec => (
                <tr key={sec.id} className="border-t border-gray-100">
                  <td className="px-3 py-2 font-medium text-gray-700 whitespace-nowrap sticky left-0 bg-white">{sec.label}</td>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map(mes => {
                    const k = chave(sec.id, mes);
                    return (
                      <td key={mes} className="px-1.5 py-1.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          defaultValue={valores[k] ?? ''}
                          key={`${k}-${valores[k] ?? ''}`}
                          onBlur={e => salvarCelula(sec.id, mes, e.target.value)}
                          placeholder="0"
                          className="w-full text-right text-sm px-2 py-1 border border-gray-200 rounded focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        />
                        {salvandoChave === k && <Loader2 className="w-3 h-3 animate-spin text-amber-600 mt-0.5" />}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Helper de layout de formulário
// ============================================================================

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-gray-600 mb-1">{label}</span>
      {children}
    </label>
  );
}
