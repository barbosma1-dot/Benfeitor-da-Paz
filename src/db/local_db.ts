import fs from 'node:fs';
import path from 'node:path';
import { 
  Benfeitor, TipoBenfeitoria, Benfeitoria, Interacao, Oracao, 
  MensagemPadrao, MembroObra, NotificacaoPendente, EnvioMensal, 
  CampanhaPromocao, CampanhaConversao, DashboardStats, StatusBenfeitor,
  StatusNotificacao, StatusEnvio, LancamentoCB, ComprovanteCB
} from '../types.js';
import { Schema, seedData } from './seed_schema.js';
import { nomeComprovanteSeguro } from '../storage/comprovantes.js';

const DB_DIR = path.join(process.cwd(), 'src', 'db');
const DB_FILE = path.join(DB_DIR, 'db.json');

export class LocalDB {
  private schema: Schema;

  constructor() {
    this.schema = this.load();
  }

  private load(): Schema {
    try {
      if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
      }
      if (fs.existsSync(DB_FILE)) {
        const content = fs.readFileSync(DB_FILE, 'utf-8');
        const data = JSON.parse(content) as Schema;
        // Compatibilidade com db.json criado antes do módulo de comprovantes.
        data.lancamentos_cb ||= [];
        data.comprovantes_cb ||= [];
        return data;
      }
    } catch (e) {
      console.error('Falha ao carregar banco de dados JSON, usando defaults.', e);
    }
    const data = seedData();
    this.saveData(data);
    return data;
  }

  private saveData(data: Schema) {
    try {
      if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
      }
      fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
    } catch (e) {
      console.error('Falha ao salvar banco de dados JSON.', e);
    }
  }

  public persist() {
    this.saveData(this.schema);
  }

  public getRawSchema(): Schema {
    return this.schema;
  }

  // === AUXILIAR DE GETTERS ===
  public getBenfeitores(): Benfeitor[] { return this.schema.benfeitores; }
  public getTipos(): TipoBenfeitoria[] { return this.schema.tipos_benfeitoria; }
  public getBenfeitorias(): Benfeitoria[] { return this.schema.benfeitorias; }
  public getInteracoes(): Interacao[] { return this.schema.interacoes; }
  public getOracoes(): Oracao[] { return this.schema.oracoes; }
  public getMensagens(): MensagemPadrao[] { return this.schema.mensagens_padrao; }
  public getMembros(): MembroObra[] { return this.schema.membros_obra; }
  public getNotificacoes(): NotificacaoPendente[] { return this.schema.notificacoes_pendentes; }
  public getEnvios(): EnvioMensal[] { return this.schema.envios_mensais; }
  public getCampanhas(): CampanhaPromocao[] { return this.schema.campanhas_promocao; }
  public getConversoes(): CampanhaConversao[] { return this.schema.campanha_conversoes; }
  public getSettings() { return this.schema.settings; }
  public getLancamentosCB(missaoId: string | 'all' = 'all'): LancamentoCB[] {
    return this.schema.lancamentos_cb.filter(l => missaoId === 'all' || l.missao_id === missaoId);
  }

  public createLancamentoCB(
    missaoId: string,
    lancamento: Omit<LancamentoCB, 'id' | 'missao_id' | 'created_at'>,
  ): LancamentoCB {
    const novo: LancamentoCB = {
      ...lancamento,
      id: `lcb_${Math.random().toString(36).slice(2, 11)}`,
      missao_id: missaoId,
      created_at: new Date().toISOString(),
    };
    this.schema.lancamentos_cb.push(novo);
    this.persist();
    return novo;
  }

  public updateLancamentoCB(id: string, updates: Partial<LancamentoCB>): LancamentoCB {
    const index = this.schema.lancamentos_cb.findIndex(l => l.id === id);
    if (index < 0) throw new Error('Lançamento CB não encontrado.');
    const atual = { ...this.schema.lancamentos_cb[index], ...updates };
    delete (atual as any).id;
    delete (atual as any).missao_id;
    delete (atual as any).created_at;
    this.schema.lancamentos_cb[index] = {
      ...this.schema.lancamentos_cb[index],
      ...atual,
    };
    this.persist();
    return this.schema.lancamentos_cb[index];
  }

  public deleteLancamentoCB(id: string): void {
    this.schema.lancamentos_cb = this.schema.lancamentos_cb.filter(l => l.id !== id);
    const anexos = this.schema.comprovantes_cb.filter(c => c.lancamento_id === id);
    anexos.forEach(c => {
      if (c.storage_path) {
        try { fs.unlinkSync(c.storage_path); } catch { /* arquivo já removido */ }
      }
    });
    this.schema.comprovantes_cb = this.schema.comprovantes_cb.filter(c => c.lancamento_id !== id);
    this.persist();
  }

  public getComprovantes(missaoId: string | 'all' = 'all', lancamentoId?: string): ComprovanteCB[] {
    return this.schema.comprovantes_cb
      .filter(c => (missaoId === 'all' || c.missao_id === missaoId) && (!lancamentoId || c.lancamento_id === lancamentoId))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  public getComprovanteArquivo(id: string): { arquivo: Buffer; mime_type: string; nome_original: string } {
    const row = this.schema.comprovantes_cb.find(c => c.id === id);
    if (!row || !row.storage_path) throw new Error('Comprovante não encontrado.');
    return {
      arquivo: fs.readFileSync(row.storage_path),
      mime_type: row.mime_type,
      nome_original: row.nome_original,
    };
  }

  public createComprovante(
    missaoId: string,
    lancamentoId: string,
    arquivo: Uint8Array,
    dados: Pick<ComprovanteCB, 'nome_original' | 'mime_type' | 'sha256' | 'anexado_por'>,
  ): { comprovante: ComprovanteCB; duplicado: boolean } {
    const lancamento = this.schema.lancamentos_cb.find(l =>
      l.id === lancamentoId && l.missao_id === missaoId);
    if (!lancamento) throw new Error('Lançamento não encontrado ou não pertence à missão selecionada.');
    const existente = this.schema.comprovantes_cb.find(c =>
      c.missao_id === missaoId && c.lancamento_id === lancamentoId && c.sha256 === dados.sha256);
    if (existente) return { comprovante: existente, duplicado: true };

    const id = `cmp_${Math.random().toString(36).slice(2, 11)}`;
    const dir = path.join(process.cwd(), 'public', 'uploads', 'comprovantes');
    fs.mkdirSync(dir, { recursive: true });
    const storagePath = path.join(dir, `${id}-${nomeComprovanteSeguro(dados.nome_original)}`);
    fs.writeFileSync(storagePath, Buffer.from(arquivo));
    const comprovante: ComprovanteCB = {
      ...dados,
      id,
      lancamento_id: lancamentoId,
      missao_id: missaoId,
      tamanho_bytes: arquivo.byteLength,
      storage_path: storagePath,
      created_at: new Date().toISOString(),
    };
    this.schema.comprovantes_cb.push(comprovante);
    this.persist();
    return { comprovante, duplicado: false };
  }

  public updateComprovante(
    id: string,
    arquivo: Uint8Array,
    dados: Pick<ComprovanteCB, 'nome_original' | 'mime_type' | 'sha256' | 'anexado_por'>,
  ): ComprovanteCB {
    const index = this.schema.comprovantes_cb.findIndex(c => c.id === id);
    if (index < 0) throw new Error('Comprovante não encontrado.');
    const atual = this.schema.comprovantes_cb[index];
    const duplicado = this.schema.comprovantes_cb.some(c =>
      c.id !== id && c.lancamento_id === atual.lancamento_id && c.sha256 === dados.sha256);
    if (duplicado) throw new Error('Este arquivo já está anexado a este lançamento.');
    if (!atual.storage_path) throw new Error('Comprovante sem arquivo associado.');
    fs.writeFileSync(atual.storage_path, Buffer.from(arquivo));
    this.schema.comprovantes_cb[index] = {
      ...atual, ...dados, tamanho_bytes: arquivo.byteLength,
    };
    this.persist();
    return this.schema.comprovantes_cb[index];
  }

  public deleteComprovante(id: string): void {
    const row = this.schema.comprovantes_cb.find(c => c.id === id);
    if (!row) throw new Error('Comprovante não encontrado.');
    if (row.storage_path) {
      try { fs.unlinkSync(row.storage_path); } catch { /* arquivo já removido */ }
    }
    this.schema.comprovantes_cb = this.schema.comprovantes_cb.filter(c => c.id !== id);
    this.persist();
  }

  // === BENFEITORES CRUD ===
  public createBenfeitor(b: Omit<Benfeitor, 'id' | 'data_cadastro'>): Benfeitor {
    const id = 'b_' + Math.random().toString(36).substr(2, 9);
    const newB: Benfeitor = {
      ...b,
      id,
      data_cadastro: new Date().toISOString()
    };
    this.schema.benfeitores.push(newB);
    this.persist();
    this.gerarNotificacoesAniversario(); // checa se tem aniversário próximo para gerar
    return newB;
  }

  public updateBenfeitor(id: string, updates: Partial<Benfeitor>): Benfeitor {
    const idx = this.schema.benfeitores.findIndex(x => x.id === id);
    if (idx === -1) throw new Error('Benfeitor não encontrado');
    this.schema.benfeitores[idx] = { ...this.schema.benfeitores[idx], ...updates };
    this.persist();
    return this.schema.benfeitores[idx];
  }

  public deleteBenfeitor(id: string) {
    this.schema.benfeitores = this.schema.benfeitores.filter(x => x.id !== id);
    this.schema.benfeitorias = this.schema.benfeitorias.filter(x => x.benfeitor_id !== id);
    this.schema.interacoes = this.schema.interacoes.filter(x => x.benfeitor_id !== id);
    this.schema.oracoes = this.schema.oracoes.filter(x => x.benfeitor_id !== id);
    this.schema.notificacoes_pendentes = this.schema.notificacoes_pendentes.filter(x => x.benfeitor_id !== id);
    this.schema.campanha_conversoes = this.schema.campanha_conversoes.filter(x => x.benfeitor_id !== id);
    this.persist();
  }

  // === BENFEITORIAS CRUD ===
  public createBenfeitoria(d: Omit<Benfeitoria, 'id'>): Benfeitoria {
    const id = 'do_' + Math.random().toString(36).substr(2, 9);
    const newD: Benfeitoria = { ...d, id };
    this.schema.benfeitorias.push(newD);
    this.persist();
    return newD;
  }

  public deleteBenfeitoria(id: string) {
    this.schema.benfeitorias = this.schema.benfeitorias.filter(x => x.id !== id);
    this.persist();
  }

  // === INTERACOES CRUD ===
  public createInteracao(i: Omit<Interacao, 'id' | 'data'>): Interacao {
    const id = 'i_' + Math.random().toString(36).substr(2, 9);
    const newI: Interacao = { 
      ...i, 
      id, 
      data: new Date().toISOString() 
    };
    this.schema.interacoes.push(newI);
    this.persist();
    return newI;
  }

  public updateInteracao(id: string, updates: Partial<Interacao>): Interacao {
    const idx = this.schema.interacoes.findIndex(x => x.id === id);
    if (idx === -1) throw new Error('Interação não encontrada');
    this.schema.interacoes[idx] = { ...this.schema.interacoes[idx], ...updates };
    this.persist();
    return this.schema.interacoes[idx];
  }

  // === ORACÕES CRUD ===
  public createOracao(o: Omit<Oracao, 'id'>): Oracao {
    const id = 'or_' + Math.random().toString(36).substr(2, 9);
    const newO: Oracao = { ...o, id };
    this.schema.oracoes.push(newO);
    this.persist();
    return newO;
  }

  public deleteOracao(id: string) {
    this.schema.oracoes = this.schema.oracoes.filter(x => x.id !== id);
    this.persist();
  }

  // === MENSAGENS PADRÃO CRUD ===
  public createMensagem(m: Omit<MensagemPadrao, 'id'>): MensagemPadrao {
    const id = 'm_' + Math.random().toString(36).substr(2, 9);
    const newM: MensagemPadrao = { ...m, id };
    this.schema.mensagens_padrao.push(newM);
    this.persist();
    return newM;
  }

  public updateMensagem(id: string, updates: Partial<MensagemPadrao>): MensagemPadrao {
    const idx = this.schema.mensagens_padrao.findIndex(x => x.id === id);
    if (idx === -1) throw new Error('Mensagem não encontrada');
    this.schema.mensagens_padrao[idx] = { ...this.schema.mensagens_padrao[idx], ...updates };
    this.persist();
    return this.schema.mensagens_padrao[idx];
  }

  public deleteMensagem(id: string) {
    this.schema.mensagens_padrao = this.schema.mensagens_padrao.filter(x => x.id !== id);
    this.persist();
  }

  // === NOTIFICAÇÕES CRUD ===
  public updateNotificacaoStatus(id: string, status: StatusNotificacao): NotificacaoPendente {
    const idx = this.schema.notificacoes_pendentes.findIndex(x => x.id === id);
    if (idx === -1) throw new Error('Notificação não encontrada');
    this.schema.notificacoes_pendentes[idx].status = status;
    this.persist();
    return this.schema.notificacoes_pendentes[idx];
  }

  // === MEMBROS CRUD & SYNCS ===
  public setSettings(wopsh_api_url: string, wopsh_api_key: string) {
    this.schema.settings = { wopsh_api_url, wopsh_api_key };
    this.persist();
  }

  public syncMembros(membrosExternos: Omit<MembroObra, 'id' | 'data_sincronizacao'>[]): MembroObra[] {
    // Sincroniza. Membros existentes com ref_externo_id são atualizados, novos inseridos.
    const synced: MembroObra[] = [];
    const now = new Date().toISOString();

    for (const ext of membrosExternos) {
      const idx = this.schema.membros_obra.findIndex(x => x.ref_externo_id === ext.ref_externo_id);
      if (idx !== -1) {
        this.schema.membros_obra[idx] = {
          ...this.schema.membros_obra[idx],
          nome: ext.nome,
          telefone: ext.telefone,
          email: ext.email,
          data_sincronizacao: now,
          situacao: 'ativo',
          is_formador_comunitario: false,
          is_formador_assistente: false,
          is_formador_pessoal: false,
          is_pastor_grupo: false,
          is_nucleo_grupo: false,
          is_acompanhador_vocacional: false,
          is_vocacionado: false
        };
        synced.push(this.schema.membros_obra[idx]);
      } else {
        const id = 'membro_' + Math.random().toString(36).substr(2, 9);
        const newM: MembroObra = {
          id,
          nome: ext.nome,
          ref_externo_id: ext.ref_externo_id,
          telefone: ext.telefone,
          email: ext.email,
          data_sincronizacao: now,
          situacao: 'ativo',
          is_formador_comunitario: false,
          is_formador_assistente: false,
          is_formador_pessoal: false,
          is_pastor_grupo: false,
          is_nucleo_grupo: false,
          is_acompanhador_vocacional: false,
          is_vocacionado: false
        };
        this.schema.membros_obra.push(newM);
        synced.push(newM);
      }
    }
    this.persist();
    return synced;
  }

  // === ENVIOS MENSAIS ===
  public createEnvioMensal(e: Omit<EnvioMensal, 'id' | 'data_envio'>): EnvioMensal {
    const id = 'env_' + Math.random().toString(36).substr(2, 9);
    const newE: EnvioMensal = {
      ...e,
      id,
      data_envio: new Date().toISOString()
    };
    this.schema.envios_mensais.push(newE);
    this.persist();
    return newE;
  }

  // === CAMPANHAS CRUD ===
  public createCampanha(c: Omit<CampanhaPromocao, 'id'>): CampanhaPromocao {
    const id = 'c_' + Math.random().toString(36).substr(2, 9);
    const newC: CampanhaPromocao = { ...c, id };
    this.schema.campanhas_promocao.push(newC);
    this.persist();
    return newC;
  }

  public deleteCampanha(id: string) {
    this.schema.campanhas_promocao = this.schema.campanhas_promocao.filter(x => x.id !== id);
    this.schema.campanha_conversoes = this.schema.campanha_conversoes.filter(x => x.campanha_id !== id);
    this.persist();
  }

  public createConversao(conv: Omit<CampanhaConversao, 'id'>): CampanhaConversao {
    const id = 'conv_' + Math.random().toString(36).substr(2, 9);
    const newConv: CampanhaConversao = { ...conv, id };
    this.schema.campanha_conversoes.push(newConv);
    this.persist();
    return newConv;
  }

  // === ROTINA DE NOTIFICAÇÕES (CRON SIMULATION) ===
  public gerarNotificacoesAniversario() {
    // Encontra aniversariantes e cria na tabela de pendentes se não houver registro para o ano corrente.
    const hoje = new Date();
    const diaHoje = hoje.getDate();
    const mesHoje = hoje.getMonth() + 1; // 1-12
    const anoHoje = hoje.getFullYear();

    const benfeitores = this.schema.benfeitores.filter(x => x.status === 'ativo' && x.data_nascimento);

    for (const b of benfeitores) {
      if (!b.data_nascimento) continue;
      const [bAno, bMes, bDia] = b.data_nascimento.split('-').map(Number);
      
      // se é o mês corrente (ou tolerância de +/- 3 dias do aniversário, vamos testar igualdade de mês e proximidade)
      if (bMes === mesHoje) {
        // Verifica se já existe notificação de aniversário para este benfeitor em Julho de 2026
        const key = `aniversario_${b.id}_${anoHoje}`;
        const jaExiste = this.schema.notificacoes_pendentes.some(x => 
          x.benfeitor_id === b.id && 
          x.tipo === 'aniversario' && 
          x.data_gatilho.startsWith(`${anoHoje}-${String(bMes).padStart(2, '0')}`)
        );

        if (!jaExiste) {
          const id = 'n_' + Math.random().toString(36).substr(2, 9);
          const data_gatilho = `${anoHoje}-${String(bMes).padStart(2, '0')}-${String(bDia).padStart(2, '0')}`;
          this.schema.notificacoes_pendentes.push({
            id,
            benfeitor_id: b.id,
            tipo: 'aniversario',
            data_gatilho,
            status: 'pendente'
          });
        }
      }
    }
    this.persist();
  }

  // === MÉTRICAS DO DASHBOARD ===
  public getDashboardStats(): DashboardStats {
    const benfeitores = this.schema.benfeitores;
    const benfeitorias = this.schema.benfeitorias;
    const tipos = this.schema.tipos_benfeitoria;
    const conversoes = this.schema.campanha_conversoes;
    const campanhas = this.schema.campanhas_promocao;
    const interacoes = this.schema.interacoes;

    // 1. Total ativos/inativos
    const totalAtivos = benfeitores.filter(x => x.status === 'ativo').length;
    const totalInativos = benfeitores.filter(x => x.status === 'inativo').length;

    // 2. Novos benfeitores por semestre
    // semestre: '2025-S1', '2025-S2', '2026-S1', '2026-S2' etc.
    const semestreMap: Record<string, number> = {};
    for (const b of benfeitores) {
      const date = new Date(b.data_cadastro);
      const ano = date.getFullYear();
      const sem = date.getMonth() < 6 ? 'S1' : 'S2';
      const key = `${ano}-${sem}`;
      semestreMap[key] = (semestreMap[key] || 0) + 1;
    }
    const novosPorSemestre = Object.entries(semestreMap)
      .map(([semestre, count]) => ({ semestre, count }))
      .sort((a, b) => a.semestre.localeCompare(b.semestre));

    // 3. Soma de doações em dinheiro por mês nos últimos 12 meses
    // Inicializar os últimos 12 meses
    const mesesDoacoes: Record<string, number> = {};
    const dataLimite = new Date();
    for (let i = 11; i >= 0; i--) {
      const d = new Date(dataLimite);
      d.setMonth(dataLimite.getMonth() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      mesesDoacoes[key] = 0;
    }

    const tipoDinheiro = tipos.find(x => x.nome === 'Dinheiro');
    const doacoesDinheiro = benfeitorias.filter(x => x.tipo_id === tipoDinheiro?.id && x.valor);

    for (const d of doacoesDinheiro) {
      if (!d.valor) continue;
      const parts = d.data.split('-'); // YYYY-MM-DD
      const key = `${parts[0]}-${parts[1]}`;
      if (mesesDoacoes[key] !== undefined) {
        mesesDoacoes[key] += Number(d.valor);
      }
    }

    const doacoesPorMes = Object.entries(mesesDoacoes)
      .map(([mes, valor]) => ({ mes, valor: Math.round(valor * 100) / 100 }))
      .sort((a, b) => a.mes.localeCompare(b.mes));

    // 4. Distribuição por tipo de benfeitoria
    const tipoDist: Record<string, { count: number; valorTotal: number }> = {};
    for (const t of tipos) {
      tipoDist[t.nome] = { count: 0, valorTotal: 0 };
    }

    for (const d of benfeitorias) {
      const t = tipos.find(x => x.id === d.tipo_id);
      if (t) {
        tipoDist[t.nome].count += 1;
        if (d.valor) {
          tipoDist[t.nome].valorTotal += Number(d.valor);
        }
      }
    }

    const distribuicaoTipo = Object.entries(tipoDist).map(([tipo, data]) => ({
      tipo,
      count: data.count,
      valorTotal: Math.round(data.valorTotal * 100) / 100
    }));

    // 5. LTV por benfeitor (Soma histórica das doações em dinheiro)
    const ltvMap: Record<string, { nome: string; ltv: number; count: number; status: string }> = {};
    for (const b of benfeitores) {
      ltvMap[b.id] = { nome: b.nome, ltv: 0, count: 0, status: b.status };
    }

    for (const d of benfeitorias) {
      if (d.valor && ltvMap[d.benfeitor_id]) {
        ltvMap[d.benfeitor_id].ltv += Number(d.valor);
        ltvMap[d.benfeitor_id].count += 1;
      }
    }

    const ltvTopBenefactors = Object.entries(ltvMap)
      .map(([id, data]) => ({
        id,
        nome: data.nome,
        ltv: Math.round(data.ltv * 100) / 100,
        count: data.count,
        status: data.status
      }))
      .sort((a, b) => b.ltv - a.ltv);

    // Ticket médio por benfeitor (com pelo menos uma doação em dinheiro)
    const activeDonors = ltvTopBenefactors.filter(x => x.ltv > 0);
    const sumLtv = activeDonors.reduce((sum, x) => sum + x.ltv, 0);
    const ticketMedio = activeDonors.length ? Math.round((sumLtv / activeDonors.length) * 100) / 100 : 0;

    // 6. Retorno de campanhas
    const retornoCampanhas = campanhas.map(c => {
      const convs = conversoes.filter(x => x.campanha_id === c.id);
      const bConverted = convs.map(cv => {
        const b = benfeitores.find(x => x.id === cv.benfeitor_id);
        return {
          id: cv.benfeitor_id,
          nome: b ? b.nome : 'Benfeitor desconhecido',
          data: cv.data
        };
      });

      return {
        id: c.id,
        nome: c.nome,
        conversoes: convs.length,
        benfeitores: bConverted
      };
    });

    // 7. Aniversariantes do mês (mês atual)
    const mesAtual = new Date().getMonth() + 1;
    const aniversariantesMes = benfeitores
      .filter(b => {
        if (!b.data_nascimento) return false;
        const parts = b.data_nascimento.split('-');
        return Number(parts[1]) === mesAtual;
      })
      .map(b => ({
        id: b.id,
        nome: b.nome,
        data_nascimento: b.data_nascimento!,
        telefone: b.telefone
      }));

    // 8. Distribuição geográfica (por bairro/bairro simplificado do endereço)
    const geoMap: Record<string, number> = {};
    for (const b of benfeitores) {
      let regiao = 'Não informado';
      if (b.endereco) {
        // Tenta extrair bairro de formato "Bairro, Cidade" ou "Bairro"
        const parts = b.endereco.split('-');
        if (parts.length > 1) {
          const subparts = parts[0].split(',');
          if (subparts.length > 1) {
            regiao = subparts[1].trim(); // Geralmente o bairro
          } else {
            regiao = parts[0].trim();
          }
        } else {
          // fallback rápido
          const match = b.endereco.match(/(?:-\s*)([A-Za-zÀ-ÖØ-öø-ÿ\s]+)(?:,\s*Fortaleza)/i);
          if (match) {
            regiao = match[1].trim();
          } else {
            regiao = b.endereco.slice(0, 20) + '...';
          }
        }
      }
      geoMap[regiao] = (geoMap[regiao] || 0) + 1;
    }
    const distribuicaoGeografica = Object.entries(geoMap)
      .map(([regiao, count]) => ({ regiao, count }))
      .sort((a, b) => b.count - a.count);

    // 9. Taxa de retenção/churn: sem doação em dinheiro nos últimos 3 / 6 meses
    const refDate = new Date();
    const tresMesesAtras = new Date(refDate);
    tresMesesAtras.setMonth(refDate.getMonth() - 3);
    const seisMesesAtras = new Date(refDate);
    seisMesesAtras.setMonth(refDate.getMonth() - 6);

    const ativos = benfeitores.filter(x => x.status === 'ativo');
    let ativosComDoacaoRecente3Meses = 0;
    let ativosComDoacaoRecente6Meses = 0;

    for (const b of ativos) {
      const doacoesB = benfeitorias.filter(x => x.benfeitor_id === b.id && x.tipo_id === tipoDinheiro?.id && x.valor);
      
      const datas = doacoesB.map(x => new Date(x.data));
      if (datas.length > 0) {
        const ultimaDoacao = new Date(Math.max(...datas.map(d => d.getTime())));
        if (ultimaDoacao >= tresMesesAtras) {
          ativosComDoacaoRecente3Meses++;
        }
        if (ultimaDoacao >= seisMesesAtras) {
          ativosComDoacaoRecente6Meses++;
        }
      }
    }

    const totalAtivosCount = ativos.length;
    const taxaRetencao3m = totalAtivosCount ? Math.round((ativosComDoacaoRecente3Meses / totalAtivosCount) * 100) : 0;
    const taxaRetencao6m = totalAtivosCount ? Math.round((ativosComDoacaoRecente6Meses / totalAtivosCount) * 100) : 0;

    const taxaRetencao = {
      ativosComDoacaoRecente3Meses,
      ativosSemDoacaoRecente3Meses: totalAtivosCount - ativosComDoacaoRecente3Meses,
      ativosComDoacaoRecente6Meses,
      ativosSemDoacaoRecente6Meses: totalAtivosCount - ativosComDoacaoRecente6Meses,
      taxaRetencao3m,
      taxaRetencao6m
    };

    // 10. Tempo desde o último contato (fila de reengajamento)
    // Filtrar apenas benefatores ativos, ordenar do mais antigo contato para o mais recente.
    // Calculamos o tempo desde a última doação em dinheiro.
    const filaReengajamento = ativos.map(b => {
      const doacoesB = benfeitorias.filter(x => x.benfeitor_id === b.id && x.tipo_id === tipoDinheiro?.id && x.valor);
      const datas = doacoesB.map(x => new Date(x.data));
      
      let dataUltimaDoacao: string | null = null;
      let diasSemDoacao = 999; // Muito tempo se nunca doou

      if (datas.length > 0) {
        const maxTime = Math.max(...datas.map(d => d.getTime()));
        const ultimaDoacao = new Date(maxTime);
        dataUltimaDoacao = ultimaDoacao.toISOString().split('T')[0];
        
        const diffTime = Math.abs(refDate.getTime() - ultimaDoacao.getTime());
        diasSemDoacao = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      }

      return {
        id: b.id,
        nome: b.nome,
        telefone: b.telefone,
        diasSemDoacao,
        dataUltimaDoacao
      };
    })
    .filter(x => x.diasSemDoacao > 30) // apenas os que estão sem doar há mais de 30 dias
    .sort((a, b) => b.diasSemDoacao - a.diasSemDoacao); // mais antigos primeiro (reengajamento prioritário)

    return {
      totalAtivos,
      totalInativos,
      novosPorSemestre,
      doacoesPorMes,
      distribuicaoTipo,
      ticketMedio,
      taxaRetencao,
      ltvTopBenefactors: ltvTopBenefactors.slice(0, 10), // top 10
      aniversariantesMes,
      distribuicaoGeografica,
      filaReengajamento,
      retornoCampanhas
    };
  }

  // === AUXILIARES DE UPLOAD LOCAL ===
  public uploadFoto(base64WithHeader: string): string {
    const match = base64WithHeader.match(/^data:image\/(\w+);base64,(.+)$/);
    if (!match) return '';
    const ext = match[1];
    const base64Data = match[2];
    const fileName = `foto_${Date.now()}.${ext}`;
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const filePath = path.join(uploadsDir, fileName);
    fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
    return `/uploads/${fileName}`;
  }

  public uploadAudio(base64WithHeader: string): string {
    const match = base64WithHeader.match(/^data:audio\/(\w+);base64,(.+)$/);
    if (!match) return '';
    const ext = match[1];
    const base64Data = match[2];
    const fileName = `audio_${Date.now()}.${ext}`;
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const filePath = path.join(uploadsDir, fileName);
    fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
    return `/uploads/${fileName}`;
  }
}

import { SupabaseDB } from './supabase_db.js';

class DatabaseAdapter {
  private localDb: LocalDB;
  private supabaseDb: any = null;
  private initializationPromise: Promise<void> | null = null;

  constructor() {
    this.localDb = new LocalDB();
    const url = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && serviceKey && url !== "" && serviceKey !== "") {
      console.log('[Database] Inicializando adaptador Supabase...');
      this.supabaseDb = new SupabaseDB(url, serviceKey);
      // Semeia se necessário e armazena a Promise
      this.initializationPromise = this.supabaseDb.ensureSeeded(this.localDb.getRawSchema());
    } else {
      console.log('[Database] Inicializando banco de dados local (JSON)...');
    }
  }

  private async ensureReady() {
    if (this.initializationPromise) {
      try {
        await this.initializationPromise;
      } catch (err) {
        console.error('[Database] Erro ao assegurar inicialização do Supabase:', err);
      }
    }
  }

  public getRawSchema() {
    return this.localDb.getRawSchema();
  }

  public async getBenfeitores() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getBenfeitores();
    return this.localDb.getBenfeitores();
  }

  public async getTipos() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getTipos();
    return this.localDb.getTipos();
  }

  public async getBenfeitorias() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getBenfeitorias();
    return this.localDb.getBenfeitorias();
  }

  public async getInteracoes() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getInteracoes();
    return this.localDb.getInteracoes();
  }

  public async getOracoes() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getOracoes();
    return this.localDb.getOracoes();
  }

  public async getMensagens() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getMensagens();
    return this.localDb.getMensagens();
  }

  public async getMembros() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getMembros();
    return this.localDb.getMembros();
  }

  public async getNotificacoes() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getNotificacoes();
    return this.localDb.getNotificacoes();
  }

  public async getEnvios() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getEnvios();
    return this.localDb.getEnvios();
  }

  public async getCampanhas() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getCampanhas();
    return this.localDb.getCampanhas();
  }

  public async getConversoes() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getConversoes();
    return this.localDb.getConversoes();
  }

  public async getSettings() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getSettings();
    return this.localDb.getSettings();
  }

  public async setSettings(wopsh_api_url: string, wopsh_api_key: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.setSettings(wopsh_api_url, wopsh_api_key);
    return this.localDb.setSettings(wopsh_api_url, wopsh_api_key);
  }

  public async createBenfeitor(b: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createBenfeitor(b);
    return this.localDb.createBenfeitor(b);
  }

  public async updateBenfeitor(id: string, updates: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.updateBenfeitor(id, updates);
    return this.localDb.updateBenfeitor(id, updates);
  }

  public async deleteBenfeitor(id: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.deleteBenfeitor(id);
    return this.localDb.deleteBenfeitor(id);
  }

  public async createBenfeitoria(d: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createBenfeitoria(d);
    return this.localDb.createBenfeitoria(d);
  }

  public async deleteBenfeitoria(id: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.deleteBenfeitoria(id);
    return this.localDb.deleteBenfeitoria(id);
  }

  public async createInteracao(i: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createInteracao(i);
    return this.localDb.createInteracao(i);
  }

  public async updateInteracao(id: string, updates: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.updateInteracao(id, updates);
    return this.localDb.updateInteracao(id, updates);
  }

  public async createOracao(o: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createOracao(o);
    return this.localDb.createOracao(o);
  }

  public async deleteOracao(id: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.deleteOracao(id);
    return this.localDb.deleteOracao(id);
  }

  public async createMensagem(m: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createMensagem(m);
    return this.localDb.createMensagem(m);
  }

  public async updateMensagem(id: string, updates: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.updateMensagem(id, updates);
    return this.localDb.updateMensagem(id, updates);
  }

  public async deleteMensagem(id: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.deleteMensagem(id);
    return this.localDb.deleteMensagem(id);
  }

  public async updateNotificacaoStatus(id: string, status: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.updateNotificacaoStatus(id, status);
    return this.localDb.updateNotificacaoStatus(id, status);
  }

  public async syncMembros(membrosExternos: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.syncMembros(membrosExternos);
    return this.localDb.syncMembros(membrosExternos);
  }

  public async getLancamentosCB(missaoId: string | 'all' = 'all') {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getLancamentosCB(missaoId);
    return this.localDb.getLancamentosCB(missaoId);
  }

  public async createLancamentoCB(missaoId: string, lancamento: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createLancamentoCB(missaoId, lancamento);
    return this.localDb.createLancamentoCB(missaoId, lancamento);
  }

  public async updateLancamentoCB(id: string, updates: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.updateLancamentoCB(id, updates);
    return this.localDb.updateLancamentoCB(id, updates);
  }

  public async deleteLancamentoCB(id: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.deleteLancamentoCB(id);
    return this.localDb.deleteLancamentoCB(id);
  }

  public async getComprovantes(missaoId: string | string[], lancamentoId?: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getComprovantes(missaoId, lancamentoId);
    if (Array.isArray(missaoId)) {
      return missaoId.flatMap(id => this.localDb.getComprovantes(id, lancamentoId));
    }
    return this.localDb.getComprovantes(missaoId, lancamentoId);
  }

  public async getComprovanteArquivo(id: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getComprovanteArquivo(id);
    return this.localDb.getComprovanteArquivo(id);
  }

  public async createComprovante(missaoId: string, lancamentoId: string, arquivo: Uint8Array, dados: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createComprovante(missaoId, lancamentoId, arquivo, dados);
    return this.localDb.createComprovante(missaoId, lancamentoId, arquivo, dados);
  }

  public async updateComprovante(id: string, arquivo: Uint8Array, dados: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.updateComprovante(id, arquivo, dados);
    return this.localDb.updateComprovante(id, arquivo, dados);
  }

  public async deleteComprovante(id: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.deleteComprovante(id);
    return this.localDb.deleteComprovante(id);
  }

  public async createEnvioMensal(e: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createEnvioMensal(e);
    return this.localDb.createEnvioMensal(e);
  }

  public async createCampanha(c: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createCampanha(c);
    return this.localDb.createCampanha(c);
  }

  public async deleteCampanha(id: string) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.deleteCampanha(id);
    return this.localDb.deleteCampanha(id);
  }

  public async createConversao(conv: any) {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.createConversao(conv);
    return this.localDb.createConversao(conv);
  }

  public async gerarNotificacoesAniversario() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.gerarNotificacoesAniversario();
    return this.localDb.gerarNotificacoesAniversario();
  }

  public async getDashboardStats() {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.getDashboardStats();
    return this.localDb.getDashboardStats();
  }

  public async uploadFoto(base64: string): Promise<string> {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.uploadFoto(base64);
    return this.localDb.uploadFoto(base64);
  }

  public async uploadAudio(base64: string): Promise<string> {
    await this.ensureReady();
    if (this.supabaseDb) return this.supabaseDb.uploadAudio(base64);
    return this.localDb.uploadAudio(base64);
  }
}

export const dbInstance = new DatabaseAdapter();
