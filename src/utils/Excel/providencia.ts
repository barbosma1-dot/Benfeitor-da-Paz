/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Serviço de importação/exportação da "Planilha da Providência".
 *
 * Arquitetura pensada para múltiplos modelos de planilha no futuro:
 * cada modelo implementa `PlanilhaModel<TImportPayload>` e é registrado em
 * `PLANILHA_MODELS`. Hoje só existe o modelo `providencia`.
 *
 * Este módulo faz só a LEITURA/ESCRITA do .xlsx no navegador. A gravação no
 * banco acontece no backend, via POST /api/importar-providencia (ver
 * functions/api/[[path]].ts), que recebe o payload já estruturado por
 * `parseProvidenciaWorkbook` e faz o upsert em lote (grupos -> membros ->
 * lançamentos CB -> benfeitores -> benfeitorias).
 */
import * as XLSX from 'xlsx';
import type { AvisoAgrupado } from '../avisosImportacao';
import {
  ImportGrupoRowSchema, ImportMembroRowSchema, ImportLancamentoRowSchema,
  ImportBenfeitorRowSchema, ImportBenfeitoriaRowSchema
} from '../../schemas/schemas_providencia';

// ============================================================================
// Tipos
// ============================================================================

export interface ImportGrupoRow {
  nome: string;
  tipo?: string;
  cev_irradiacao?: string;
  formador_pastor_nome?: string;
  data_inicio?: string;
  data_encerramento?: string;
  grupo_difusao: boolean;
}

export interface ImportMembroRow {
  ref_externo_id?: string;
  nome: string;
  cv?: string;
  data_nascimento?: string;
  telefone?: string;
  email?: string;
  data_entrada?: string;
  grupo_nome?: string; // resolvido para grupo_id no backend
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
  // "GRUPO DE DIFUSÃO" por MEMBRO (aba Cadastro de Membros) — distinto do
  // campo de mesmo nome em Cadastro de Grupos. Exclui o membro da contagem
  // QTD do Resumo quando SIM.
  grupo_difusao?: boolean;
}

