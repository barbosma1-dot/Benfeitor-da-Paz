import React, { useMemo, useState } from 'react';
import { ChevronDown, Users } from 'lucide-react';
import {
  computeFidelidadePorGrupo,
  ExportMembro,
  ExportLancamento,
  FidelidadeGrupoLinha
} from '../utils/Excel/providencia.js';

interface Props {
  membros: ExportMembro[];
  lancamentos: ExportLancamento[];
  ano: number;
  mes: number;
  nomeMes: string;
}

type Ordem = 'menor' | 'nome';

const pct = (v: number) => `${Math.round((v || 0) * 100)}%`;

// Faixas de cor da barra: 80% ou mais, 50% a 79% e abaixo de 50%.
const corBarra = (v: number) => (v >= 0.8 ? 'bg-emerald-500' : v >= 0.5 ? 'bg-yellow-500' : 'bg-red-400');

export default function FidelidadeGrupoPanel({ membros, lancamentos, ano, mes, nomeMes }: Props) {
  const [ordem, setOrdem] = useState<Ordem>('menor');
  const [aberto, setAberto] = useState<string | null>(null);

  const resultado = useMemo(
    () => computeFidelidadePorGrupo(membros, lancamentos, ano, mes),
    [membros, lancamentos, ano, mes]
  );

  const temGrupoNoAno = useMemo(() => membros.some(m => !!(m.grupo_nome || '').trim()), [membros]);

  const linhas = useMemo<FidelidadeGrupoLinha[]>(() => {
    const lista = [...resultado.grupos];
    if (ordem === 'menor') {
      lista.sort((a, b) => {
        if (a.semGrupo !== b.semGrupo) return a.semGrupo ? 1 : -1;
        if (a.percPartilha !== b.percPartilha) return a.percPartilha - b.percPartilha;
        if (a.qtd !== b.qtd) return b.qtd - a.qtd;
        return a.grupo.localeCompare(b.grupo, 'pt-BR');
      });
    }
    return lista;
  }, [resultado, ordem]);

  const { total } = resultado;

  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-yellow-600" /> Fidelidade por grupo
        </h2>
        <span className="text-xs text-gray-400">{nomeMes} de {ano}</span>
      </div>

      <div className="rounded-xl bg-neutral-900 text-white p-3">
        <p className="text-2xl font-bold font-mono text-yellow-400">{pct(total.percPartilha)}</p>
        <p className="text-[11px] text-neutral-200 mt-0.5">
          {total.qtdPartilhas} de {total.qtd} membros ativos partilharam
        </p>
      </div>

      {!temGrupoNoAno ? (
        <p className="text-xs text-gray-400 leading-snug">
          Este ano não tem o grupo de cada membro cadastrado, então não dá para separar por grupo.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1.5 bg-gray-50 p-1 rounded-xl">
            {([['menor', 'Menor % primeiro'], ['nome', 'A a Z']] as [Ordem, string][]).map(([k, nome]) => (
              <button
                key={k}
                onClick={() => setOrdem(k)}
                className={`text-xs font-semibold px-2 py-2.5 min-h-[44px] rounded-lg transition-colors cursor-pointer ${
                  ordem === k ? 'bg-neutral-900 text-white' : 'text-gray-500 hover:bg-gray-100'
                }`}
              >
                {nome}
              </button>
            ))}
          </div>

          {linhas.length === 0 ? (
            <p className="text-xs text-gray-400">Nenhum membro ativo neste mês.</p>
          ) : (
            <div className="divide-y divide-gray-50 -mx-1">
              {linhas.map(g => {
                const chave = g.semGrupo ? '__sem_grupo__' : g.grupo;
                const expandido = aberto === chave;
                return (
                  <div key={chave}>
                    <button
                      onClick={() => setAberto(expandido ? null : chave)}
                      className="w-full min-h-[44px] flex items-center gap-3 px-1 py-2.5 text-left cursor-pointer hover:bg-gray-50/60 transition-colors"
                    >
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-gray-800 leading-snug break-words">{g.grupo}</span>
                          <span className="text-xs font-mono font-bold text-gray-900 flex-shrink-0">{pct(g.percPartilha)}</span>
                        </div>
                        <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                          <div className={`${corBarra(g.percPartilha)} h-full rounded-full`} style={{ width: `${Math.min(g.percPartilha * 100, 100)}%` }} />
                        </div>
                        <span className="text-[11px] text-gray-400">{g.qtdPartilhas} de {g.qtd} partilharam</span>
                      </div>
                      <ChevronDown className={`w-4 h-4 text-gray-400 flex-shrink-0 transition-transform ${expandido ? 'rotate-180' : ''}`} />
                    </button>
                    {expandido && (
                      <div className="px-1 pb-3">
                        {g.naoPartilharam.length === 0 ? (
                          <p className="text-[11px] text-emerald-600 font-medium">Todos partilharam neste mês.</p>
                        ) : (
                          <>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">
                              Não partilharam ({g.naoPartilharam.length})
                            </p>
                            <ul className="space-y-0.5">
                              {g.naoPartilharam.map((nome, i) => (
                                <li key={`${nome}-${i}`} className="text-xs text-gray-700">{nome}</li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <p className="text-[11px] leading-snug text-gray-400">
        Conta pelo mês de referência, com lançamento de 10% ou de 5%. Base: membros ativos no mês, no grupo daquele ano, sem grupo de difusão.
      </p>
    </div>
  );
}
