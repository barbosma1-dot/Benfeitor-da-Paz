import React, { useState, useEffect } from 'react';
import { 
  Users, Heart, TrendingUp, Calendar, MapPin, 
  Sparkles, MessageSquare, Clock, ArrowUpRight, ChevronRight, AlertCircle 
} from 'lucide-react';
import { DashboardStats } from '../types.js';

interface DashboardViewProps {
  stats: DashboardStats | null;
  onNavigateToBenfeitores: (filterBenfeitorId?: string) => void;
  onNavigateToNotificacoes: () => void;
  onSync: () => void;
  loading: boolean;
}

export default function DashboardView({ 
  stats, 
  onNavigateToBenfeitores, 
  onNavigateToNotificacoes,
  onSync,
  loading 
}: DashboardViewProps) {
  
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 space-y-4">
        <div className="w-12 h-12 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-gray-500 font-sans text-sm font-medium">Carregando métricas e dados do CRM...</p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl flex items-center space-x-3">
        <AlertCircle className="w-5 h-5 flex-shrink-0" />
        <p className="text-sm font-sans font-medium">Não foi possível carregar as estatísticas do sistema.</p>
      </div>
    );
  }

  // Encontrar valor máximo para escalonar os gráficos de forma proporcional
  const maxDoacaoMes = Math.max(...stats.doacoesPorMes.map(d => d.valor), 1);
  const maxNovosSemestre = Math.max(...stats.novosPorSemestre.map(s => s.count), 1);

  // Formatar valor monetário
  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
  };

  return (
    <div className="space-y-8 animate-fade-in font-sans">
      
      {/* Cabeçalho do Dashboard */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-gray-100 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 tracking-tight font-sans">Painel de Métricas</h1>
          <p className="text-sm text-gray-500 mt-1 font-sans">Acompanhamento em tempo real da fidelidade, doações e reengajamento.</p>
        </div>
        <button
          onClick={onSync}
          className="self-start md:self-center bg-yellow-500 hover:bg-yellow-600 text-white font-medium text-xs py-2 px-4 rounded-lg transition-all shadow-sm flex items-center gap-2 font-sans cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Recarregar Métricas
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        
        {/* Ativos */}
        <div id="kpi-ativos" className="bg-white border border-gray-100 p-5 rounded-2xl shadow-xs hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">Benfeitores Ativos</span>
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-gray-900">{stats.totalAtivos}</span>
            <span className="text-xs text-gray-500 font-medium">de {stats.totalAtivos + stats.totalInativos} total</span>
          </div>
          <div className="mt-2 text-xs text-emerald-600 font-medium flex items-center gap-1">
            <span>● Ativos com fidelidade</span>
          </div>
        </div>

        {/* Ticket Médio */}
        <div id="kpi-ticket" className="bg-white border border-gray-100 p-5 rounded-2xl shadow-xs hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">Doação Média (LTV)</span>
            <div className="p-2 bg-yellow-50 text-yellow-600 rounded-xl">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-gray-900">{formatCurrency(stats.ticketMedio)}</span>
          </div>
          <div className="mt-2 text-xs text-gray-500 font-medium">
            Média histórica por doador ativo
          </div>
        </div>

        {/* Retenção 3 Meses */}
        <div id="kpi-retencao" className="bg-white border border-gray-100 p-5 rounded-2xl shadow-xs hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">Retenção (3 meses)</span>
            <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
              <Heart className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-gray-900">{stats.taxaRetencao.taxaRetencao3m}%</span>
          </div>
          <div className="mt-2 text-xs text-gray-500 font-medium">
            {stats.taxaRetencao.ativosComDoacaoRecente3Meses} de {stats.totalAtivos} ativos doaram recentemente
          </div>
        </div>

        {/* Churn Alerta */}
        <div id="kpi-churn" className="bg-white border border-gray-100 p-5 rounded-2xl shadow-xs hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">Chamber Alerta (6 meses)</span>
            <div className="p-2 bg-rose-50 text-rose-600 rounded-xl">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="text-3xl font-bold text-rose-600">{100 - stats.taxaRetencao.taxaRetencao6m}%</span>
          </div>
          <div className="mt-2 text-xs text-rose-600 font-medium">
            {stats.taxaRetencao.ativosSemDoacaoRecente6Meses} ativos sem doar há +6 meses
          </div>
        </div>

      </div>

      {/* Gráficos de Doações e Novos Usuários */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Gráfico 1: Doações em Dinheiro Mensal (Área/Linha) */}
        <div className="bg-white border border-gray-100 p-5 rounded-2xl lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 tracking-tight">Evolução das Doações em Dinheiro (Últimos 12 Meses)</h2>
            <span className="text-xs text-gray-400 font-medium font-mono">Arrecadação Total</span>
          </div>
          
          <div className="h-64 flex items-end gap-3 pt-6 pb-2 border-b border-gray-100 relative">
            {stats.doacoesPorMes.map((d, i) => {
              const pct = (d.valor / maxDoacaoMes) * 100;
              const mesNome = d.mes.split('-')[1]; // Mostrar apenas o mês numérico ou formatar
              const mesesMap: Record<string, string> = {
                '01': 'Jan', '02': 'Fev', '03': 'Mar', '04': 'Abr', '05': 'Mai', '06': 'Jun',
                '07': 'Jul', '08': 'Ago', '09': 'Set', '10': 'Out', '11': 'Nov', '12': 'Dez'
              };
              const label = `${mesesMap[mesNome] || d.mes}/${d.mes.split('-')[0].slice(2)}`;
              
              return (
                <div key={d.mes} className="flex-1 flex flex-col items-center h-full group relative justify-end">
                  {/* Tooltip */}
                  <div className="absolute bottom-full mb-2 bg-gray-900 text-white text-[10px] font-medium font-mono py-1 px-2 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-10 shadow-lg">
                    {formatCurrency(d.valor)}
                  </div>
                  {/* Barra com Gradiente */}
                  <div 
                    style={{ height: `${Math.max(pct, 4)}%` }}
                    className="w-full bg-gradient-to-t from-yellow-400 to-yellow-300 group-hover:from-yellow-500 group-hover:to-yellow-400 rounded-t-sm transition-all duration-300 shadow-2xs cursor-pointer"
                  ></div>
                  <span className="text-[10px] text-gray-400 font-medium mt-2 font-mono whitespace-nowrap">{label}</span>
                </div>
              );
            })}
          </div>
          <div className="flex justify-between items-center text-xs text-gray-400 pt-1">
            <span>* Valores representam a soma de doações da categoria "Dinheiro".</span>
          </div>
        </div>

        {/* Gráfico 2: Novos Benfeitores por Semestre (Barras) */}
        <div className="bg-white border border-gray-100 p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-900 tracking-tight">Novos Benfeitores / Semestre</h2>
            <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full font-medium">Crescimento</span>
          </div>

          <div className="h-64 flex items-end gap-6 pt-6 pb-2 border-b border-gray-100 justify-center">
            {stats.novosPorSemestre.map((s) => {
              const pct = (s.count / maxNovosSemestre) * 100;
              return (
                <div key={s.semestre} className="w-12 flex flex-col items-center h-full group relative justify-end">
                  {/* Tooltip */}
                  <div className="absolute bottom-full mb-2 bg-gray-900 text-white text-xs py-1 px-2 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-10">
                    {s.count} benfeitores
                  </div>
                  {/* Valor no topo */}
                  <span className="text-[10px] font-bold text-gray-700 mb-1 font-mono">{s.count}</span>
                  {/* Barra */}
                  <div 
                    style={{ height: `${Math.max(pct, 5)}%` }}
                    className="w-full bg-emerald-400 group-hover:bg-emerald-500 rounded-t-sm transition-all duration-300 cursor-pointer shadow-xs"
                  ></div>
                  <span className="text-[10px] text-gray-500 font-medium mt-2 font-mono whitespace-nowrap">{s.semestre}</span>
                </div>
              );
            })}
          </div>
          <div className="text-xs text-gray-400 pt-1">
            Mapeia o cadastro de novos doadores.
          </div>
        </div>

      </div>

      {/* Distribuição por Tipo de Doações e Regiões */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        
        {/* Doações por Tipo (Grid de Progresso - Substitui Pizza de forma limpa) */}
        <div className="bg-white border border-gray-100 p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-gray-50 pb-3">
            <h2 className="text-sm font-semibold text-gray-900 tracking-tight">Tipos de Benfeitoria</h2>
            <span className="text-xs text-gray-400">Total histórico</span>
          </div>
          
          <div className="space-y-4 pt-1">
            {stats.distribuicaoTipo.map((t) => {
              const totalDoacoes = stats.distribuicaoTipo.reduce((sum, item) => sum + item.count, 0) || 1;
              const pct = Math.round((t.count / totalDoacoes) * 100);
              
              return (
                <div key={t.tipo} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span className="text-gray-700">{t.tipo}</span>
                    <span className="text-gray-500 font-mono">
                      {t.count} ({pct}%) {t.valorTotal > 0 && `| ${formatCurrency(t.valorTotal)}`}
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                    <div 
                      style={{ width: `${pct}%` }}
                      className="bg-yellow-500 h-full rounded-full transition-all"
                    ></div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Distribuição Geográfica (Fortaleza e arredores) */}
        <div className="bg-white border border-gray-100 p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-gray-50 pb-3">
            <h2 className="text-sm font-semibold text-gray-900 tracking-tight">Distribuição Geográfica</h2>
            <span className="text-xs text-gray-400"><MapPin className="w-3 h-3 inline pb-0.5" /> Bairros/Regiões</span>
          </div>

          <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
            {stats.distribuicaoGeografica.map((g, idx) => {
              const total = stats.distribuicaoGeografica.reduce((s, x) => s + x.count, 0) || 1;
              const pct = Math.round((g.count / total) * 100);

              return (
                <div key={idx} className="flex items-center justify-between p-2 rounded-lg hover:bg-gray-50 transition-colors">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-yellow-500"></span>
                    <span className="text-xs font-medium text-gray-700 truncate max-w-[150px]">{g.regiao}</span>
                  </div>
                  <span className="text-xs font-semibold text-gray-900 font-mono bg-gray-50 px-2 py-0.5 rounded">
                    {g.count} doadores ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Aniversariantes do Mês (Julho) */}
        <div className="bg-white border border-gray-100 p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-gray-50 pb-3">
            <h2 className="text-sm font-semibold text-gray-900 tracking-tight">Aniversariantes de Julho</h2>
            <button 
              onClick={onNavigateToNotificacoes}
              className="text-xs text-yellow-600 hover:text-yellow-700 font-medium flex items-center gap-1 cursor-pointer"
            >
              Ver Notificações <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
            {stats.aniversariantesMes.length === 0 ? (
              <p className="text-xs text-gray-400 text-center py-8">Nenhum aniversariante neste mês.</p>
            ) : (
              stats.aniversariantesMes.map((b) => {
                const dia = b.data_nascimento.split('-')[2];
                return (
                  <div key={b.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-gray-50 transition-colors">
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-yellow-50 text-yellow-600 flex items-center justify-center font-bold text-xs">
                        {dia}
                      </div>
                      <div className="text-left">
                        <p className="text-xs font-semibold text-gray-800 line-clamp-1">{b.nome}</p>
                        <p className="text-[10px] text-gray-400">{b.telefone || 'Sem telefone'}</p>
                      </div>
                    </div>
                    <button 
                      onClick={() => onNavigateToBenfeitores(b.id)}
                      className="text-[10px] bg-yellow-50 text-yellow-700 hover:bg-yellow-100 font-semibold px-2.5 py-1 rounded transition-colors cursor-pointer"
                    >
                      Acessar
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>

      {/* Retorno de Campanhas e Fila de Reengajamento */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Retorno de Campanhas */}
        <div className="bg-white border border-gray-100 p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-gray-50 pb-3">
            <h2 className="text-sm font-semibold text-gray-900 tracking-tight">Retorno das Campanhas de Captação</h2>
            <span className="text-xs text-gray-400">Total conversões</span>
          </div>

          <div className="space-y-4">
            {stats.retornoCampanhas.map((camp) => (
              <div key={camp.id} className="border border-gray-100 rounded-xl p-3.5 space-y-2 hover:bg-gray-50 transition-colors">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-gray-800 truncate max-w-[250px]">{camp.nome}</span>
                  <span className="text-xs font-bold text-yellow-600 bg-yellow-50 px-2 py-0.5 rounded-full font-mono">
                    {camp.conversoes} doadores
                  </span>
                </div>
                {camp.benfeitores.length > 0 && (
                  <div className="pt-2 border-t border-dashed border-gray-100">
                    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Alguns doadores convertidos:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {camp.benfeitores.slice(0, 3).map((b) => (
                        <span 
                          key={b.id} 
                          onClick={() => onNavigateToBenfeitores(b.id)}
                          className="text-[10px] bg-gray-50 text-gray-600 hover:bg-yellow-50 hover:text-yellow-700 border border-gray-200 rounded px-2 py-0.5 cursor-pointer font-medium transition-colors"
                        >
                          {b.nome}
                        </span>
                      ))}
                      {camp.benfeitores.length > 3 && (
                        <span className="text-[10px] text-gray-400 pt-0.5 pl-1">
                          e mais {camp.benfeitores.length - 3}...
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Fila de Reengajamento (Sem doações nos últimos 30 dias, ordenados por mais antigo) */}
        <div className="bg-white border border-gray-100 p-5 rounded-2xl space-y-4">
          <div className="flex items-center justify-between border-b border-gray-50 pb-3">
            <h2 className="text-sm font-semibold text-rose-600 tracking-tight flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-rose-500" /> Fila de Reengajamento Ativo
            </h2>
            <span className="text-xs text-gray-400">Ordenado por tempo sem doar</span>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {stats.filaReengajamento.length === 0 ? (
              <p className="text-xs text-emerald-600 text-center py-10 font-medium">Parabéns! Todos os doadores ativos contribuíram nos últimos 30 dias.</p>
            ) : (
              stats.filaReengajamento.map((b) => (
                <div key={b.id} className="flex items-center justify-between border border-dashed border-gray-200 hover:border-yellow-300 p-2.5 rounded-xl hover:bg-yellow-50/20 transition-all">
                  <div className="text-left space-y-0.5">
                    <p className="text-xs font-semibold text-gray-800">{b.nome}</p>
                    <p className="text-[10px] text-gray-400 font-mono">
                      Última contribuição: {b.dataUltimaDoacao ? new Date(b.dataUltimaDoacao).toLocaleDateString('pt-BR') : 'Nunca'}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md font-mono">
                      {b.diasSemDoacao} dias sem doar
                    </span>
                    <button 
                      onClick={() => onNavigateToBenfeitores(b.id)}
                      className="text-xs bg-yellow-500 hover:bg-yellow-600 text-white font-medium px-2.5 py-1 rounded-md shadow-2xs transition-colors flex items-center gap-1 cursor-pointer"
                    >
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
