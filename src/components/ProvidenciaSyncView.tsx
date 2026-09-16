/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useState } from 'react';
import { UploadCloud, FileSpreadsheet, CheckCircle2, AlertTriangle, Download, Loader2 } from 'lucide-react';
import {
  parseProvidenciaWorkbook, exportProvidenciaWorkbook, downloadBlob,
  ImportWarning, ImportBackendReport
} from '../utils/excel/providencia.js';

interface ProvidenciaSyncViewProps {
  token: string;
  selectedMissaoId: string;
}

type Etapa = 'ocioso' | 'lendo' | 'enviando' | 'concluido' | 'erro';

export default function ProvidenciaSyncView({ token, selectedMissaoId }: ProvidenciaSyncViewProps) {
  const [etapa, setEtapa] = useState<Etapa>('ocioso');
  const [etapaLabel, setEtapaLabel] = useState('');
  const [avisosLeitura, setAvisosLeitura] = useState<ImportWarning[]>([]);
  const [relatorio, setRelatorio] = useState<ImportBackendReport | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [exportando, setExportando] = useState(false);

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

  const processarArquivo = useCallback(async (file: File) => {
    setErro(null);
    setRelatorio(null);
    setAvisosLeitura([]);

    try {
      setEtapa('lendo');
      setEtapaLabel('Lendo Grupos, Membros e Lançamentos do arquivo...');
      const { payload, avisos } = await parseProvidenciaWorkbook(file);
      setAvisosLeitura(avisos);

      if (payload.grupos.length === 0 && payload.membros.length === 0 && payload.lancamentos.length === 0) {
        setErro('Nenhum dado foi encontrado nas abas "Cadastro de Grupos", "Cadastro de Membros" ou "Lançamento CB". Confira se este é o arquivo certo.');
        setEtapa('erro');
        return;
      }

      setEtapa('enviando');
      setEtapaLabel(`Gravando ${payload.grupos.length} grupos, ${payload.membros.length} membros e ${payload.lancamentos.length} lançamentos...`);

      const res = await apiFetch('/api/importar-providencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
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
  }, [apiFetch]);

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
      const [resGrupos, resMembros, resLancamentos] = await Promise.all([
        apiFetch('/api/grupos'),
        apiFetch('/api/membros'),
        apiFetch('/api/lancamentos-cb')
      ]);
      if (!resGrupos.ok || !resMembros.ok || !resLancamentos.ok) {
        throw new Error('Falha ao buscar os dados atuais do servidor para exportação.');
      }
      const grupos = await resGrupos.json();
      const membrosRaw = await resMembros.json();
      const lancamentosRaw = await resLancamentos.json();

      const grupoPorId = new Map(grupos.map((g: any) => [g.id, g]));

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

      const blob = exportProvidenciaWorkbook({ grupos, membros, lancamentos });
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
    <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-800">Central de Sincronização</h1>
        <p className="text-sm text-gray-500 mt-1">Importe ou exporte a Planilha da Providência (.xlsx) diretamente com o banco de dados.</p>
      </div>

      {/* Área de importação */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h2 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4" /> Importar Planilha da Providência
        </h2>

        {(etapa === 'ocioso' || etapa === 'erro') && (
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
                Importação concluída: {relatorio.grupos} grupos, {relatorio.membros} membros e {relatorio.lancamentos} lançamentos gravados.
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
          Gera um novo .xlsx com os dados atuais do banco, no formato de 3 abas da Providência. A aba "Resumo" exportada traz apenas os valores realizados por mês — os campos de valor previsto/% de realização da planilha original ainda não são recalculados aqui.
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
    </div>
  );
}