export interface ImportLancamentoRow {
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

// Aba "Cadastro dos Benfeitores" (Benfeitor da Paz)
export interface ImportBenfeitorRow {
  ref_externo_id?: string;
  nome: string;
  apelido?: string;
  sexo?: string; // normalizado: 'Feminino' | 'Masculino'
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

// Aba "Lançamento Benfeitor" — cada linha vira uma benfeitoria do tipo Dinheiro
export interface ImportBenfeitoriaRow {
  benfeitor_ref_externo_id?: string;
  benfeitor_nome_bruto?: string;
  data?: string;
  disponivel?: string;
  valor: number;
  observacao?: string;
  confirmado_10: boolean; // coluna "SIM 10%"
}

export interface ImportProvidenciaPayload {
  grupos: ImportGrupoRow[];
  membros: ImportMembroRow[];
  lancamentos: ImportLancamentoRow[];
  benfeitores: ImportBenfeitorRow[];
  benfeitorias: ImportBenfeitoriaRow[];
}

export interface ImportWarning {
  aba: string;
  linha: number;
  mensagem: string;
}

export interface ImportParseResult {
  payload: ImportProvidenciaPayload;
  avisos: ImportWarning[];
}

// Relatório devolvido pelo backend após a gravação (ver rota importar-providencia)
export interface ImportBackendReport {
  grupos: number;
  membros: number;
  lancamentos: number;
  // Opcionais: um servidor antigo (ainda sem a importação de benfeitores)
  // simplesmente não devolve estes campos.
  benfeitores?: number;
  benfeitorias?: number; // só as NOVAS (as que já existiam não contam)
  benfeitorias_confirmadas?: number; // existentes que passaram a "SIM 10%"
  // Nome original do grupo guardado em membros_ano.grupo_nome (só quando o ano do cadastro foi informado)
  grupo_nome_ano?: { ano: number; atualizados: number; sem_cadastro_no_ano: number };
  /** Todos os avisos em texto compacto (uma linha por grupo). Clientes novos preferem os campos abaixo. */
  avisos: string[];
  /** Avisos repetidos agrupados por tipo e por grupo/nome, com contagem e exemplos. */
  avisos_agrupados?: AvisoAgrupado[];
  /** Avisos que não entram no agrupamento (ex.: benfeitores), em texto. */
  avisos_outros?: string[];
}

// ============================================================================
// Helpers de parsing (genéricos, reaproveitáveis por outros modelos)
// ============================================================================

function normalizeHeader(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove acentos
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/** Acha a linha de cabeçalho de uma aba procurando uma célula cujo texto
 * normalizado bate com `anchorText` nas primeiras `maxScanRows` linhas.
 * Retorna o índice da linha (0-based) ou -1 se não encontrar. */
function findHeaderRow(rows: any[][], anchorText: string, maxScanRows = 10): number {
  const anchor = normalizeHeader(anchorText);
  for (let r = 0; r < Math.min(maxScanRows, rows.length); r++) {
    const row = rows[r] || [];
    for (const cell of row) {
      if (normalizeHeader(cell) === anchor) return r;
    }
  }
  return -1;
}

/** Constrói um mapa NOME_DE_COLUNA_NORMALIZADO -> índice, a partir da linha de cabeçalho. */
function buildColumnMap(headerRow: any[]): Map<string, number> {
  const map = new Map<string, number>();
  headerRow.forEach((cell, idx) => {
    const key = normalizeHeader(cell);
    if (key && !map.has(key)) map.set(key, idx);
  });
  return map;
}

function col(row: any[], colMap: Map<string, number>, ...possibleNames: string[]): any {
  for (const name of possibleNames) {
    const idx = colMap.get(normalizeHeader(name));
    if (idx !== undefined) return row[idx];
  }
  return undefined;
}

function isRowEmpty(row: any[]): boolean {
  return !row || row.every(c => c === undefined || c === null || String(c).trim() === '');
}

/** Converte valor de célula (serial Excel, Date, ou string) para YYYY-MM-DD. */
function parseDateCell(value: any): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (value instanceof Date) {
    return value.toISOString().split('T')[0];
  }
  if (typeof value === 'number') {
    // Serial de data do Excel (epoch 1899-12-30)
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) return undefined;
    const y = parsed.y, m = String(parsed.m).padStart(2, '0'), d = String(parsed.d).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(value).trim();
  if (!str) return undefined;
  // dd/mm/yyyy
  const br = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (br) {
    const [, d, m, y] = br;
    const year = y.length === 2 ? `20${y}` : y;
    return `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  // já em ISO
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  return undefined;
}

/** Condensa os issues de uma validação numa frase curta, pra caber num aviso
 * de importação (a lista completa fica só no console, via `check.error`). */
function resumirIssuesZod(error: { issues: { path: string[]; message: string }[] }): string {
  return error.issues.map(i => `${i.path.join('.') || 'valor'} — ${i.message}`).join('; ');
}

/** Converte célula em texto. Telefones vêm do Excel como NÚMERO (ex.: 11966620440);
 * o banco e o schema esperam texto. Sem isso a importação gera um aviso por telefone. */
function parseTexto(value: any): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const s = typeof value === 'number' ? String(Math.trunc(value)) : String(value).trim();
  return s || undefined;
}

function parseSimNao(value: any): boolean {
  return normalizeHeader(value) === 'SIM';
}

function parseNumero(value: any): number {
  if (value === undefined || value === null || value === '') return 0;
  if (typeof value === 'number') return value;
  const n = Number(String(value).replace(/\./g, '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

/** Separa "287 - PADRE WEBER GALVANI PEREIRA" em { ref, nome }. */
function parseIdNome(value: any): { ref?: string; nome?: string } {
  const str = String(value ?? '').trim();
  if (!str) return {};
  const m = str.match(/^(\S+)\s*-\s*(.+)$/);
  if (m) return { ref: m[1].trim(), nome: m[2].trim() };
  return { nome: str };
}

function sheetToRows(workbook: XLSX.WorkBook, sheetName: string): any[][] {
  const ws = workbook.Sheets[sheetName];
  if (!ws) return [];
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }) as any[][];
}

// ============================================================================
// Importação
// ============================================================================

/** Cede o loop de eventos por um instante, para o navegador conseguir
 * repintar a tela entre uma etapa e outra do parsing (ver `onProgress`). */
function tick(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

export async function parseProvidenciaWorkbook(
  file: File | ArrayBuffer,
  /** Chamado antes de cada etapa da leitura, com um rótulo pronto para
   * exibir na UI (ex.: "Lendo Cadastro de Grupos..."). Opcional — quem não
   * precisar de progresso granular pode ignorar este parâmetro. */
  onProgress?: (etapa: string) => void
): Promise<ImportParseResult> {
  onProgress?.('Abrindo arquivo...');
  await tick(); // deixa o navegador pintar o spinner antes do parse pesado abaixo
  const buffer = file instanceof File ? await file.arrayBuffer() : file;
  // IMPORTANTE: restringe a leitura às 5 abas realmente usadas por este
  // importador. A "Planilha da Providência" tem ~19 abas no total, várias
  // delas enormes só por causa de fórmulas de relatório/validação (ex.:
  // "Relatório 1 - SIMNÃO" vai até a linha 5265). Sem o filtro `sheets`, o
  // SheetJS processa as 19 abas inteiras de forma síncrona antes de devolver
  // o controle ao navegador — em um arquivo de vários MB isso trava a aba
  // por tempo suficiente para o Chrome mostrar "Página não está respondendo".
  // Com o filtro, as demais abas nem chegam a ser parseadas.
  const ABAS_NECESSARIAS = [
    'Cadastro de Grupos', 'Cadastro de Membros', 'Lançamento CB',
    'Cadastro dos Benfeitores', 'Lançamento Benfeitor'
  ];
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true, sheets: ABAS_NECESSARIAS });

  const avisos: ImportWarning[] = [];

  onProgress?.('Lendo Cadastro de Grupos...');
  await tick();
  const grupos = parseGrupos(workbook, avisos);

  onProgress?.('Lendo Cadastro de Membros...');
  await tick();
  const membros = parseMembros(workbook, avisos);

  onProgress?.('Lendo Lançamento CB...');
  await tick();
  const lancamentos = parseLancamentos(workbook, avisos);

  onProgress?.('Lendo Cadastro dos Benfeitores...');
  await tick();
  const benfeitores = parseBenfeitores(workbook, avisos);

  onProgress?.('Lendo Lançamento Benfeitor...');
  await tick();
  const benfeitorias = parseBenfeitorias(workbook, avisos);

  onProgress?.(
    `Leitura concluída: ${grupos.length} grupos, ${membros.length} membros, ${lancamentos.length} lançamentos CB, ` +
    `${benfeitores.length} benfeitores, ${benfeitorias.length} lançamentos de benfeitores.`
  );

  return { payload: { grupos, membros, lancamentos, benfeitores, benfeitorias }, avisos };
}

function parseGrupos(workbook: XLSX.WorkBook, avisos: ImportWarning[]): ImportGrupoRow[] {
  const ABA = 'Cadastro de Grupos';
  const rows = sheetToRows(workbook, ABA);
  if (rows.length === 0) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Aba não encontrada no arquivo.' });
    return [];
  }
  const headerIdx = findHeaderRow(rows, 'NOME DO GRUPO/CÉLULA');
  if (headerIdx === -1) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Cabeçalho não encontrado (esperava coluna "NOME DO GRUPO/CÉLULA").' });
    return [];
  }
  const colMap = buildColumnMap(rows[headerIdx]);
  const resultado: ImportGrupoRow[] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (isRowEmpty(row)) continue;
    const nome = col(row, colMap, 'NOME DO GRUPO/CÉLULA');
    if (!nome || !String(nome).trim()) continue;

    const item: ImportGrupoRow = {
      nome: String(nome).trim(),
      tipo: col(row, colMap, 'TIPO DA CÉLULA/ GRUPO', 'TIPO DA CÉLULA/GRUPO') || undefined,
      cev_irradiacao: col(row, colMap, 'CEV/ IRRADIAÇÃO', 'CEV/IRRADIAÇÃO') || undefined,
      formador_pastor_nome: col(row, colMap, 'FORMADOR COMUNITÁRIO/ PASTOR', 'FORMADOR COMUNITÁRIO/PASTOR') || undefined,
      data_inicio: parseDateCell(col(row, colMap, 'DATA DE INÍCIO')),
      data_encerramento: parseDateCell(col(row, colMap, 'DATA DE ENCERRAMENTO')),
      grupo_difusao: parseSimNao(col(row, colMap, 'GRUPO DE DIFUSÃO'))
    };
    const check = ImportGrupoRowSchema.safeParse(item);
    if (check.success === false) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Dado fora do esperado: ${resumirIssuesZod(check.error)}` });
    }
    resultado.push(item);
  }
  return resultado;
}

