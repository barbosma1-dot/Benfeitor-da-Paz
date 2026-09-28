import React, { useState } from 'react';
import {
  Users, Heart, TrendingUp, MapPin, Sparkles, Clock, ArrowUpRight,
  ChevronRight, AlertCircle, LayoutDashboard, ClipboardList, Cake
} from 'lucide-react';
import { DashboardStats } from '../types.js';
import ResumoProvidenciaPanel from './ResumoProvidenciaPanel.js';

interface DashboardViewProps {
  stats: DashboardStats | null;
  onNavigateToBenfeitores: (filterBenfeitorId?: string) => void;
  onNavigateToNotificacoes: () => void;
  onSync: () => void;
  loading: boolean;
  token: string;
  selectedMissaoId: string;
}

type MetricasTab = 'resumo' | 'geral';

const MESES_CURTO: Record<string, string> = {
  '01': 'Jan', '02': 'Fev', '03': 'Mar', '04': 'Abr', '05': 'Mai', '06': 'Jun',
  '07': 'Jul', '08': 'Ago', '09': 'Set', '10': 'Out', '11': 'Nov', '12': 'Dez'
};
const MESES_LONGO = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

const brl = (val: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);
const brlCompacto = (val: number) =>
  val >= 1000 ? `R$ ${(val / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : `R$ ${Math.round(val)}`;

export default function DashboardView({
  stats, onNavigateToBenfeitores, onNavigateToNotificacoes, onSync, loading, token, selectedMissaoId
}: DashboardViewProps) {
  const [aba, setAba] = useState<MetricasTab>('resumo');

  const abas: { id: MetricasTab; label: string; icon: any }[] = [
    { id: 'resumo', label: 'Resumo da Providência', icon: ClipboardList },
    { id: 'geral', label: 'Benfeitores (CRM)', icon: LayoutDashboard }
  ];

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* Cabeçalho */}
      <div className="rounded-3xl bg-gradient-to-br from-neutral-900 to-neutral-800 text-white p-5 md:p-6 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight">Painel de Métricas</h1>
            <p className="text-xs md:text-sm text-neutral-200 mt-1">
              Resumo da Providência e acompanhamento dos benfeitores em um só lugar.
            </p>
          </div>
          <button
            onClick={onSync}
            className="flex-shrink-0 bg-yellow-500 hover:bg-yellow-600 text-neutral-950 font-semibold text-xs py-2 px-3.5 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> Recarregar
          </button>
        </div>

        {/* Abas em formato de "pílula" */}
        <div className="mt-5 flex gap-1.5 bg-white/10 p-1 rounded-2xl">
          {abas.map(a => {
            const Icon = a.icon;
            const ativo = aba === a.id;
            return (
              <button
                key={a.id}
                onClick={() => setAba(a.id)}
                className={`flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold py-2 px-2 rounded-xl transition-all cursor-pointer ${
                  ativo ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-200 hover:bg-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {a.label}
              </button>
            );
          })}
        </div>
      </div>

      {aba === 'resumo' && <ResumoProvidenciaPanel token={token} selectedMissaoId={selectedMissaoId} />}

      {aba === 'geral' && (
        <BenfeitoresGeral
          stats={stats}
          loading={loading}
          onNavigateToBenfeitores={onNavigateToBenfeitores}
          onNavigateToNotificacoes={onNavigateToNotificacoes}
        />
      )}
    </div>
  );
}

// ============================================================================
// Aba "Benfeitores (CRM)" — conteúdo do painel antigo, com visual renovado
// ============================================================================

