import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, AlertCircle, ChevronDown, Target, RefreshCw, Church, Hammer, HeartHandshake, Wallet } from 'lucide-react';
import FidelidadeGrupoPanel from './FidelidadeGrupoPanel';
import {
  computeResumoSections,
  calcularDataReferencia,
  CriterioMes,
  ResumoSection,
  ExportMembro,
  ExportLancamento,
  ExportBenfeitor,
  ExportBenfeitoria
} from '../utils/Excel/providencia.js';

interface Props {
  token: string;
  selectedMissaoId: string;
}

const MESES_CURTO = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MESES_LONGO = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0);
const pct = (v: number) => `${Math.round((v || 0) * 100)}%`;

// Seções em destaque (cartões do topo) e o visual de cada uma
const DESTAQUES: { titulo: string; label: string; icon: any; cor: string; barra: string }[] = [
  { titulo: 'CAL - 10%', label: 'CAL 10%', icon: Church, cor: 'bg-amber-50 text-amber-700', barra: 'bg-amber-500' },
  { titulo: 'CAL - 5%', label: 'CAL 5%', icon: Church, cor: 'bg-orange-50 text-orange-700', barra: 'bg-orange-400' },
  { titulo: 'OBRA - 10%', label: 'OBRA 10%', icon: Hammer, cor: 'bg-stone-100 text-stone-700', barra: 'bg-stone-500' },
  { titulo: 'BENFEITOR DA PAZ', label: 'Benfeitor da Paz', icon: HeartHandshake, cor: 'bg-emerald-50 text-emerald-700', barra: 'bg-emerald-500' }
];

// Converte uma linha de membro (ou de membros_ano, já combinada com o membro) para o formato do motor do Resumo.
const paraExportMembro = (m: any): ExportMembro => ({
  ref_externo_id: m.ref_externo_id, nome: m.nome, cv: m.cv, data_entrada: m.data_entrada,
  tipo_membro: m.tipo_membro, grupo_nome: m.grupo_nome || undefined,
  is_formador_comunitario: !!m.is_formador_comunitario, is_formador_assistente: !!m.is_formador_assistente,
  is_formador_pessoal: !!m.is_formador_pessoal, is_pastor_grupo: !!m.is_pastor_grupo,
  is_nucleo_grupo: !!m.is_nucleo_grupo, is_acompanhador_vocacional: !!m.is_acompanhador_vocacional,
  is_vocacionado: !!m.is_vocacionado, data_saida: m.data_saida,
  situacao: m.situacao || 'ativo', grupo_difusao: !!m.grupo_difusao
});

