/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type StatusBenfeitor = 'ativo' | 'inativo';
export type CanalInteracao = 'ligacao' | 'presencial' | 'whatsapp' | 'outro';
export type TipoMensagem = 'aniversario' | 'oracao' | 'mensal_membro';
export type StatusNotificacao = 'pendente' | 'enviada' | 'ignorada';
export type StatusEnvio = 'enviado' | 'falhou' | 'pendente';

export interface Benfeitor {
  id: string;
  nome: string;
  foto_url?: string;
  telefone?: string;
  email?: string;
  endereco?: string;
  data_nascimento?: string; // YYYY-MM-DD
  data_cadastro: string; // ISO DateTime
  status: StatusBenfeitor;
  origem?: string;

  // Janela de vínculo para contagem "ativo no mês" na seção Benfeitor da Paz
  // do Resumo de Providência (mesmo padrão de MembroObra.data_entrada/data_saida).
  data_entrada?: string; // YYYY-MM-DD
  data_saida?: string; // YYYY-MM-DD
}

export interface TipoBenfeitoria {
  id: string;
  nome: string;
}

export interface Benfeitoria {
  id: string;
  benfeitor_id: string;
  tipo_id: string;
  valor?: number; // Usado quando tipo = Dinheiro
  descricao?: string;
  data: string; // YYYY-MM-DD

  // Coluna "SIM 10%" da planilha original: confirmação de recebimento,
  // usada pela seção Benfeitor da Paz do Resumo de Providência
  // (% PARTILHA / VALOR REALIZADO só contam doações confirmadas).
  confirmado_10?: boolean;
}

export interface Interacao {
  id: string;
  benfeitor_id: string;
  data: string; // ISO DateTime
  canal: CanalInteracao;
  resumo: string;
  transcricao_completa?: string;
  audio_url?: string;
}

export interface Oracao {
  id: string;
  benfeitor_id: string;
  conteudo: string;
  data: string; // YYYY-MM-DD
}

export interface MensagemPadrao {
  id: string;
  tipo: TipoMensagem;
  titulo: string;
  corpo: string; // suporta {{nome}}, {{data}}, {{conteudo}}
  ativo: boolean;
}

export type SituacaoMembro = 'ativo' | 'inativo';

export interface MembroObra {
  id: string;
  nome: string;
  ref_externo_id?: string;
  telefone?: string;
  email?: string;
  data_sincronizacao: string; // ISO DateTime

  // Campos da Planilha da Providência
  cv?: string;
  data_nascimento?: string; // YYYY-MM-DD
  data_entrada?: string; // YYYY-MM-DD
  data_saida?: string; // YYYY-MM-DD
  grupo_id?: string; // FK -> grupos.id
  tipo_membro?: string;
  centro_evangelizacao?: string;
  situacao: SituacaoMembro;

  is_formador_comunitario: boolean;
  is_formador_assistente: boolean;
  is_formador_pessoal: boolean;
  is_pastor_grupo: boolean;
  is_nucleo_grupo: boolean;
  is_acompanhador_vocacional: boolean;
  is_vocacionado: boolean;

  // Campo "GRUPO DE DIFUSÃO" da aba "Cadastro de Membros" — por MEMBRO,
  // distinto do campo de mesmo nome em "Cadastro de Grupos" (que é por
  // GRUPO, ver `Grupo.grupo_difusao`). Membros marcados aqui são excluídos
  // da contagem QTD do "Resumo" (ver computeResumoSections).
  grupo_difusao?: boolean;
}

export interface Grupo {
  id: string;
  missao_id: string;
  nome: string;
  tipo?: string;
  cev_irradiacao?: string;
  formador_pastor_nome?: string;
  data_inicio?: string; // YYYY-MM-DD
  data_encerramento?: string; // YYYY-MM-DD
  grupo_difusao: boolean;
  criado_em?: string; // ISO DateTime
}