function BenfeitoresGeral({
  stats, loading, onNavigateToBenfeitores, onNavigateToNotificacoes
}: {
  stats: DashboardStats | null;
  loading: boolean;
  onNavigateToBenfeitores: (id?: string) => void;
  onNavigateToNotificacoes: () => void;
}) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-16 space-y-4">
        <div className="w-10 h-10 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-gray-500 text-sm font-medium">Carregando métricas do CRM...</p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl flex items-center space-x-3">
        <AlertCircle className="w-5 h-5 flex-shrink-0" />
        <p className="text-sm font-medium">Não foi possível carregar as estatísticas do sistema.</p>
      </div>
    );
  }

  const maxDoacaoMes = Math.max(...stats.doacoesPorMes.map(d => d.valor), 1);
  const maxNovosSemestre = Math.max(...stats.novosPorSemestre.map(s => s.count), 1);
  const totalTipos = stats.distribuicaoTipo.reduce((sum, item) => sum + item.count, 0) || 1;
  const totalGeo = stats.distribuicaoGeografica.reduce((s, x) => s + x.count, 0) || 1;
  const mesAtualNome = MESES_LONGO[new Date().getMonth()];
  const totalDoadoPeriodo = stats.doacoesPorMes.reduce((s, d) => s + d.valor, 0);

  const kpis = [
    {
      id: 'kpi-ativos', titulo: 'Benfeitores ativos', icon: Users, cor: 'bg-emerald-50 text-emerald-600',
      valor: String(stats.totalAtivos), sub: `de ${stats.totalAtivos + stats.totalInativos} cadastrados`, subCor: 'text-emerald-600'
    },
    {
      id: 'kpi-ticket', titulo: 'Doação média', icon: TrendingUp, cor: 'bg-yellow-50 text-yellow-600',
      valor: brl(stats.ticketMedio), sub: 'média histórica por doador ativo', subCor: 'text-gray-500'
    },
    {
      id: 'kpi-retencao', titulo: 'Retenção (3 meses)', icon: Heart, cor: 'bg-blue-50 text-blue-600',
      valor: `${stats.taxaRetencao.taxaRetencao3m}%`,
      sub: `${stats.taxaRetencao.ativosComDoacaoRecente3Meses} de ${stats.totalAtivos} ativos doaram`, subCor: 'text-gray-500'
    },
    {
      id: 'kpi-churn', titulo: 'Risco de abandono (6 meses)', icon: Clock, cor: 'bg-rose-50 text-rose-600',
      valor: `${100 - stats.taxaRetencao.taxaRetencao6m}%`,
      sub: `${stats.taxaRetencao.ativosSemDoacaoRecente6Meses} ativos sem doar há +6 meses`, subCor: 'text-rose-600'
    }
  ];

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
        {kpis.map(k => {
          const Icon = k.icon;
          return (
            <div key={k.id} id={k.id} className="bg-white border border-gray-100 p-4 rounded-2xl shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-gray-400 leading-tight">{k.titulo}</span>
                <div className={`p-1.5 rounded-lg ${k.cor}`}><Icon className="w-4 h-4" /></div>
              </div>
              <p className="mt-3 text-xl md:text-2xl font-bold text-gray-900 tracking-tight">{k.valor}</p>
              <p className={`mt-1 text-[11px] font-medium leading-snug ${k.subCor}`}>{k.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Gráficos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-gray-100 p-4 md:p-5 rounded-2xl lg:col-span-2 space-y-4 shadow-xs">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Doações em dinheiro por mês</h2>
            <p className="text-xs text-gray-400 mt-0.5">Total no período: <span className="font-mono font-semibold text-gray-600">{brl(totalDoadoPeriodo)}</span></p>
          </div>
          <div className="overflow-x-auto -mx-1 px-1">
            <div className="h-56 min-w-[420px] flex items-end gap-2 pt-6 border-b border-gray-100">
              {stats.doacoesPorMes.map(d => {
                const pct = (d.valor / maxDoacaoMes) * 100;
                const [anoStr, mesStr] = d.mes.split('-');
                const label = `${MESES_CURTO[mesStr] || mesStr}/${anoStr.slice(2)}`;
                return (
                  <div key={d.mes} className="flex-1 flex flex-col items-center h-full justify-end group">
                    <span className="text-[9px] font-mono font-semibold text-gray-500 mb-1 whitespace-nowrap">{d.valor > 0 ? brlCompacto(d.valor) : ''}</span>
                    <div
                      style={{ height: `${Math.max(pct * 0.8, 3)}%` }}
                      className="w-full bg-gradient-to-t from-yellow-500 to-yellow-300 group-hover:from-yellow-600 group-hover:to-yellow-400 rounded-t-md transition-all"
                    />
                    <span className="text-[10px] text-gray-400 font-medium mt-1.5 font-mono whitespace-nowrap">{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="bg-white border border-gray-100 p-4 md:p-5 rounded-2xl space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900">Novos benfeitores / semestre</h2>
          </div>
          <div className="h-56 flex items-end gap-4 pt-6 border-b border-gray-100 justify-center overflow-x-auto">
            {stats.novosPorSemestre.map(s => {
              const pct = (s.count / maxNovosSemestre) * 100;
              return (
                <div key={s.semestre} className="w-10 flex-shrink-0 flex flex-col items-center h-full justify-end">
                  <span className="text-[10px] font-bold text-gray-700 mb-1 font-mono">{s.count}</span>
                  <div style={{ height: `${Math.max(pct * 0.8, 3)}%` }} className="w-full bg-emerald-400 hover:bg-emerald-500 rounded-t-md transition-all" />
                  <span className="text-[9px] text-gray-500 font-medium mt-1.5 font-mono whitespace-nowrap">{s.semestre}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tipos, geografia, aniversariantes */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        <div className="bg-white border border-gray-100 p-4 md:p-5 rounded-2xl space-y-4 shadow-xs">
          <h2 className="text-sm font-semibold text-gray-900">Tipos de benfeitoria</h2>
          <div className="space-y-4">
            {stats.distribuicaoTipo.map(t => {
              const p = Math.round((t.count / totalTipos) * 100);
              return (
                <div key={t.tipo} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium gap-2">
                    <span className="text-gray-700">{t.tipo}</span>
                    <span className="text-gray-500 font-mono text-right">
                      {t.count} ({p}%){t.valorTotal > 0 && <><br className="sm:hidden" /><span className="text-gray-800 font-semibold"> {brl(t.valorTotal)}</span></>}
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div style={{ width: `${p}%` }} className="bg-yellow-500 h-full rounded-full" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-gray-100 p-4 md:p-5 rounded-2xl space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900">Distribuição geográfica</h2>
            <span className="text-xs text-gray-400 flex items-center gap-1"><MapPin className="w-3 h-3" /> Regiões</span>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {stats.distribuicaoGeografica.map((g, idx) => {
              const p = Math.round((g.count / totalGeo) * 100);
              return (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-gray-700 truncate">{g.regiao}</span>
                    <span className="font-mono font-semibold text-gray-900 flex-shrink-0">{g.count} ({p}%)</span>
                  </div>
                  <div className="w-full bg-gray-100 h-1.5 rounded-full overflow-hidden">
                    <div style={{ width: `${Math.max(p, 2)}%` }} className="bg-yellow-400 h-full rounded-full" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-gray-100 p-4 md:p-5 rounded-2xl space-y-4 shadow-xs md:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-1.5"><Cake className="w-4 h-4 text-yellow-600" /> Aniversariantes de {mesAtualNome}</h2>
            <button onClick={onNavigateToNotificacoes} className="text-xs text-yellow-700 hover:text-yellow-800 font-semibold flex items-center gap-0.5 cursor-pointer">
              Notificações <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {stats.aniversariantesMes.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-8">Nenhum aniversariante neste mês.</p>
            ) : (
              stats.aniversariantesMes.map(b => (
                <div key={b.id} className="flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-gray-50 transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-yellow-50 text-yellow-700 flex items-center justify-center font-bold text-xs flex-shrink-0">
                      {b.data_nascimento.split('-')[2]}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-gray-800 truncate">{b.nome}</p>
                      <p className="text-[10px] text-gray-400">{b.telefone || 'Sem telefone'}</p>
                    </div>
                  </div>
                  <button onClick={() => onNavigateToBenfeitores(b.id)} className="text-[10px] bg-yellow-50 text-yellow-700 hover:bg-yellow-100 font-semibold px-2.5 py-1 rounded-lg cursor-pointer flex-shrink-0">
                    Abrir
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Campanhas e reengajamento */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-gray-100 p-4 md:p-5 rounded-2xl space-y-4 shadow-xs">
          <h2 className="text-sm font-semibold text-gray-900">Retorno das campanhas de captação</h2>
          <div className="space-y-3">
            {stats.retornoCampanhas.length === 0 && <p className="text-xs text-gray-400 text-center py-6">Nenhuma campanha cadastrada.</p>}
            {stats.retornoCampanhas.map(camp => (
              <div key={camp.id} className="border border-gray-100 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-800 truncate">{camp.nome}</span>
                  <span className="text-xs font-bold text-yellow-700 bg-yellow-50 px-2 py-0.5 rounded-full font-mono flex-shrink-0">{camp.conversoes} doadores</span>
                </div>
                {camp.benfeitores.length > 0 && (
                  <div className="pt-2 border-t border-dashed border-gray-100 flex flex-wrap gap-1.5">
                    {camp.benfeitores.slice(0, 3).map(b => (
                      <span key={b.id} onClick={() => onNavigateToBenfeitores(b.id)} className="text-[10px] bg-gray-50 text-gray-600 hover:bg-yellow-50 hover:text-yellow-700 border border-gray-200 rounded px-2 py-0.5 cursor-pointer font-medium">
                        {b.nome}
                      </span>
                    ))}
                    {camp.benfeitores.length > 3 && <span className="text-[10px] text-gray-400 pt-0.5 pl-1">e mais {camp.benfeitores.length - 3}...</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-gray-100 p-4 md:p-5 rounded-2xl space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-rose-600 flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> Fila de reengajamento</h2>
            <span className="text-[11px] text-gray-400">mais tempo sem doar primeiro</span>
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {stats.filaReengajamento.length === 0 ? (
              <p className="text-xs text-emerald-600 text-center py-10 font-medium">Todos os doadores ativos contribuíram nos últimos 30 dias.</p>
            ) : (
              stats.filaReengajamento.map(b => (
                <div key={b.id} className="flex items-center justify-between gap-2 border border-gray-100 hover:border-yellow-300 p-2.5 rounded-xl transition-all">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-semibold text-gray-800 truncate">{b.nome}</p>
                    <p className="text-[10px] text-gray-400 font-mono">
                      Última: {b.dataUltimaDoacao ? new Date(b.dataUltimaDoacao).toLocaleDateString('pt-BR') : 'Nunca'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-[11px] font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md font-mono">{b.diasSemDoacao}d</span>
                    <button onClick={() => onNavigateToBenfeitores(b.id)} className="text-xs bg-yellow-500 hover:bg-yellow-600 text-neutral-950 font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer">
                      Contatar <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
