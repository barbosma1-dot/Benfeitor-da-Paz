/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Validação dos dados de Grupos, Membros, Lançamento CB, Benfeitores e
 * Lançamento Benfeitor vindos do Excel.
 *
 * Implementação própria e leve (sem dependência externa), com a mesma forma de
 * uso do Zod: `Schema.safeParse(valor)` devolve `{ success, ... }`. Foi feita
 * assim para não exigir uma dependência nova (e um lockfile novo) no deploy.
 */

export interface ValidationIssueDetail {
  path: string[];
  message: string;
}
export interface ValidationError {
  issues: ValidationIssueDetail[];
}
export type SafeParseResult<T> =
  | { success: true; data: T }
  | { success: false; error: ValidationError };

export interface Schema<T> {
  safeParse(value: unknown): SafeParseResult<T>;
}

type FieldRule = 'string' | 'string?' | 'stringNonEmpty' | 'boolean' | 'number' | 'situacao';

function makeSchema<T>(shape: Record<string, FieldRule>, mensagens: Record<string, string> = {}): Schema<T> {
  return {
    safeParse(value: unknown): SafeParseResult<T> {
      const issues: ValidationIssueDetail[] = [];
      if (value === null || typeof value !== 'object' || Array.isArray(value)) {
        return { success: false, error: { issues: [{ path: [], message: 'Esperava um objeto' }] } };
      }
      const obj = value as Record<string, unknown>;
      for (const [campo, regra] of Object.entries(shape)) {
        const v = obj[campo];
        const ausente = v === undefined || v === null;
        switch (regra) {
          case 'stringNonEmpty':
            if (typeof v !== 'string' || v.trim() === '') {
              issues.push({ path: [campo], message: mensagens[campo] || 'Campo obrigatório' });
            }
            break;
          case 'string?':
            if (!ausente && typeof v !== 'string') issues.push({ path: [campo], message: 'Esperava texto' });
            break;
          case 'string':
            if (typeof v !== 'string') issues.push({ path: [campo], message: 'Esperava texto' });
            break;
          case 'boolean':
            if (typeof v !== 'boolean') issues.push({ path: [campo], message: 'Esperava verdadeiro/falso' });
            break;
          case 'number':
            if (typeof v !== 'number' || Number.isNaN(v)) issues.push({ path: [campo], message: 'Esperava número' });
            break;
          case 'situacao':
            if (v !== 'ativo' && v !== 'inativo') issues.push({ path: [campo], message: "Esperava 'ativo' ou 'inativo'" });
            break;
        }
      }
      return issues.length === 0
        ? { success: true, data: value as T }
        : { success: false, error: { issues } };
    }
  };
}

// ============================================================================
// Formato intermediário do Excel — espelha src/utils/Excel/providencia.ts
// ============================================================================

export interface ImportGrupoRowParsed {
  nome: string;
  tipo?: string;
  cev_irradiacao?: string;
  formador_pastor_nome?: string;
  data_inicio?: string;
  data_encerramento?: string;
  grupo_difusao: boolean;
}

export const ImportGrupoRowSchema = makeSchema<ImportGrupoRowParsed>({
  nome: 'stringNonEmpty',
  tipo: 'string?',
  cev_irradiacao: 'string?',
  formador_pastor_nome: 'string?',
  data_inicio: 'string?',
  data_encerramento: 'string?',
  grupo_difusao: 'boolean'
}, { nome: 'Nome do grupo é obrigatório' });

export interface ImportMembroRowParsed {
  ref_externo_id?: string;
  nome: string;
  cv?: string;
  data_nascimento?: string;
  telefone?: string;
  email?: string;
  data_entrada?: string;
  grupo_nome?: string;
  tipo_membro?: string;
  is_formador_comunitario: boolean;
  is_formador_assistente: boolean;
  is_formador_pessoal: boolean;
  is_pastor_grupo: boolean;
  is_nucleo_grupo: boolean;
  is_acompanhador_vocacional: boolean;
  is_vocacionado: boolean;
  data_saida?: string;
  situacao: 'ativo' | 'inativo';
  centro_evangelizacao?: string;
}