function parseMembros(workbook: XLSX.WorkBook, avisos: ImportWarning[]): ImportMembroRow[] {
  const ABA = 'Cadastro de Membros';
  const rows = sheetToRows(workbook, ABA);
  if (rows.length === 0) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Aba não encontrada no arquivo.' });
    return [];
  }
  const headerIdx = findHeaderRow(rows, 'NOME COMPLETO');
  if (headerIdx === -1) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Cabeçalho não encontrado (esperava coluna "NOME COMPLETO").' });
    return [];
  }
  const colMap = buildColumnMap(rows[headerIdx]);
  const resultado: ImportMembroRow[] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (isRowEmpty(row)) continue;
    const nome = col(row, colMap, 'NOME COMPLETO');
    if (!nome || !String(nome).trim()) continue;

    const idBruto = col(row, colMap, 'ID');
    const situacaoTexto = normalizeHeader(col(row, colMap, 'SITUAÇÃO'));

    const item: ImportMembroRow = {
      ref_externo_id: idBruto !== undefined && idBruto !== null && idBruto !== '' ? String(idBruto).trim() : undefined,
      nome: String(nome).trim(),
      cv: col(row, colMap, 'CV') || undefined,
      data_nascimento: parseDateCell(col(row, colMap, 'DATA DE NASCIMENTO')),
      telefone: parseTexto(col(row, colMap, 'WHATSAPP\n(com ddd, sem traços)', 'WHATSAPP')),
      email: parseTexto(col(row, colMap, 'EMAIL')),
      data_entrada: parseDateCell(col(row, colMap, 'DATA DE ENTRADA')),
      grupo_nome: col(row, colMap, 'CÉLULA/ GRUPO', 'CÉLULA/GRUPO') || undefined,
      tipo_membro: col(row, colMap, 'TIPO DE MEMBRO') || undefined,
      is_formador_comunitario: parseSimNao(col(row, colMap, 'FORMADOR COMUNITÁRIO')),
      is_formador_assistente: parseSimNao(col(row, colMap, 'FORMADOR ASSISTENTE')),
      is_formador_pessoal: parseSimNao(col(row, colMap, 'FORMADOR PESSOAL')),
      is_pastor_grupo: parseSimNao(col(row, colMap, 'PASTOR DE GRUPO')),
      is_nucleo_grupo: parseSimNao(col(row, colMap, 'NÚCLEO DE GRUPO')),
      is_acompanhador_vocacional: parseSimNao(col(row, colMap, 'ACOMPANHADOR VOCACIONAL')),
      is_vocacionado: parseSimNao(col(row, colMap, 'VOCACIONADO')),
      data_saida: parseDateCell(col(row, colMap, 'DATA DE SAÍDA')),
      situacao: situacaoTexto === 'INATIVO' ? 'inativo' : 'ativo',
      centro_evangelizacao: col(row, colMap, 'CENTRO DE EVANGELIZAÇÃO') || undefined,
      grupo_difusao: parseSimNao(col(row, colMap, 'GRUPO DE DIFUSÃO'))
    };
    const check = ImportMembroRowSchema.safeParse(item);
    if (check.success === false) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Dado fora do esperado: ${resumirIssuesZod(check.error)}` });
    }
    resultado.push(item);
  }
  return resultado;
}

function parseLancamentos(workbook: XLSX.WorkBook, avisos: ImportWarning[]): ImportLancamentoRow[] {
  const ABA = 'Lançamento CB';
  const rows = sheetToRows(workbook, ABA);
  if (rows.length === 0) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Aba não encontrada no arquivo.' });
    return [];
  }
  const headerIdx = findHeaderRow(rows, 'ID - NOME');
  if (headerIdx === -1) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Cabeçalho não encontrado (esperava coluna "ID - NOME").' });
    return [];
  }
  const colMap = buildColumnMap(rows[headerIdx]);
  const resultado: ImportLancamentoRow[] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (isRowEmpty(row)) continue;
    const idNomeRaw = col(row, colMap, 'ID - NOME');
    if (!idNomeRaw || !String(idNomeRaw).trim()) continue;

    const { ref, nome } = parseIdNome(idNomeRaw);
    const valor10 = parseNumero(col(row, colMap, 'VALOR 10%'));
    const valor5 = parseNumero(col(row, colMap, 'VALOR 5%'));

    if (valor10 === 0 && valor5 === 0) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Lançamento de "${nome || ref}" com VALOR 10% e VALOR 5% zerados — verifique se a linha está correta.` });
    }

    const item: ImportLancamentoRow = {
      membro_ref_externo_id: ref,
      membro_nome_bruto: nome,
      data_recebimento: parseDateCell(col(row, colMap, 'DATA DE RECEBIMENTO')),
      disponivel: col(row, colMap, 'DISPONÍVEL') || undefined,
      valor_10: valor10,
      valor_5: valor5,
      observacao: col(row, colMap, 'OBSERVAÇÃO') || undefined,
      // Estes dois campos mapeiam para o gap situacao/mensagem_enviada — mesmo
      // marcados "[automático]" na planilha original, são os únicos dados
      // reais de envio de WhatsApp que existem, então importamos.
      mensagem_enviada: parseSimNao(col(row, colMap, 'MENSAGEM ENVIADA')),
      data_ultimo_envio: parseDateCell(col(row, colMap, 'DATA DO ÚLTIMO ENVIO DA MENSAGEM'))
    };
    const check = ImportLancamentoRowSchema.safeParse(item);
    if (check.success === false) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Dado fora do esperado: ${resumirIssuesZod(check.error)}` });
    }
    resultado.push(item);
  }
  return resultado;
}

/** Colapsa espaços repetidos/pontas ("Rafael  Dos Santos " -> "Rafael Dos Santos"). */
function limparNome(value: any): string | undefined {
  const t = parseTexto(value);
  if (!t) return undefined;
  const limpo = t.replace(/\s+/g, ' ').trim();
  return limpo || undefined;
}

/** A planilha tem variações como "Feminino " (com espaço) e "feminino". */
function parseSexo(value: any): string | undefined {
  const t = parseTexto(value);
  if (!t) return undefined;
  const k = t.trim().toLowerCase();
  if (k.startsWith('fem')) return 'Feminino';
  if (k.startsWith('masc')) return 'Masculino';
  return t.trim();
}

function parseBenfeitores(workbook: XLSX.WorkBook, avisos: ImportWarning[]): ImportBenfeitorRow[] {
  const ABA = 'Cadastro dos Benfeitores';
  const rows = sheetToRows(workbook, ABA);
  if (rows.length === 0) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Aba não encontrada no arquivo.' });
    return [];
  }
  const headerIdx = findHeaderRow(rows, 'NOME COMPLETO');
  if (headerIdx === -1) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Cabeçalho não encontrado (esperava coluna "NOME COMPLETO").' });
    return [];
  }
  const colMap = buildColumnMap(rows[headerIdx]);
  const resultado: ImportBenfeitorRow[] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (isRowEmpty(row)) continue;
    // A aba vem com milhares de linhas só com o ID pré-numerado: sem nome, ignora.
    const nome = limparNome(col(row, colMap, 'NOME COMPLETO'));
    if (!nome) continue;

    const dataEntrada = parseDateCell(col(row, colMap, 'DATA DE ENTRADA'));
    const dataSaida = parseDateCell(col(row, colMap, 'DATA DE SAÍDA'));
    const situacaoTexto = normalizeHeader(col(row, colMap, 'SITUAÇÃO'));
    const inativo = situacaoTexto === 'INATIVO' || (!situacaoTexto && !!dataSaida);
    const ref = parseTexto(col(row, colMap, 'ID'));

    const item: ImportBenfeitorRow = {
      ref_externo_id: ref,
      nome,
      apelido: limparNome(col(row, colMap, 'APELIDO')),
      sexo: parseSexo(col(row, colMap, 'SEXO')),
      data_nascimento: parseDateCell(col(row, colMap, 'DATA DE NASCIMENTO')),
      cpf: parseTexto(col(row, colMap, 'CPF')),
      telefone: parseTexto(col(row, colMap, 'WHATSAPP\n(com ddd, sem traços)', 'WHATSAPP')),
      email: parseTexto(col(row, colMap, 'EMAIL')),
      endereco: parseTexto(col(row, colMap, 'ENDEREÇO')),
      centro_evangelizacao: parseTexto(col(row, colMap, 'CENTRO DE EVANGELIZAÇÃO')),
      data_entrada: dataEntrada,
      data_saida: dataSaida,
      situacao: inativo ? 'inativo' : 'ativo'
    };

    if (!dataEntrada) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Benfeitor "${nome}" (ID ${ref ?? '?'}) sem DATA DE ENTRADA — não entra na contagem "ativo no mês" do Resumo até você preencher.` });
    }
    const check = ImportBenfeitorRowSchema.safeParse(item);
    if (check.success === false) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Dado fora do esperado: ${resumirIssuesZod(check.error)}` });
    }
    resultado.push(item);
  }
  return resultado;
}

function parseBenfeitorias(workbook: XLSX.WorkBook, avisos: ImportWarning[]): ImportBenfeitoriaRow[] {
  const ABA = 'Lançamento Benfeitor';
  const rows = sheetToRows(workbook, ABA);
  if (rows.length === 0) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Aba não encontrada no arquivo.' });
    return [];
  }
  const headerIdx = findHeaderRow(rows, 'ID - NOME');
  if (headerIdx === -1) {
    avisos.push({ aba: ABA, linha: 0, mensagem: 'Cabeçalho não encontrado (esperava coluna "ID - NOME").' });
    return [];
  }
  const colMap = buildColumnMap(rows[headerIdx]);
  const resultado: ImportBenfeitoriaRow[] = [];

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    if (isRowEmpty(row)) continue;
    const idNomeRaw = col(row, colMap, 'ID - NOME');
    if (!idNomeRaw || !String(idNomeRaw).trim()) continue;

    const { ref, nome } = parseIdNome(idNomeRaw);
    const valor = parseNumero(col(row, colMap, 'VALOR'));
    const data = parseDateCell(col(row, colMap, 'DATA DE RECEBIMENTO'));

    if (!data) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Lançamento de "${nome || ref}" sem DATA DE RECEBIMENTO — será ignorado.` });
    } else if (valor <= 0) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Lançamento de "${nome || ref}" com VALOR zerado — será ignorado.` });
    }

    const item: ImportBenfeitoriaRow = {
      benfeitor_ref_externo_id: ref,
      benfeitor_nome_bruto: nome ? nome.replace(/\s+/g, ' ').trim() : undefined,
      data,
      disponivel: parseTexto(col(row, colMap, 'DISPONÍVEL')),
      valor,
      observacao: parseTexto(col(row, colMap, 'OBSERVAÇÃO')),
      confirmado_10: parseSimNao(col(row, colMap, 'SIM 10%'))
    };
    const check = ImportBenfeitoriaRowSchema.safeParse(item);
    if (check.success === false) {
      avisos.push({ aba: ABA, linha: r + 1, mensagem: `Dado fora do esperado: ${resumirIssuesZod(check.error)}` });
    }
    resultado.push(item);
  }
  return resultado;
}

// ============================================================================
// Exportação
// ============================================================================

export interface ExportGrupo {
  nome: string; tipo?: string; cev_irradiacao?: string; formador_pastor_nome?: string;
  data_inicio?: string; data_encerramento?: string; grupo_difusao: boolean;
}
export interface ExportMembro {
  ref_externo_id?: string; nome: string; cv?: string; data_nascimento?: string;
  telefone?: string; email?: string; data_entrada?: string; grupo_nome?: string;
  tipo_membro?: string; is_formador_comunitario: boolean; is_formador_assistente: boolean;
  is_formador_pessoal: boolean; is_pastor_grupo: boolean; is_nucleo_grupo: boolean;
  is_acompanhador_vocacional: boolean; is_vocacionado: boolean; data_saida?: string;
  situacao: 'ativo' | 'inativo'; centro_evangelizacao?: string; formador_pastor_do_grupo?: string;
  grupo_difusao?: boolean;
}
export interface ExportLancamento {
  membro_nome?: string; membro_ref_externo_id?: string; data_recebimento?: string;
  disponivel?: string; valor_10: number; valor_5: number; observacao?: string;
  mensagem_enviada: boolean; data_ultimo_envio?: string; grupo_nome?: string; telefone?: string;
  /** Mês de referência (YYYY-MM-DD, dia 01). Ver calcularDataReferencia. */
  data_referencia?: string;
}
export interface ExportBenfeitor {
  id: string; nome: string; data_entrada?: string; data_saida?: string;
}
export interface ExportBenfeitoria {
  benfeitor_id: string; data?: string; valor?: number; confirmado_10?: boolean;
  /** Mês de referência (YYYY-MM-DD): competência, quando preenchida; senão a data. */
  data_referencia?: string;
}

function addDoubleHeaderSheet(
  wb: XLSX.WorkBook,
  sheetName: string,
  columns: { manual: boolean; header: string }[],
  dataRows: any[][]
) {
  const aoa: any[][] = [
    columns.map(c => (c.manual ? '[manual]' : '[automático]')),
    columns.map(c => c.header),
    ...dataRows
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
}

function mesAniversario(dataNascimento?: string): number | '' {
  if (!dataNascimento) return '';
  const d = new Date(dataNascimento + 'T00:00:00');
  return isNaN(d.getTime()) ? '' : d.getMonth() + 1;
}

// ============================================================================
// Motor do "Resumo" — recalcula do zero via join membro_id x lançamento,
// em vez de replicar as fórmulas da planilha original.
//
// A aba "Resumo" da Planilha da Providência real tem bugs de origem que
// tornam seus valores não confiáveis como referência:
//  1) as fórmulas de CAL/OBRA dependem da coluna I de "Lançamento CB", que
//     está com referência quebrada (#REF!, vazia em todas as linhas);
//  2) todas as fórmulas de soma apontam para um intervalo fixo de 227 linhas
//     ($6:$232), enquanto a aba real tem milhares de lançamentos;
//  3) as fórmulas de QTD de Formador/Pastor/Vocacionado comparam um número
//     de mês (1-12) com uma data via "<=", condição sempre verdadeira.
// Por isso este motor recalcula a partir do banco (todos os lançamentos,
// join correto por membro), em vez de tentar reproduzir esse comportamento.
//
// (VALOR PREVISTO/% REALIZAÇÃO, COMUNIDADE DE VIDA e BENFEITOR DA PAZ —
// este último vindo do domínio de Benfeitores/CRM, não de
// grupos/membros/lançamentos-CB — já implementados abaixo.)
// ============================================================================

const MESES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

/** Mesma normalização usada no backend (src/db/supabase_db.ts::normalizeRefId)
 * para casar "03" (Lançamento CB) com "3" (Cadastro de Membros). Duplicada
 * aqui de propósito — este módulo roda no navegador e é pensado para ficar
 * isolado (ver nota de arquitetura no topo do arquivo). */
function normalizeRefIdLocal(id: string | null | undefined): string | null {
  if (id === null || id === undefined) return null;
  const trimmed = String(id).trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) ? String(parseInt(trimmed, 10)) : trimmed.toLowerCase();
}

function membroAtivoNoMes(m: ExportMembro, fimDoMes: Date): boolean {
  if (!m.data_entrada) return false;
  const entrada = new Date(m.data_entrada + 'T00:00:00');
  if (isNaN(entrada.getTime()) || entrada > fimDoMes) return false;
  if (m.data_saida) {
    const saida = new Date(m.data_saida + 'T00:00:00');
    if (!isNaN(saida.getTime()) && saida <= fimDoMes) return false;
  }
  return true;
}

export interface ResumoSectionRow {
  mes: number; // 1-12
  qtd: number;
  qtdPartilhas: number;
  percPartilha: number;
  valorRealizado: number;
  /** Só preenchido nas 3 seções que têm VALOR PREVISTO na planilha original
   * (CAL-10%, CAL-5%, OBRA-10%) — vem de metas_providencia, digitado manualmente. */
  valorPrevisto?: number;
  percRealizacao?: number;
}
export interface ResumoSection {
  titulo: string;
  qtdLabel: string;
  rows: ResumoSectionRow[];
}

// ----------------------------------------------------------------------------
// "COMUNIDADE DE VIDA" — tabela de contagem por papel de liderança, dentro do
// subconjunto de membros com CV = "SIM". Estrutura diferente das seções
// 10%/5% acima (sem valor monetário, sem % de partilha); reproduz fielmente
// as fórmulas originais da aba Resumo (COUNTIFS por coluna V/X de entrada/
// saída, SEM excluir "grupo de difusão" — essa exclusão só existe nas seções
// de valor_10/valor_5, não aqui).
// ============================================================================

export interface ResumoComunidadeVidaRow {
  mes: number; // 1-12
  quantidadeCV: number;
  formadorComunitario: number;
  formadorAssistente: number;
  formadorPessoal: number;
  pastorGrupo: number;
  nucleoGrupo: number;
  acompanhadorVocacional: number;
}

const PAPEIS_COMUNIDADE_VIDA: { label: string; key: keyof Omit<ResumoComunidadeVidaRow, 'mes' | 'quantidadeCV'>; criterio: (m: ExportMembro) => boolean }[] = [
  { label: 'FORMADOR COMUNITÁRIO', key: 'formadorComunitario', criterio: m => m.is_formador_comunitario },
  { label: 'FORMADOR ASSISTENTE', key: 'formadorAssistente', criterio: m => m.is_formador_assistente },
  { label: 'FORMADOR PESSOAL', key: 'formadorPessoal', criterio: m => m.is_formador_pessoal },
  { label: 'PASTOR DE GRUPO', key: 'pastorGrupo', criterio: m => m.is_pastor_grupo },
  { label: 'NÚCLEO DE GRUPO', key: 'nucleoGrupo', criterio: m => m.is_nucleo_grupo },
  { label: 'ACOMPANHADOR VOCACIONAL', key: 'acompanhadorVocacional', criterio: m => m.is_acompanhador_vocacional }
];

function isCvSim(m: ExportMembro): boolean {
  return normalizeHeader(m.cv) === 'SIM';
}

export function computeComunidadeVidaSection(
  membros: ExportMembro[],
  ano: number
): ResumoComunidadeVidaRow[] {
  const rows: ResumoComunidadeVidaRow[] = [];
  for (let mes = 1; mes <= 12; mes++) {
    const fimDoMes = new Date(ano, mes, 0);
    const membrosCvAtivos = membros.filter(m => isCvSim(m) && membroAtivoNoMes(m, fimDoMes));

    const row: ResumoComunidadeVidaRow = {
      mes,
      quantidadeCV: membrosCvAtivos.length,
      formadorComunitario: 0, formadorAssistente: 0, formadorPessoal: 0,
      pastorGrupo: 0, nucleoGrupo: 0, acompanhadorVocacional: 0
    };
    for (const papel of PAPEIS_COMUNIDADE_VIDA) {
      row[papel.key] = membrosCvAtivos.filter(papel.criterio).length;
    }
    rows.push(row);
  }
  return rows;
}

// ----------------------------------------------------------------------------
// "BENFEITOR DA PAZ" — vem do domínio de Benfeitores/CRM (abas "Cadastro dos
// Benfeitores" e "Lançamento Benfeitor" na planilha original), não do
// domínio de grupos/membros/lançamentos-CB usado pelas demais seções.
// Mesma estrutura de coluna que CAL/OBRA (QTD, QTD DE PARTILHAS, % PARTILHA,
// VALOR PREVISTO, VALOR REALIZADO): reaproveita `ResumoSectionRow` e o
// mecanismo de Metas (chave `BENFEITOR-{mes}`), mas com uma janela de
// "ativo no mês" própria (data_entrada/data_saida do benfeitor) e
// "confirmação de recebimento" (coluna "SIM 10%" -> confirmado_10) em vez
// de elegibilidade por tipo_membro.
// ============================================================================

function benfeitorAtivoNoMes(b: ExportBenfeitor, fimDoMes: Date): boolean {
  if (!b.data_entrada) return false;
  const entrada = new Date(b.data_entrada + 'T00:00:00');
  if (isNaN(entrada.getTime()) || entrada > fimDoMes) return false;
  if (b.data_saida) {
    const saida = new Date(b.data_saida + 'T00:00:00');
    if (!isNaN(saida.getTime()) && saida <= fimDoMes) return false;
  }
  return true;
}

/** Critério de mês dos VALORES em R$ do Resumo: pela data em que a partilha foi recebida
 * ou pelo mês de referência (competência). Partilhas e % de fidelidade usam SEMPRE a referência. */
export type CriterioMes = 'data' | 'referencia';

const MESES_NOME: Record<string, number> = {
  janeiro: 1, fevereiro: 2, marco: 3, 'março': 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12
};

/** Mês de referência de um lançamento CB, em YYYY-MM-01:
 * 1) a competência, quando preenchida;
 * 2) senão, o "Ref.: <mês>" da observação. O ano só muda na virada do ano (diferença maior que 6 meses):
 *    pago em janeiro com "Ref. Dezembro" = ano anterior; pago em dezembro com "Ref. Janeiro" = ano seguinte.
 *    Adiantamentos comuns (pago em fevereiro com "Ref. Março") ficam no mesmo ano da data;
 * 3) senão, o mês da data de recebimento. Observações que não são mês ("Ref. Férias") usam a data. */
export function calcularDataReferencia(
  dataRecebimento?: string | null,
  competencia?: string | null,
  observacao?: string | null
): string | undefined {
  if (competencia && /^\d{4}-\d{2}/.test(competencia)) return competencia.slice(0, 7) + '-01';
  if (!dataRecebimento || !/^\d{4}-\d{2}/.test(dataRecebimento)) return undefined;
  const ano = Number(dataRecebimento.slice(0, 4));
  const mesData = Number(dataRecebimento.slice(5, 7));
  const m = /ref\.?\s*:?\s*(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)/i.exec(observacao || '');
  if (m) {
    const mesRef = MESES_NOME[m[1].toLowerCase()];
    if (mesRef) {
      const dif = mesRef - mesData;
      const anoRef = dif > 6 ? ano - 1 : dif < -6 ? ano + 1 : ano;
      return `${anoRef}-${String(mesRef).padStart(2, '0')}-01`;
    }
  }
  return dataRecebimento.slice(0, 7) + '-01';
}

function ehNoMes(dataStr: string | undefined | null, ano: number, mes: number): boolean {
  if (!dataStr || !/^\d{4}-\d{2}/.test(dataStr)) return false;
  return Number(dataStr.slice(0, 4)) === ano && Number(dataStr.slice(5, 7)) === mes;
}

export interface FidelidadeGrupoLinha {
  /** Nome do grupo no cadastro do ano; "Sem grupo" para quem não tem grupo. */
  grupo: string;
  semGrupo: boolean;
  /** Membros ativos no mês (base). */
  qtd: number;
  qtdPartilhas: number;
  percPartilha: number;
  /** Nomes de quem NÃO partilhou no mês, em ordem alfabética. */
  naoPartilharam: string[];
}

export interface FidelidadeGrupoResultado {
  total: { qtd: number; qtdPartilhas: number; percPartilha: number };
  /** Ordem alfabética; "Sem grupo" por último. Grupos sem membros ativos no mês não aparecem. */
  grupos: FidelidadeGrupoLinha[];
}

/** Fidelidade (% de partilha) por grupo em um mês.
 * - Base: membros ativos no mês, no grupo do ANO (membros_ano.grupo_nome), sem "grupo de difusão".
 * - Partilhou: tem ao menos um lançamento CB (10% ou 5%, valor > 0) cujo MÊS DE REFERÊNCIA é o mês
 *   pedido — nunca a data de recebimento (mesma regra do Resumo). */
export function computeFidelidadePorGrupo(
  membros: ExportMembro[],
  lancamentos: ExportLancamento[],
  ano: number,
  mes: number
): FidelidadeGrupoResultado {
  const fimDoMes = new Date(ano, mes, 0);

  const partilharam = new Set<string>();
  for (const l of lancamentos) {
    if (!l.data_recebimento) continue;
    const dRef = l.data_referencia || l.data_recebimento;
    if (!ehNoMes(dRef, ano, mes)) continue;
    if (!(l.valor_10 > 0) && !(l.valor_5 > 0)) continue;
    const ref = normalizeRefIdLocal(l.membro_ref_externo_id);
    if (ref) partilharam.add(ref);
  }

  const mapa = new Map<string, FidelidadeGrupoLinha>();
  let totalQtd = 0;
  let totalPart = 0;
  for (const m of membros) {
    if (m.grupo_difusao || !membroAtivoNoMes(m, fimDoMes)) continue;
    const nomeGrupo = (m.grupo_nome || '').replace(/\s+/g, ' ').trim();
    const semGrupo = !nomeGrupo || /^sem grupo$/i.test(nomeGrupo);
    const chave = semGrupo ? '' : nomeGrupo;
    let linha = mapa.get(chave);
    if (!linha) {
      linha = { grupo: semGrupo ? 'Sem grupo' : nomeGrupo, semGrupo, qtd: 0, qtdPartilhas: 0, percPartilha: 0, naoPartilharam: [] };
      mapa.set(chave, linha);
    }
    const ref = normalizeRefIdLocal(m.ref_externo_id);
    const partilhou = !!ref && partilharam.has(ref);
    linha.qtd++;
    totalQtd++;
    if (partilhou) { linha.qtdPartilhas++; totalPart++; } else { linha.naoPartilharam.push(m.nome); }
  }

  const grupos = Array.from(mapa.values());
  for (const g of grupos) {
    g.percPartilha = g.qtd > 0 ? g.qtdPartilhas / g.qtd : 0;
    g.naoPartilharam.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
  grupos.sort((a, b) => {
    if (a.semGrupo !== b.semGrupo) return a.semGrupo ? 1 : -1;
    return a.grupo.localeCompare(b.grupo, 'pt-BR');
  });

  return { total: { qtd: totalQtd, qtdPartilhas: totalPart, percPartilha: totalQtd > 0 ? totalPart / totalQtd : 0 }, grupos };
}

export function computeBenfeitorDaPazSection(
  benfeitores: ExportBenfeitor[],
  benfeitorias: ExportBenfeitoria[],
  ano: number,
  /** Meta mensal (VALOR PREVISTO), chave `BENFEITOR-${mes}` -> valor. */
  metas?: Record<string, number>,
  criterio: CriterioMes = 'data'
): ResumoSection {
  const rows: ResumoSectionRow[] = [];
  for (let mes = 1; mes <= 12; mes++) {
    const fimDoMes = new Date(ano, mes, 0);
    const qtd = benfeitores.filter(b => benfeitorAtivoNoMes(b, fimDoMes)).length;

    const partilhantes = new Set<string>();
    let valorRealizado = 0;
    for (const d of benfeitorias) {
      if (!d.confirmado_10 || !d.data) continue;
      const dRef = d.data_referencia || d.data;
      // Valor em R$: pelo critério escolhido. Partilhantes (fidelidade): sempre pela referência.
      if (ehNoMes(criterio === 'referencia' ? dRef : d.data, ano, mes)) valorRealizado += d.valor || 0;
      if (ehNoMes(dRef, ano, mes)) partilhantes.add(d.benfeitor_id);
    }

    const valorPrevisto = metas?.[`BENFEITOR-${mes}`];
    rows.push({
      mes,
      qtd,
      qtdPartilhas: partilhantes.size,
      percPartilha: qtd > 0 ? partilhantes.size / qtd : 0,
      valorRealizado,
      valorPrevisto: valorPrevisto ?? 0,
      percRealizacao: valorPrevisto ? valorRealizado / valorPrevisto : undefined
    });
  }
  return { titulo: 'BENFEITOR DA PAZ', qtdLabel: 'QTD BENFEITOR', rows };
}

type CampoValor = 'valor_10' | 'valor_5';
type MetaSecaoId = 'CAL_10' | 'CAL_5' | 'OBRA_10';
interface DefinicaoSecao {
  titulo: string;
  qtdLabel: string;
  criterio: (m: ExportMembro) => boolean;
  campo: CampoValor;
  /** Só as 3 seções com VALOR PREVISTO na planilha original têm isso. */
  metaId?: MetaSecaoId;
}

const SECOES_RESUMO: DefinicaoSecao[] = [
  { titulo: 'CAL - 10%', qtdLabel: 'QTD CAL', criterio: m => m.tipo_membro === 'Aliança', campo: 'valor_10', metaId: 'CAL_10' },
  { titulo: 'CAL - 5%', qtdLabel: 'QTD CAL', criterio: m => m.tipo_membro === 'Aliança', campo: 'valor_5', metaId: 'CAL_5' },
  { titulo: 'OBRA - 10%', qtdLabel: 'QTD OBRA', criterio: m => m.tipo_membro === 'Obra', campo: 'valor_10', metaId: 'OBRA_10' },
  { titulo: 'FORMADOR COMUNITÁRIO E FORMADOR ASSISTENTE - 10%', qtdLabel: 'QTD FC + FA', criterio: m => m.is_formador_comunitario || m.is_formador_assistente, campo: 'valor_10' },
  { titulo: 'FORMADOR COMUNITÁRIO E FORMADOR ASSISTENTE - 5%', qtdLabel: 'QTD FC + FA', criterio: m => m.is_formador_comunitario || m.is_formador_assistente, campo: 'valor_5' },
  { titulo: 'PASTOR E NÚCLEO DE GRUPO - 10%', qtdLabel: 'PASTOR E NÚCLEO', criterio: m => m.is_pastor_grupo || m.is_nucleo_grupo, campo: 'valor_10' },
  { titulo: 'PASTOR E NÚCLEO DE GRUPO - 5%', qtdLabel: 'PASTOR E NÚCLEO', criterio: m => m.is_pastor_grupo || m.is_nucleo_grupo, campo: 'valor_5' },
  { titulo: 'ACOMPANHADOR VOCACIONAL - 10%', qtdLabel: 'ACOMPANHADOR VOCACIONAL', criterio: m => m.is_acompanhador_vocacional, campo: 'valor_10' },
  { titulo: 'ACOMPANHADOR VOCACIONAL - 5%', qtdLabel: 'ACOMPANHADOR VOCACIONAL', criterio: m => m.is_acompanhador_vocacional, campo: 'valor_5' },
  { titulo: 'VOCACIONADO - 10%', qtdLabel: 'VOCACIONADOS', criterio: m => m.is_vocacionado, campo: 'valor_10' },
  { titulo: 'VOCACIONADO - 5%', qtdLabel: 'VOCACIONADOS', criterio: m => m.is_vocacionado, campo: 'valor_5' },
  { titulo: 'FORMADOR PESSOAL - 10%', qtdLabel: 'FORMADOR PESSOAL', criterio: m => m.is_formador_pessoal, campo: 'valor_10' },
  { titulo: 'FORMADOR PESSOAL - 5%', qtdLabel: 'FORMADOR PESSOAL', criterio: m => m.is_formador_pessoal, campo: 'valor_5' }
];

/** Deduz o ano predominante dos lançamentos (ano mais frequente em
 * data_recebimento); cai para o ano corrente se não houver nenhum. */
function deduzirAno(lancamentos: ExportLancamento[]): number {
  const contagem = new Map<number, number>();
  for (const l of lancamentos) {
    if (!l.data_recebimento) continue;
    const ano = Number(l.data_recebimento.slice(0, 4));
    if (!ano) continue;
    contagem.set(ano, (contagem.get(ano) || 0) + 1);
  }
  let melhor: number | undefined;
  let max = 0;
  for (const [ano, n] of contagem) {
    if (n > max) { max = n; melhor = ano; }
  }
  return melhor ?? new Date().getFullYear();
}

export function computeResumoSections(
  membros: ExportMembro[],
  lancamentos: ExportLancamento[],
  ano?: number,
  /** Metas mensais (VALOR PREVISTO), chave `${metaId}-${mes}` -> valor.
   * Usada pelas 4 seções que têm metaId (CAL-10%, CAL-5%, OBRA-10%, BENFEITOR). */
  metas?: Record<string, number>,
  /** Domínio de Benfeitores/CRM, para a seção "BENFEITOR DA PAZ" (opcional —
   * some do Resumo se omitido). */
  benfeitores?: ExportBenfeitor[],
  benfeitorias?: ExportBenfeitoria[],
  /** 'data' (padrão) ou 'referencia': só muda o mês dos VALORES em R$. Partilhas e % sempre pela referência. */
  criterio: CriterioMes = 'data'
): { ano: number; sections: ResumoSection[]; comunidadeVida: ResumoComunidadeVidaRow[] } {
  const anoResolvido = ano ?? deduzirAno(lancamentos);

  const sections = SECOES_RESUMO.map(sec => {
    const rows: ResumoSectionRow[] = [];
    for (let mes = 1; mes <= 12; mes++) {
      const fimDoMes = new Date(anoResolvido, mes, 0); // último dia do mês
      const membrosElegiveis = membros.filter(m => sec.criterio(m) && !m.grupo_difusao && membroAtivoNoMes(m, fimDoMes));
      const refsElegiveis = new Set(
        membrosElegiveis.map(m => normalizeRefIdLocal(m.ref_externo_id)).filter((x): x is string => !!x)
      );

      const partilhantes = new Set<string>();
      let valorRealizado = 0;
      for (const l of lancamentos) {
        if (!l.data_recebimento) continue;
        const dRef = l.data_referencia || l.data_recebimento;
        const contaValor = ehNoMes(criterio === 'referencia' ? dRef : l.data_recebimento, anoResolvido, mes);
        const contaPartilha = ehNoMes(dRef, anoResolvido, mes);
        if (!contaValor && !contaPartilha) continue;
        const ref = normalizeRefIdLocal(l.membro_ref_externo_id);
        if (!ref || !refsElegiveis.has(ref)) continue;
        const valor = l[sec.campo];
        if (!valor) continue;
        if (contaValor) valorRealizado += valor;
        if (contaPartilha) partilhantes.add(ref);
      }

      const qtd = membrosElegiveis.length;
      const valorPrevisto = sec.metaId ? metas?.[`${sec.metaId}-${mes}`] : undefined;
      rows.push({
        mes,
        qtd,
        qtdPartilhas: partilhantes.size,
        percPartilha: qtd > 0 ? partilhantes.size / qtd : 0,
        valorRealizado,
        ...(sec.metaId ? {
          valorPrevisto: valorPrevisto ?? 0,
          percRealizacao: valorPrevisto ? valorRealizado / valorPrevisto : undefined
        } : {})
      });
    }
    return { titulo: sec.titulo, qtdLabel: sec.qtdLabel, rows };
  });

  if (benfeitores && benfeitorias) {
    const benfeitorSection = computeBenfeitorDaPazSection(benfeitores, benfeitorias, anoResolvido, metas, criterio);
    // Posição certa do Resumo: logo depois de OBRA-10% (índice 2 em SECOES_RESUMO).
    const posicaoObra10 = SECOES_RESUMO.findIndex(s => s.metaId === 'OBRA_10');
    sections.splice(posicaoObra10 + 1, 0, benfeitorSection);
  }

  const comunidadeVida = computeComunidadeVidaSection(membros, anoResolvido);

  return { ano: anoResolvido, sections, comunidadeVida };
}

function resumoSectionsToAoa(ano: number, sections: ResumoSection[], comunidadeVida: ResumoComunidadeVidaRow[]): any[][] {
  const aoa: any[][] = [
    ['RESUMO DO SETOR DA PROVIDÊNCIA'],
    [],
    ['ANO:', ano]
  ];
  for (const sec of sections) {
    const temMeta = sec.rows.some(r => r.valorPrevisto !== undefined);
    aoa.push([]);
    aoa.push([sec.titulo]);
    aoa.push(temMeta
      ? ['MÊS', sec.qtdLabel, 'QTD DE PARTILHAS', '% PARTILHA', 'VALOR PREVISTO', 'VALOR REALIZADO', '% REALIZAÇÃO']
      : ['MÊS', sec.qtdLabel, 'QTD DE PARTILHAS', '% PARTILHA', 'VALOR REALIZADO']);
    for (const row of sec.rows) {
      aoa.push(temMeta
        ? [MESES_PT[row.mes - 1], row.qtd, row.qtdPartilhas, row.percPartilha, row.valorPrevisto, row.valorRealizado, row.percRealizacao ?? '']
        : [MESES_PT[row.mes - 1], row.qtd, row.qtdPartilhas, row.percPartilha, row.valorRealizado]);
    }
  }

  aoa.push([]);
  aoa.push(['COMUNIDADE DE VIDA']);
  aoa.push(['MÊS', 'QUANTIDADE CV', 'FORMADOR COMUNITÁRIO', 'FORMADOR ASSISTENTE', 'FORMADOR PESSOAL', 'PASTOR DE GRUPO', 'NÚCLEO DE GRUPO', 'ACOMPANHADOR VOCACIONAL']);
  for (const row of comunidadeVida) {
    aoa.push([
      MESES_PT[row.mes - 1], row.quantidadeCV, row.formadorComunitario, row.formadorAssistente,
      row.formadorPessoal, row.pastorGrupo, row.nucleoGrupo, row.acompanhadorVocacional
    ]);
  }

  return aoa;
}

export function exportProvidenciaWorkbook(data: {
  grupos: ExportGrupo[];
  membros: ExportMembro[];
  lancamentos: ExportLancamento[];
  /** Ano de referência do Resumo. Se omitido, é deduzido do ano mais
   * frequente em `lancamentos[].data_recebimento` (fallback: ano corrente). */
  ano?: number;
  /** Metas mensais (VALOR PREVISTO), chave `${metaId}-${mes}` -> valor. */
  metas?: Record<string, number>;
  /** Domínio de Benfeitores/CRM, para a seção "BENFEITOR DA PAZ" no Resumo.
   * Se omitido (ex.: rotas indisponíveis), a seção some do Resumo em vez de
   * quebrar a exportação. */
  benfeitores?: ExportBenfeitor[];
  benfeitorias?: ExportBenfeitoria[];
}): Blob {
  const wb = XLSX.utils.book_new();

  // --- Cadastro de Grupos ---
  addDoubleHeaderSheet(wb, 'Cadastro de Grupos', [
    { manual: true, header: 'NOME DO GRUPO/CÉLULA' },
    { manual: true, header: 'TIPO DA CÉLULA/ GRUPO' },
    { manual: true, header: 'CEV/ IRRADIAÇÃO' },
    { manual: true, header: 'FORMADOR COMUNITÁRIO/ PASTOR' },
    { manual: true, header: 'DATA DE INÍCIO' },
    { manual: true, header: 'DATA DE ENCERRAMENTO' },
    { manual: false, header: 'SITUAÇÃO' },
    { manual: true, header: 'GRUPO DE DIFUSÃO' }
  ], data.grupos.map(g => [
    g.nome, g.tipo || '', g.cev_irradiacao || '', g.formador_pastor_nome || '',
    g.data_inicio || '', g.data_encerramento || '',
    g.data_encerramento ? 'Encerrado' : 'Ativo',
    g.grupo_difusao ? 'SIM' : 'NÃO'
  ]));

  // --- Cadastro de Membros ---
  addDoubleHeaderSheet(wb, 'Cadastro de Membros', [
    { manual: false, header: 'ID' }, { manual: true, header: 'NOME COMPLETO' },
    { manual: true, header: 'CV' }, { manual: true, header: 'DATA DE NASCIMENTO' },
    { manual: true, header: 'WHATSAPP\n(com ddd, sem traços)' }, { manual: true, header: 'EMAIL' },
    { manual: true, header: 'DATA DE ENTRADA' }, { manual: true, header: 'CÉLULA/ GRUPO' },
    { manual: true, header: 'TIPO DE MEMBRO' }, { manual: true, header: 'FORMADOR COMUNITÁRIO' },
    { manual: true, header: 'FORMADOR ASSISTENTE' }, { manual: true, header: 'FORMADOR PESSOAL' },
    { manual: true, header: 'PASTOR DE GRUPO' }, { manual: true, header: 'NÚCLEO DE GRUPO' },
    { manual: true, header: 'ACOMPANHADOR VOCACIONAL' }, { manual: true, header: 'VOCACIONADO' },
    { manual: true, header: 'DATA DE SAÍDA' }, { manual: false, header: 'SITUAÇÃO' },
    { manual: true, header: 'CENTRO DE EVANGELIZAÇÃO' },
    { manual: true, header: 'GRUPO DE DIFUSÃO' },
    { manual: false, header: 'FORMADOR COMUNITÁRIO/ \nPASTOR DE GRUPO' },
    { manual: false, header: 'MÊS ANIVERSÁRIO' }
  ], data.membros.map((m, i) => [
    m.ref_externo_id || i + 1, m.nome, m.cv || '', m.data_nascimento || '',
    m.telefone || '', m.email || '', m.data_entrada || '', m.grupo_nome || '',
    m.tipo_membro || '',
    m.is_formador_comunitario ? 'SIM' : '', m.is_formador_assistente ? 'SIM' : '',
    m.is_formador_pessoal ? 'SIM' : '', m.is_pastor_grupo ? 'SIM' : '',
    m.is_nucleo_grupo ? 'SIM' : '', m.is_acompanhador_vocacional ? 'SIM' : '',
    m.is_vocacionado ? 'SIM' : '',
    m.data_saida || '', m.situacao === 'inativo' ? 'Inativo' : 'Ativo',
    m.centro_evangelizacao || '', m.grupo_difusao ? 'SIM' : 'NÃO', m.formador_pastor_do_grupo || '',
    mesAniversario(m.data_nascimento)
  ]));

  // --- Lançamento CB ---
  addDoubleHeaderSheet(wb, 'Lançamento CB', [
    { manual: true, header: 'ID - NOME' }, { manual: true, header: 'DATA DE RECEBIMENTO' },
    { manual: true, header: 'DISPONÍVEL' }, { manual: true, header: 'VALOR 10%' },
    { manual: true, header: 'VALOR 5%' }, { manual: true, header: 'OBSERVAÇÃO' },
    { manual: false, header: 'CÉLULA/GRUPO' }, { manual: false, header: 'TELEFONE' },
    { manual: true, header: 'MENSAGEM ENVIADA' }, { manual: false, header: 'DATA DO ÚLTIMO ENVIO DA MENSAGEM' }
  ], data.lancamentos.map(l => [
    l.membro_ref_externo_id ? `${l.membro_ref_externo_id} - ${l.membro_nome || ''}` : (l.membro_nome || ''),
    l.data_recebimento || '', l.disponivel || '', l.valor_10, l.valor_5, l.observacao || '',
    l.grupo_nome || '', l.telefone || '',
    l.mensagem_enviada ? 'SIM' : 'NÃO', l.data_ultimo_envio || ''
  ]));

  // --- Resumo (motor completo — ver computeResumoSections acima) ---
  const { ano, sections, comunidadeVida } = computeResumoSections(
    data.membros, data.lancamentos, data.ano, data.metas, data.benfeitores, data.benfeitorias
  );
  const wsResumo = XLSX.utils.aoa_to_sheet(resumoSectionsToAoa(ano, sections, comunidadeVida));
  XLSX.utils.book_append_sheet(wb, wsResumo, 'Resumo');

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([wbout], { type: 'application/octet-stream' });
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ============================================================================
// Registro de modelos (para suportar novas planilhas no futuro)
// ============================================================================

export const PLANILHA_MODELS = {
  providencia: {
    id: 'providencia' as const,
    label: 'Planilha da Providência',
    parse: parseProvidenciaWorkbook,
    exportWorkbook: exportProvidenciaWorkbook
  }
};

export type PlanilhaModelId = keyof typeof PLANILHA_MODELS;