export interface LancamentoCB {
  id: string;
  missao_id: string;
  membro_id?: string; // FK -> membros_obra.id, opcional (fallback abaixo)
  membro_nome_bruto?: string; // preenchido quando o membro não é localizado no banco
  data_recebimento?: string; // YYYY-MM-DD
  disponivel?: string;
  valor_10: number;
  valor_5: number;
  observacao?: string;
  mensagem_enviada: boolean;
  data_ultimo_envio?: string; // ISO DateTime
  created_at?: string; // ISO DateTime
}

export interface ComprovanteCB {
  id: string;
  lancamento_id: string;
  missao_id: string;
  nome_original: string;
  mime_type: string;
  tamanho_bytes: number;
  sha256: string;
  anexado_por: string;
  created_at: string;
  /** Caminho interno; não deve ser exibido no cliente. */
  storage_path?: string;
}

// Seções do Resumo que têm "VALOR PREVISTO" na planilha original (digitado
// manualmente lá, aqui vira meta editável por mês/ano).
export type SecaoMeta = 'CAL_10' | 'CAL_5' | 'OBRA_10' | 'BENFEITOR';

export interface MetaProvidencia {
  id: string;
  missao_id: string;
  ano: number;
  mes: number; // 1-12
  secao: SecaoMeta;
  valor_previsto: number;
}

export interface NotificacaoPendente {
  id: string;
  benfeitor_id?: string;
  membro_id?: string;
  tipo: string; // e.g. 'aniversario', 'reengajamento'
  data_gatilho: string; // YYYY-MM-DD
  status: StatusNotificacao;
}

export interface EnvioMensal {
  id: string;
  membro_id: string;
  mensagem_id: string;
  data_envio: string; // ISO DateTime
  status: StatusEnvio;
}

export interface CampanhaPromocao {
  id: string;
  nome: string;
  canal?: string;
  data_inicio?: string; // YYYY-MM-DD
  data_fim?: string; // YYYY-MM-DD
}

export interface CampanhaConversao {
  id: string;
  campanha_id: string;
  benfeitor_id: string;
  data: string; // YYYY-MM-DD
}

export interface SyncConfig {
  wopsh_api_url: string;
  wopsh_api_key: string;
}

// Respostas unificadas para a API
export interface DashboardStats {
  totalAtivos: number;
  totalInativos: number;
  novosPorSemestre: { semestre: string; count: number }[];
  doacoesPorMes: { mes: string; valor: number }[];
  distribuicaoTipo: { tipo: string; count: number; valorTotal: number }[];
  ticketMedio: number;
  taxaRetencao: {
    ativosComDoacaoRecente3Meses: number;
    ativosSemDoacaoRecente3Meses: number;
    ativosComDoacaoRecente6Meses: number;
    ativosSemDoacaoRecente6Meses: number;
    taxaRetencao3m: number;
    taxaRetencao6m: number;
  };
  ltvTopBenefactors: { id: string; nome: string; ltv: number; count: number; status: string }[];
  aniversariantesMes: { id: string; nome: string; data_nascimento: string; telefone?: string }[];
  distribuicaoGeografica: { regiao: string; count: number }[];
  filaReengajamento: { id: string; nome: string; telefone?: string; diasSemDoacao: number; dataUltimaDoacao: string | null }[];
  retornoCampanhas: {
    id: string;
    nome: string;
    conversoes: number;
    benfeitores: { id: string; nome: string; data: string }[];
  }[];
}

export interface Regional {
  id: string;
  nome: string;
  descricao?: string;
  criado_em?: string;
}

export interface Missao {
  id: string;
  regional_id: string;
  nome: string;
  cidade?: string;
  estado?: string;
  ativo: boolean;
  criado_em?: string;
}

export type NivelAcesso = 'super_admin' | 'coord_regional' | 'resp_missao';

export interface UsuarioAdmin {
  id: string;
  email: string;
  nivel_acesso: NivelAcesso;
  criado_por?: string;
  criado_em?: string;
}

export interface UsuarioMissao {
  id: string;
  usuario_email: string;
  missao_id: string;
}

// Vínculo de um Coordenador Regional a uma ou mais Regionais.
// Um coord_regional enxerga automaticamente todas as missões de suas regionais vinculadas.
export interface UsuarioRegional {
  id: string;
  usuario_email: string;
  regional_id: string;
}