export const ImportMembroRowSchema = makeSchema<ImportMembroRowParsed>({
  ref_externo_id: 'string?',
  nome: 'stringNonEmpty',
  cv: 'string?',
  data_nascimento: 'string?',
  telefone: 'string?',
  email: 'string?',
  data_entrada: 'string?',
  grupo_nome: 'string?',
  tipo_membro: 'string?',
  is_formador_comunitario: 'boolean',
  is_formador_assistente: 'boolean',
  is_formador_pessoal: 'boolean',
  is_pastor_grupo: 'boolean',
  is_nucleo_grupo: 'boolean',
  is_acompanhador_vocacional: 'boolean',
  is_vocacionado: 'boolean',
  data_saida: 'string?',
  situacao: 'situacao',
  centro_evangelizacao: 'string?'
}, { nome: 'Nome do membro é obrigatório' });

export interface ImportLancamentoRowParsed {
  membro_ref_externo_id?: string;
  membro_nome_bruto?: string;
  data_recebimento?: string;
  disponivel?: string;
  valor_10: number;
  valor_5: number;
  observacao?: string;
  mensagem_enviada: boolean;
  data_ultimo_envio?: string;
}

export const ImportLancamentoRowSchema = makeSchema<ImportLancamentoRowParsed>({
  membro_ref_externo_id: 'string?',
  membro_nome_bruto: 'string?',
  data_recebimento: 'string?',
  disponivel: 'string?',
  valor_10: 'number',
  valor_5: 'number',
  observacao: 'string?',
  mensagem_enviada: 'boolean',
  data_ultimo_envio: 'string?'
});

export interface ImportBenfeitorRowParsed {
  ref_externo_id?: string;
  nome: string;
  apelido?: string;
  sexo?: string;
  data_nascimento?: string;
  cpf?: string;
  telefone?: string;
  email?: string;
  endereco?: string;
  centro_evangelizacao?: string;
  data_entrada?: string;
  data_saida?: string;
  situacao: 'ativo' | 'inativo';
}

export const ImportBenfeitorRowSchema = makeSchema<ImportBenfeitorRowParsed>({
  ref_externo_id: 'string?',
  nome: 'stringNonEmpty',
  apelido: 'string?',
  sexo: 'string?',
  data_nascimento: 'string?',
  cpf: 'string?',
  telefone: 'string?',
  email: 'string?',
  endereco: 'string?',
  centro_evangelizacao: 'string?',
  data_entrada: 'string?',
  data_saida: 'string?',
  situacao: 'situacao'
}, { nome: 'Nome do benfeitor é obrigatório' });

export interface ImportBenfeitoriaRowParsed {
  benfeitor_ref_externo_id?: string;
  benfeitor_nome_bruto?: string;
  data?: string;
  disponivel?: string;
  valor: number;
  observacao?: string;
  confirmado_10: boolean;
}

export const ImportBenfeitoriaRowSchema = makeSchema<ImportBenfeitoriaRowParsed>({
  benfeitor_ref_externo_id: 'string?',
  benfeitor_nome_bruto: 'string?',
  data: 'string?',
  disponivel: 'string?',
  valor: 'number',
  observacao: 'string?',
  confirmado_10: 'boolean'
});

// ============================================================================
// Validação em lote (usada pelo backend na rota de importação)
// ============================================================================

export interface ValidationIssue {
  linha: number; // índice 0-based dentro do array validado
  mensagem: string;
}

/** Valida um array contra um schema. Nunca descarta itens: os inválidos são
 * reportados em `issues` mas continuam em `validos` (melhor esforço). */
export function validarLote<T>(
  schema: Schema<T>,
  itens: unknown[]
): { validos: T[]; issues: ValidationIssue[] } {
  const validos: T[] = [];
  const issues: ValidationIssue[] = [];
  itens.forEach((item, idx) => {
    const r = schema.safeParse(item);
    if (r.success === false) {
      issues.push({
        linha: idx,
        mensagem: r.error.issues.map(i => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ')
      });
    }
    validos.push(item as T);
  });
  return { validos, issues };
}
