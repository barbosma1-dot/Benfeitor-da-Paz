import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import {
  AvisoAgrupado,
  AvisoLeitura,
  agruparAvisosLeitura
} from '../utils/avisosImportacao.js';

interface Props {
  /** Avisos da leitura da planilha (feitos no navegador). */
  avisosLeitura: AvisoLeitura[];
  /** Avisos agrupados devolvidos pelo servidor (tipo -> grupo/nome). Ausente em servidor antigo. */
  agrupados?: AvisoAgrupado[];
  /** Avisos do servidor que não entram no agrupamento (ex.: benfeitores). */
  outros?: string[];
  /** Texto corrido de todos os avisos; só é usado se o servidor for antigo (sem `agrupados`). */
  avisosTexto?: string[];
}

export default function AvisosImportacao({ avisosLeitura, agrupados, outros, avisosTexto }: Props) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const alternar = (k: string) => setAbertos(prev => ({ ...prev, [k]: !prev[k] }));

  const leitura = useMemo(() => agruparAvisosLeitura(avisosLeitura), [avisosLeitura]);

  const servidorNovo = Array.isArray(agrupados);
  const listaOutros = servidorNovo ? (outros || []) : (avisosTexto || []);

  const total =
    avisosLeitura.length +
    (agrupados || []).reduce((s, a) => s + a.total, 0) +
    listaOutros.length;

  if (total === 0) return null;

  return (
    <div className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
      <div className="font-semibold flex items-center gap-1">
        <AlertTriangle className="w-4 h-4" /> Avisos ({total})
      </div>

      {/* Avisos do servidor: tipo -> grupo */}
      {(agrupados || []).map(a => {
        const k = `srv-${a.tipo}`;
        const aberto = !!abertos[k];
        return (
          <div key={k} className="bg-white/70 border border-amber-100 rounded-lg overflow-hidden">
            <button
              onClick={() => alternar(k)}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer"
            >
              <span className="text-xs font-semibold leading-snug">{a.titulo}</span>
              <span className="flex items-center gap-1.5 flex-shrink-0">
                <span className="text-xs font-mono font-bold">{a.total}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${aberto ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {aberto && (
              <ul className="px-3 pb-3 space-y-2 max-h-64 overflow-y-auto">
                {a.grupos.map(g => (
                  <li key={g.chave} className="text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium break-words">{g.chave}</span>
                      <span className="font-mono font-bold flex-shrink-0">{g.quantidade}</span>
                    </div>
                    {g.exemplos.length > 0 && (
                      <p className="text-[11px] text-amber-700/80 leading-snug">
                        ex.: {g.exemplos.join(', ')}{g.quantidade > g.exemplos.length ? '…' : ''}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}

      {/* Avisos da leitura da planilha: aba + tipo de mensagem */}
      {leitura.map((g, idx) => {
        const k = `lei-${idx}`;
        const aberto = !!abertos[k];
        return (
          <div key={k} className="bg-white/70 border border-amber-100 rounded-lg overflow-hidden">
            <button
              onClick={() => alternar(k)}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 text-left cursor-pointer"
            >
              <span className="text-xs leading-snug">
                <span className="font-semibold">[{g.aba}]</span> {g.titulo}
              </span>
              <span className="flex items-center gap-1.5 flex-shrink-0">
                <span className="text-xs font-mono font-bold">{g.total}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${aberto ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {aberto && (
              <ul className="px-3 pb-3 space-y-0.5 max-h-64 overflow-y-auto">
                {g.itens.map((it, i) => (
                  <li key={i} className="text-xs">
                    linha {it.linha}{it.nome ? ` — ${it.nome}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}

      {/* Outros avisos em texto */}
      {listaOutros.length > 0 && (
        <ul className="list-disc list-inside space-y-0.5 text-xs">
          {listaOutros.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      )}
    </div>
  );
}
