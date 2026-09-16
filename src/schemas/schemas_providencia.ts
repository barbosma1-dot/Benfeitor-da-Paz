/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Schemas Zod para os dados de Grupos, Membros e Lançamento CB da Planilha
 * da Providência.
 *
 * Dois conjuntos de schemas, propositalmente separados:
 *  - `*DBSchema`  — o formato como o registro existe no Supabase, espelhando
 *    as interfaces `Grupo`, `MembroObra`, `LancamentoCB` de `src/types.ts`
 *    (usado para validar dados QUE VÊM do banco antes de confiar neles no
 *    frontend/backend).
 *  - `Import*RowSchema` — o formato intermediário produzido pelo parser do
 *    Excel (`src/utils/Excel/providencia.ts`, interfaces `ImportGrupoRow` /
 *    `ImportMembroRow` / `ImportLancamentoRow`), antes do upsert no banco
 *    (usado para validar dados QUE VÊM do Excel).
 *
 * Os dois não são o mesmo shape (o de importação não tem `id`/`missao_id`,
 * por exemplo — esses são atribuídos pelo banco), por isso não são
 * derivados um do outro.
 */
import { z } from 'zod';

// ============================================================================
// Formato do banco (Supabase) — espelha src/types.ts
// ============================================================================

const dataISOouVazio = z.string().optional();

export const GrupoDBSchema = z.object({
  id: z.string(),
  missao_id: z.string(),
  nome: z.string().min(1),
  tipo: z.string().optional(),
  cev_irradiacao: z.string().optional(),
  formador_pastor_nome: z.string().optional(),
  data_inicio: dataISOouVazio,
  data_encerramento: dataISOouVazio,
  grupo_difusao: z.boolean(),
  criado_em: z.string().optional()
});
export type GrupoDB = z.infer<typeof GrupoDBSchema>;

export const SituacaoMembroSchema = z.enum(['ativo', 'inativo']);

export const MembroObraDBSchema = z.object({
  id: z.string(),
  nome: z.string().min(1),
  ref_externo_id: z.string().optional(),
  telefone: z.string().optional(),
  email: z.string().optional(),
  data_sincronizacao: z.string(),

  cv: z.string().optional(),
  data_nascimento: dataISOouVazio,
  data_entrada: dataISOouVazio,
  data_saida: dataISOouVazio,
  grupo_id: z.string().optional(),
  tipo_membro: z.string().optional(),
  centro_evangelizacao: z.string().optional(),
  situacao: SituacaoMembroSchema,

  is_formador_comunitario: z.boolean(),
  is_formador_assistente: z.boolean(),
  is_formador_pessoal: z.boolean(),
  is_pastor_grupo: z.boolean(),
  is_nucleo_grupo: z.boolean(),
  is_acompanhador_vocacional: z.boolean(),
  is_vocacionado: z.boolean(),
  grupo_difusao: z.boolean().optional()
});
export type MembroObraDB = z.infer<typeof MembroObraDBSchema>;

export const LancamentoCBDBSchema = z.object({
  id: z.string(),
  missao_id: z.string(),
  membro_id: z.string().optional(),
  membro_nome_bruto: z.string().optional(),
  data_recebimento: dataISOouVazio,
  disponivel: z.string().optional(),
  valor_10: z.number(),
  valor_5: z.number(),
  observacao: z.string().optional(),
  mensagem_enviada: z.boolean(),
  data_ultimo_envio: z.string().optional(),
  created_at: z.string().optional()
});
export type LancamentoCBDB = z.infer<typeof LancamentoCBDBSchema>;

// ============================================================================
// Formato intermediário do Excel — espelha src/utils/Excel/providencia.ts
// ============================================================================

export const ImportGrupoRowSchema = z.object({
  nome: z.string().min(1, 'Nome do grupo é obrigatório'),
  tipo: z.string().optional(),
  cev_irradiacao: z.string().optional(),
  formador_pastor_nome: z.string().optional(),
  data_inicio: dataISOouVazio,
  data_encerramento: dataISOouVazio,
  grupo_difusao: z.boolean()
});
export type ImportGrupoRowParsed = z.infer<typeof ImportGrupoRowSchema>;

export const ImportMembroRowSchema = z.object({
  ref_externo_id: z.string().optional(),
  nome: z.string().min(1, 'Nome do membro é obrigatório'),
  cv: z.string().optional(),
  data_nascimento: dataISOouVazio,
  telefone: z.string().optional(),
  email: z.string().optional(),
  data_entrada: dataISOouVazio,
  grupo_nome: z.string().optional(),
  tipo_membro: z.string().optional(),
  is_formador_comunitario: z.boolean(),
  is_formador_assistente: z.boolean(),
  is_formador_pessoal: z.boolean(),
  is_pastor_grupo: z.boolean(),
  is_nucleo_grupo: z.boolean(),
  is_acompanhador_vocacional: z.boolean(),
  is_vocacionado: z.boolean(),
  data_saida: dataISOouVazio,
  situacao: SituacaoMembroSchema,
  centro_evangelizacao: z.string().optional(),
  grupo_difusao: z.boolean().optional()
});
export type ImportMembroRowParsed = z.infer<typeof ImportMembroRowSchema>;

export const ImportLancamentoRowSchema = z.object({
  membro_ref_externo_id: z.string().optional(),
  membro_nome_bruto: z.string().optional(),
  data_recebimento: dataISOouVazio,
  disponivel: z.string().optional(),
  valor_10: z.number(),
  valor_5: z.number(),
  observacao: z.string().optional(),
  mensagem_enviada: z.boolean(),
  data_ultimo_envio: dataISOouVazio
});
export type ImportLancamentoRowParsed = z.infer<typeof ImportLancamentoRowSchema>;

export const ImportProvidenciaPayloadSchema = z.object({
  grupos: z.array(ImportGrupoRowSchema),
  membros: z.array(ImportMembroRowSchema),
  lancamentos: z.array(ImportLancamentoRowSchema)
});
export type ImportProvidenciaPayloadParsed = z.infer<typeof ImportProvidenciaPayloadSchema>;

// ============================================================================
// Helpers de validação em lote — usados tanto no parser do Excel (browser)
// quanto na rota de importação (backend), para não duplicar a lógica de
// "validar e transformar erro do Zod em aviso legível".
// ============================================================================

export interface ValidationIssue {
  linha: number; // índice 0-based dentro do array validado
  mensagem: string;
}

/** Valida um array de itens já parseados contra um schema Zod. Não descarta
 * itens inválidos — quem chama decide o que fazer (ex.: gerar um aviso mas
 * manter a linha, já que o restante do dado costuma ser aproveitável). */
export function validarLote<T>(
  schema: z.ZodType<T>,
  itens: unknown[]
): { validos: T[]; issues: ValidationIssue[] } {
  const validos: T[] = [];
  const issues: ValidationIssue[] = [];
  itens.forEach((item, idx) => {
    const resultado = schema.safeParse(item);
    if (resultado.success) {
      validos.push(resultado.data);
    } else {
      const mensagem = resultado.error.issues
        .map(i => `${i.path.join('.') || '(raiz)'}: ${i.message}`)
        .join('; ');
      issues.push({ linha: idx, mensagem });
      // Mesmo inválido, repassamos o dado original (melhor-esforço) — o
      // Zod aqui funciona como rede de segurança/observabilidade, não como
      // portão que bloqueia a importação por um campo secundário malformado.
      validos.push(item as T);
    }
  });
  return { validos, issues };
}