export default function ResumoProvidenciaPanel({ token, selectedMissaoId }: Props) {
  const anoAtual = new Date().getFullYear();
  const [ano, setAno] = useState<number>(anoAtual);
  const [mes, setMes] = useState<number>(new Date().getMonth() + 1);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [membrosAtuais, setMembrosAtuais] = useState<ExportMembro[]>([]);
  const [membrosRaw, setMembrosRaw] = useState<any[]>([]);
  const [membrosAno, setMembrosAno] = useState<any[] | null>(null);
  const [lancamentos, setLancamentos] = useState<ExportLancamento[]>([]);
  const [benfeitores, setBenfeitores] = useState<ExportBenfeitor[] | undefined>();
  const [benfeitorias, setBenfeitorias] = useState<ExportBenfeitoria[] | undefined>();
  const [metas, setMetas] = useState<Record<string, number>>({});
  const [criterio, setCriterio] = useState<CriterioMes>('data');
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});

  const apiFetch = useCallback(
    (url: string) =>
      fetch(url, { headers: { Authorization: `Bearer ${token || ''}`, 'X-Missao-Id': selectedMissaoId || '' } }),
    [token, selectedMissaoId]
  );

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const [rM, rL, rB, rBf] = await Promise.all([
        apiFetch('/api/membros'),
        apiFetch('/api/lancamentos-cb'),
        apiFetch('/api/benfeitores'),
        apiFetch('/api/benfeitorias')
      ]);
      if (!rM.ok || !rL.ok) throw new Error('Falha ao buscar membros e lançamentos no servidor.');
      const membrosRaw = await rM.json();
      const lancRaw = await rL.json();

      const membroPorId = new Map<string, any>(membrosRaw.map((m: any) => [m.id, m]));

      setMembrosRaw(membrosRaw);
      setMembrosAtuais(membrosRaw.map(paraExportMembro));

      setLancamentos(
        lancRaw.map((l: any) => {
          const membro = l.membro_id ? membroPorId.get(l.membro_id) : null;
          return {
            membro_ref_externo_id: membro?.ref_externo_id,
            data_recebimento: l.data_recebimento,
            data_referencia: calcularDataReferencia(l.data_recebimento, l.competencia, l.observacao),
            valor_10: Number(l.valor_10 || 0),
            valor_5: Number(l.valor_5 || 0),
            mensagem_enviada: false
          };
        })
      );

      if (rB.ok && rBf.ok) {
        const bRaw = await rB.json();
        const bfRaw = await rBf.json();
        setBenfeitores(bRaw.map((b: any) => ({ id: b.id, nome: b.nome, data_entrada: b.data_entrada, data_saida: b.data_saida })));
        setBenfeitorias(
          bfRaw.map((d: any) => ({
            benfeitor_id: d.benfeitor_id, data: d.data,
            data_referencia: d.competencia ? String(d.competencia).slice(0, 10) : d.data,
            valor: d.valor !== undefined && d.valor !== null ? Number(d.valor) : undefined,
            confirmado_10: !!d.confirmado_10
          }))
        );
      } else {
        setBenfeitores(undefined);
        setBenfeitorias(undefined);
      }
    } catch (e: any) {
      setErro(e?.message || 'Erro ao carregar o Resumo.');
    } finally {
      setCarregando(false);
    }
  }, [apiFetch]);

  useEffect(() => { carregar(); }, [carregar]);

  // Metas do ano escolhido (leve; não recarrega o resto)
  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const res = await apiFetch(`/api/metas-providencia?ano=${ano}`);
        if (!res.ok) return;
        const raw = await res.json();
        const mapa: Record<string, number> = {};
        for (const m of raw) mapa[`${m.secao}-${m.mes}`] = Number(m.valor_previsto) || 0;
        if (!cancelado) setMetas(mapa);
      } catch { /* metas são opcionais */ }
    })();
    return () => { cancelado = true; };
  }, [apiFetch, ano]);

  // Cadastro do ANO escolhido (tipo, entrada/saída e grupo daquele ano). Se o ano não tiver
  // cadastro próprio, o Resumo usa o cadastro atual dos membros.
  useEffect(() => {
    let cancelado = false;
    setMembrosAno(null);
    (async () => {
      try {
        const res = await apiFetch(`/api/membros-ano?ano=${ano}`);
        if (!res.ok) return;
        const raw = await res.json();
        if (!cancelado) setMembrosAno(Array.isArray(raw) ? raw : []);
      } catch { /* sem cadastro por ano: usa o cadastro atual */ }
    })();
    return () => { cancelado = true; };
  }, [apiFetch, ano]);

  const membros = useMemo<ExportMembro[]>(() => {
    if (!membrosAno || membrosAno.length === 0) return membrosAtuais;
    const porId = new Map<string, any>(membrosRaw.map((m: any) => [m.id, m]));
    const out: ExportMembro[] = [];
    for (const r of membrosAno) {
      const base = porId.get(r.membro_id);
      if (!base) continue;
      out.push(paraExportMembro({ ...base, ...r, ref_externo_id: base.ref_externo_id, nome: base.nome, cv: r.cv ?? base.cv }));
    }
    return out;
  }, [membrosAno, membrosAtuais, membrosRaw]);

  const anosDisponiveis = useMemo(() => {
    const s = new Set<number>([anoAtual]);
    for (const l of lancamentos) {
      const a = Number((l.data_recebimento || '').slice(0, 4)); if (a) s.add(a);
      const r = Number((l.data_referencia || '').slice(0, 4)); if (r) s.add(r);
    }
    for (const b of benfeitorias || []) { const a = Number((b.data || '').slice(0, 4)); if (a) s.add(a); }
    return Array.from(s).sort((a, b) => b - a);
  }, [lancamentos, benfeitorias, anoAtual]);

  const resumo = useMemo(
    () => computeResumoSections(membros, lancamentos, ano, metas, benfeitores, benfeitorias, criterio),
    [membros, lancamentos, ano, metas, benfeitores, benfeitorias, criterio]
  );

  const temMetas = Object.values(metas).some(v => Number(v) > 0);

  if (carregando) {
    return (
      <div className="flex flex-col items-center justify-center py-16 space-y-3">
        <Loader2 className="w-8 h-8 text-yellow-500 animate-spin" />
        <p className="text-sm text-gray-500">Calculando o Resumo da Providência...</p>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl flex items-start gap-3">
        <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
        <div className="space-y-2">
          <p className="text-sm font-medium">{erro}</p>
          <button onClick={carregar} className="text-xs font-semibold underline cursor-pointer">Tentar novamente</button>
        </div>
      </div>
    );
  }

  const secaoPorTitulo = (t: string): ResumoSection | undefined => resumo.sections.find(s => s.titulo === t);
  const totalAno = (s: ResumoSection) => s.rows.reduce((acc, r) => acc + r.valorRealizado, 0);

  return (
    <div className="space-y-6">
      {/* Controles: ano + mês */}
      <div className="bg-white border border-gray-100 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">Ano</label>
            <select
              value={ano}
              onChange={e => setAno(Number(e.target.value))}
              className="text-sm font-semibold text-gray-800 bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 outline-none focus:border-yellow-500"
            >
              {anosDisponiveis.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <button
            onClick={carregar}
            className="flex items-center gap-1.5 text-xs font-semibold text-yellow-700 bg-yellow-50 hover:bg-yellow-100 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-gray-400">Valores em R$ por</label>
          <div className="grid grid-cols-2 gap-1.5 bg-gray-50 p-1 rounded-xl">
            {([['data', 'Data de recebimento'], ['referencia', 'Mês de referência']] as [CriterioMes, string][]).map(([k, nome]) => (
              <button
                key={k}
                onClick={() => setCriterio(k)}
                className={`text-xs font-semibold px-2 py-2 rounded-lg transition-colors cursor-pointer ${
                  criterio === k ? 'bg-neutral-900 text-white' : 'text-gray-500 hover:bg-gray-100'
                }`}
              >
                {nome}
              </button>
            ))}
          </div>
          <p className="text-[11px] leading-snug text-gray-400">
            Partilhas e % de fidelidade sempre usam o mês de referência.
          </p>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {MESES_CURTO.map((nome, i) => {
            const ativo = mes === i + 1;
            return (
              <button
                key={nome}
                onClick={() => setMes(i + 1)}
                className={`flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                  ativo ? 'bg-neutral-900 text-white' : 'bg-gray-50 text-gray-500 hover:bg-gray-100'
                }`}
              >
                {nome}
              </button>
            );
          })}
        </div>
      </div>

      {/* Destaques do mês */}
      <div>
        <h2 className="text-sm font-semibold text-gray-900 mb-3">
          {MESES_LONGO[mes - 1]} de {ano}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {DESTAQUES.map(d => {
            const sec = secaoPorTitulo(d.titulo);
            if (!sec) {
              if (d.titulo === 'BENFEITOR DA PAZ') {
                return (
                  <div key={d.titulo} className="bg-white border border-dashed border-gray-200 rounded-2xl p-4 text-xs text-gray-400">
                    Benfeitor da Paz indisponível (não foi possível carregar os benfeitores).
                  </div>
                );
              }
              return null;
            }
            const row = sec.rows[mes - 1];
            const Icon = d.icon;
            const previsto = row.valorPrevisto || 0;
            const real = previsto > 0 ? row.valorRealizado / previsto : 0;
            return (
              <div key={d.titulo} className="bg-white border border-gray-100 rounded-2xl p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">{d.label}</span>
                  <div className={`p-2 rounded-xl ${d.cor}`}><Icon className="w-4 h-4" /></div>
                </div>
                <p className="text-2xl font-bold text-gray-900 font-mono tracking-tight">{brl(row.valorRealizado)}</p>
                <div className="flex items-center justify-between text-xs text-gray-500">
                  <span>{row.qtd} na base</span>
                  <span>{row.qtdPartilhas} partilharam ({pct(row.percPartilha)})</span>
                </div>
                {previsto > 0 ? (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-medium text-gray-500">
                      <span>Meta {brl(previsto)}</span>
                      <span className="font-mono">{pct(real)}</span>
                    </div>
                    <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                      <div className={`${d.barra} h-full rounded-full`} style={{ width: `${Math.min(real * 100, 100)}%` }} />
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-gray-400 flex items-center gap-1"><Target className="w-3 h-3" /> Meta não cadastrada</p>
                )}
              </div>
            );
          })}
        </div>
        {!temMetas && (
          <p className="text-xs text-gray-400 mt-3">
            As metas mensais ainda estão zeradas. Cadastre em Central de Sincronização &gt; Metas para ver a % de realização.
          </p>
        )}
      </div>

      {/* Fidelidade por grupo (mês de referência) */}
      <FidelidadeGrupoPanel
        membros={membros}
        lancamentos={lancamentos}
        ano={ano}
        mes={mes}
        nomeMes={MESES_LONGO[mes - 1]}
      />

      {/* Todas as seções */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">Todas as seções do Resumo — {ano}</h2>
        {resumo.sections.map(sec => {
          const aberta = !!abertas[sec.titulo];
          const temMeta = sec.rows.some(r => r.valorPrevisto !== undefined);
          const maxValor = Math.max(...sec.rows.map(r => r.valorRealizado), 1);
          return (
            <div key={sec.titulo} className="bg-white border border-gray-100 rounded-2xl shadow-xs overflow-hidden">
              <button
                onClick={() => setAbertas(prev => ({ ...prev, [sec.titulo]: !aberta }))}
                className="w-full flex items-center justify-between gap-3 p-4 text-left cursor-pointer hover:bg-gray-50/60 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-800 leading-snug">{sec.titulo}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    No mês: {brl(sec.rows[mes - 1].valorRealizado)} · No ano: {brl(totalAno(sec))}
                  </p>
                </div>
                <ChevronDown className={`w-4 h-4 text-gray-400 flex-shrink-0 transition-transform ${aberta ? 'rotate-180' : ''}`} />
              </button>

              {aberta && (
                <div className="px-4 pb-4 space-y-4 border-t border-gray-50">
                  {/* mini gráfico anual */}
                  <div className="flex items-end gap-1 h-20 pt-4">
                    {sec.rows.map(r => (
                      <div key={r.mes} className="flex-1 flex flex-col items-center justify-end h-full">
                        <div
                          className={`w-full rounded-t-sm ${r.mes === mes ? 'bg-yellow-500' : 'bg-yellow-200'}`}
                          style={{ height: `${Math.max((r.valorRealizado / maxValor) * 100, 3)}%` }}
                        />
                        <span className="text-[9px] text-gray-400 mt-1">{MESES_CURTO[r.mes - 1][0]}</span>
                      </div>
                    ))}
                  </div>
                  {/* tabela */}
                  <div className="overflow-x-auto -mx-1">
                    <table className="w-full text-xs min-w-[420px]">
                      <thead>
                        <tr className="text-[10px] uppercase tracking-wider text-gray-400 text-right">
                          <th className="text-left font-semibold py-1.5 pl-1">Mês</th>
                          <th className="font-semibold py-1.5">{sec.qtdLabel.replace('QTD ', '')}</th>
                          <th className="font-semibold py-1.5">Partil.</th>
                          <th className="font-semibold py-1.5">%</th>
                          {temMeta && <th className="font-semibold py-1.5">Previsto</th>}
                          <th className="font-semibold py-1.5">Realizado</th>
                          {temMeta && <th className="font-semibold py-1.5 pr-1">% Real.</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {sec.rows.map(r => (
                          <tr key={r.mes} className={`text-right border-t border-gray-50 ${r.mes === mes ? 'bg-yellow-50/60 font-semibold' : ''}`}>
                            <td className="text-left py-1.5 pl-1 text-gray-700">{MESES_CURTO[r.mes - 1]}</td>
                            <td className="py-1.5 font-mono">{r.qtd}</td>
                            <td className="py-1.5 font-mono">{r.qtdPartilhas}</td>
                            <td className="py-1.5 font-mono">{pct(r.percPartilha)}</td>
                            {temMeta && <td className="py-1.5 font-mono text-gray-500">{brl(r.valorPrevisto || 0)}</td>}
                            <td className="py-1.5 font-mono text-gray-900">{brl(r.valorRealizado)}</td>
                            {temMeta && <td className="py-1.5 pr-1 font-mono">{r.percRealizacao !== undefined ? pct(r.percRealizacao) : '—'}</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Comunidade de Vida */}
      <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-yellow-600" /> Comunidade de Vida
          </h2>
          <span className="text-xs text-gray-400">{MESES_LONGO[mes - 1]}</span>
        </div>
        {(() => {
          const r = resumo.comunidadeVida[mes - 1];
          const itens = [
            { l: 'Quantidade CV', v: r.quantidadeCV, destaque: true },
            { l: 'Formador Comunitário', v: r.formadorComunitario },
            { l: 'Formador Assistente', v: r.formadorAssistente },
            { l: 'Formador Pessoal', v: r.formadorPessoal },
            { l: 'Pastor de Grupo', v: r.pastorGrupo },
            { l: 'Núcleo de Grupo', v: r.nucleoGrupo },
            { l: 'Acomp. Vocacional', v: r.acompanhadorVocacional }
          ];
          return (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {itens.map(i => (
                <div key={i.l} className={`rounded-xl p-3 ${i.destaque ? 'bg-neutral-900 text-white' : 'bg-gray-50'}`}>
                  <p className={`text-2xl font-bold font-mono ${i.destaque ? 'text-yellow-400' : 'text-gray-900'}`}>{i.v}</p>
                  <p className={`text-[11px] font-medium mt-0.5 ${i.destaque ? 'text-neutral-200' : 'text-gray-500'}`}>{i.l}</p>
                </div>
              ))}
            </div>
          );
        })()}
      </div>

      <p className="text-[11px] text-gray-400 leading-relaxed">
        Os valores são recalculados do zero a partir do banco (não copiam as fórmulas da planilha), então podem diferir levemente do Excel.
      </p>
    </div>
  );
}
