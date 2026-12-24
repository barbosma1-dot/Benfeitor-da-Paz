import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { 
  Benfeitor, TipoBenfeitoria, Benfeitoria, Interacao, Oracao, 
  MensagemPadrao, MembroObra, NotificacaoPendente, EnvioMensal, 
  CampanhaPromocao, CampanhaConversao, DashboardStats, StatusBenfeitor,
  StatusNotificacao, StatusEnvio, Regional, Missao, UsuarioAdmin, UsuarioMissao,
  NivelAcesso, UsuarioRegional, Grupo, LancamentoCB, MetaProvidencia, SecaoMeta,
  ComprovanteCB
} from '../types.js';
import { nomeComprovanteSeguro } from '../storage/comprovantes.js';

// Função para gerar UUIDs determinísticos a partir de IDs texto simples do Mock (ex: 'b1' -> UUID válido)
export function toUuid(id: string): string {
  if (!id) return id;
  if (id.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)) {
    return id;
  }
  
  // Algoritmo simples de hash FNV-1a para obter um valor numérico determinístico
  let h1 = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h1 ^= id.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  let h2 = 0x12345678;
  for (let i = 0; i < id.length; i++) {
    h2 ^= id.charCodeAt(i) * 31;
    h2 = Math.imul(h2, 0x01000193);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const hex3 = (Math.abs(h1 + h2) >>> 0).toString(16).padStart(8, '0');
  const hex4 = (Math.abs(h1 - h2) >>> 0).toString(16).padStart(8, '0');
  
  const fullHex = (hex1 + hex2 + hex3 + hex4).slice(0, 32);
  return `${fullHex.slice(0, 8)}-${fullHex.slice(8, 12)}-${fullHex.slice(12, 16)}-${fullHex.slice(16, 20)}-${fullHex.slice(20)}`;
}

// Normaliza um ref_externo_id para comparação: "03" e "3" devem casar com o
// mesmo membro. A Planilha da Providência grava o ID com zero à esquerda em
// "Lançamento CB" (ex. "03 - Fulano") mas sem padding em "Cadastro de
// Membros" — sem essa normalização, o match por ID falha silenciosamente e
// o lançamento cai no fallback (mais frágil) por nome.
export function normalizeRefId(id: string | null | undefined): string | null {
  if (id === null || id === undefined) return null;
  const trimmed = String(id).trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) ? String(parseInt(trimmed, 10)) : trimmed.toLowerCase();
}

// ID da missão padrão usada na semeadura de dados exemplo (Fortaleza)
const SEED_MISSAO_ID = '7f7f7f7f-7f7f-7f7f-7f7f-7f7f7f7f7f7f';

// Filtro de missão aceito pelos getters "scoped":
// - string único: filtra por uma única missão
// - 'all': sem filtro (uso exclusivo de super_admin - visão global irrestrita)
// - string[]: filtra por um conjunto de missões (uso de coord_regional - visão
//   consolidada restrita apenas às missões da(s) sua(s) regional(is), nunca o banco todo)
export type MissaoFilter = string | string[];

function applyMissaoFilter(query: any, missaoId: MissaoFilter) {
  if (Array.isArray(missaoId)) {
    return query.in('missao_id', missaoId.map(toUuid));
  }
  if (missaoId && missaoId !== 'all') {
    return query.eq('missao_id', toUuid(missaoId));
  }
  return query;
}

export class SupabaseDB {
  public client: SupabaseClient;

  constructor(url: string, serviceKey: string) {
    this.client = createClient(url, serviceKey, {
      auth: {
        persistSession: false
      }
    });
  }

  // Semeia a base Supabase se estiver vazia
  public async ensureSeeded(localSchema: any) {
    try {
      const { data, error } = await this.client.from('benfeitores').select('id').limit(1);
      if (error) {
        console.warn('Erro ao conectar ou ler tabela "benfeitores" no Supabase:', error.message);
        console.warn('Tentando garantir que existam as missões para prosseguir...');
      }
      
      if (!data || data.length === 0) {
        console.log('--- SUPABASE SEM DADOS. INICIANDO SEMEADURA AUTOMÁTICA ---');
        await this.seedFromLocal(localSchema);
      } else {
        console.log('[Supabase] Banco já possui registros. Ignorando semeadura.');
      }
    } catch (e) {
      console.error('Falha ao verificar semeadura no Supabase:', e);
    }
  }

  private async seedFromLocal(local: any) {
    try {
      // Garantir Regionais e Missões padrão antes
      console.log('0. Verificando Regionais e Missões...');
      await this.client.from('regionais').upsert([
        { id: '1a1a1a1a-1a1a-1a1a-1a1a-1a1a1a1a1a1a', nome: 'Regional Nordeste', descricao: 'Ceará, Rio Grande do Norte, etc.' },
        { id: '2b2b2b2b-2b2b-2b2b-2b2b-2b2b2b2b2b2b', nome: 'Regional Sudeste', descricao: 'São Paulo, Rio de Janeiro, etc.' }
      ]);

      await this.client.from('missoes').upsert([
        { id: '7f7f7f7f-7f7f-7f7f-7f7f-7f7f7f7f7f7f', regional_id: '1a1a1a1a-1a1a-1a1a-1a1a-1a1a1a1a1a1a', nome: 'Fortaleza', cidade: 'Fortaleza', estado: 'CE', ativo: true },
        { id: '8e8e8e8e-8e8e-8e8e-8e8e-8e8e-8e8e8e8e8e8e', regional_id: '2b2b2b2b-2b2b-2b2b-2b2b-2b2b2b2b2b2b', nome: 'Guarulhos', cidade: 'Guarulhos', estado: 'SP', ativo: true }
      ]);

      // Seed admin barbosma1@gmail.com como super_admin
      await this.client.from('usuarios_admin').upsert([
        { email: 'barbosma1@gmail.com', nivel_acesso: 'super_admin', criado_por: 'Seed' }
      ]);

      console.log('1. Semeando tipos_benfeitoria...');
      const tipos = (local.tipos_benfeitoria || []).map((t: any) => ({
        id: toUuid(t.id),
        nome: t.nome
      }));
      await this.client.from('tipos_benfeitoria').upsert(tipos);

      console.log('2. Semeando mensagens_padrao...');
      const mensagens = (local.mensagens_padrao || []).map((m: any) => ({
        id: toUuid(m.id),
        missao_id: SEED_MISSAO_ID,
        tipo: m.tipo,
        titulo: m.titulo,
        corpo: m.corpo,
        ativo: m.ativo
      }));
      await this.client.from('mensagens_padrao').upsert(mensagens);

      console.log('3. Semeando campanhas_promocao...');
      const campanhas = (local.campanhas_promocao || []).map((c: any) => ({
        id: toUuid(c.id),
        missao_id: SEED_MISSAO_ID,
        nome: c.nome,
        canal: c.canal,
        data_inicio: c.data_inicio,
        data_fim: c.data_fim
      }));
      await this.client.from('campanhas_promocao').upsert(campanhas);

      console.log('4. Semeando benfeitores...');
      const benfeitores = (local.benfeitores || []).map((b: any) => ({
        id: toUuid(b.id),
        missao_id: SEED_MISSAO_ID,
        nome: b.nome,
        foto_url: b.foto_url,
        telefone: b.telefone,
        email: b.email,
        endereco: b.endereco,
        data_nascimento: b.data_nascimento || null,
        data_cadastro: b.data_cadastro,
        status: b.status,
        origem: b.origem
      }));
      await this.client.from('benfeitores').upsert(benfeitores);

      console.log('5. Semeando benfeitorias...');
      const benfeitorias = (local.benfeitorias || []).map((d: any) => ({
        id: toUuid(d.id),
        missao_id: SEED_MISSAO_ID,
        benfeitor_id: toUuid(d.benfeitor_id),
        tipo_id: toUuid(d.tipo_id),
        valor: d.valor !== undefined ? d.valor : null,
        descricao: d.descricao,
        data: d.data
      }));
      await this.client.from('benfeitorias').upsert(benfeitorias);

      console.log('6. Semeando interacoes...');
      const interacoes = (local.interacoes || []).map((i: any) => ({
        id: toUuid(i.id),
        missao_id: SEED_MISSAO_ID,
        benfeitor_id: toUuid(i.benfeitor_id),
        data: i.data,
        canal: i.canal,
        resumo: i.resumo,
        transcricao_completa: i.transcricao_completa,
        audio_url: i.audio_url
      }));
      await this.client.from('interacoes').upsert(interacoes);

      console.log('7. Semeando oracoes...');
      const oracoes = (local.oracoes || []).map((o: any) => ({
        id: toUuid(o.id),
        missao_id: SEED_MISSAO_ID,
        benfeitor_id: toUuid(o.benfeitor_id),
        conteudo: o.conteudo,
        data: o.data
      }));
      await this.client.from('oracoes').upsert(oracoes);

      console.log('8. Semeando membros_obra...');
      const membros = (local.membros_obra || []).map((m: any) => ({
        id: toUuid(m.id),
        missao_id: SEED_MISSAO_ID,
        nome: m.nome,
        ref_externo_id: m.ref_externo_id,
        telefone: m.telefone,
        email: m.email,
        data_sincronizacao: m.data_sincronizacao
      }));
      await this.client.from('membros_obra').upsert(membros);

      console.log('9. Semeando campanha_conversoes...');
      const conversoes = (local.campanha_conversoes || []).map((cv: any) => ({
        id: toUuid(cv.id),
        missao_id: SEED_MISSAO_ID,
        campanha_id: toUuid(cv.campanha_id),
        benfeitor_id: toUuid(cv.benfeitor_id),
        data: cv.data
      }));
      await this.client.from('campanha_conversoes').upsert(conversoes);

      console.log('10. Semeando notificacoes_pendentes...');
      const notificacoes = (local.notificacoes_pendentes || []).map((n: any) => ({
        id: toUuid(n.id),
        missao_id: SEED_MISSAO_ID,
        benfeitor_id: n.benfeitor_id ? toUuid(n.benfeitor_id) : null,
        membro_id: n.membro_id ? toUuid(n.membro_id) : null,
        tipo: n.tipo,
        data_gatilho: n.data_gatilho,
        status: n.status
      }));
      await this.client.from('notificacoes_pendentes').upsert(notificacoes);

      console.log('--- SUPABASE SEMEADO COM SUCESSO ---');
    } catch (err: any) {
      console.error('Erro crítico na semeadura do Supabase:', err.message || err);
    }
  }

  // === ADMIN / TENANCY METHODS ===

  public async getRegionais(): Promise<Regional[]> {
    const { data, error } = await this.client.from('regionais').select('*').order('nome');
    if (error) throw error;
    return data || [];
  }

  public async createRegional(nome: string, descricao?: string): Promise<Regional> {
    const { data, error } = await this.client.from('regionais').insert([{ nome, descricao }]).select().single();
    if (error) throw error;
    return data;
  }

  public async updateRegional(id: string, updates: Partial<Regional>): Promise<Regional> {
    const { data, error } = await this.client.from('regionais').update(updates).eq('id', toUuid(id)).select().single();
    if (error) throw error;
    return data;
  }

  public async getMissoes(): Promise<Missao[]> {
    const { data, error } = await this.client.from('missoes').select('*').order('nome');
    if (error) throw error;
    return data || [];
  }

  public async createMissao(regional_id: string, nome: string, cidade?: string, estado?: string): Promise<Missao> {
    const { data, error } = await this.client.from('missoes').insert([{
      regional_id: toUuid(regional_id),
      nome,
      cidade,
      estado,
      ativo: true
    }]).select().single();
    if (error) throw error;
    return data;
  }

  public async updateMissao(id: string, updates: Partial<Missao>): Promise<Missao> {
    const { data, error } = await this.client.from('missoes').update(updates).eq('id', toUuid(id)).select().single();
    if (error) throw error;
    return data;
  }

  public async getUsuariosAdmin(): Promise<UsuarioAdmin[]> {
    const { data, error } = await this.client.from('usuarios_admin').select('*').order('email');
    if (error) throw error;
    return data || [];
  }

  public async getUsuarioMissoes(): Promise<UsuarioMissao[]> {
    const { data, error } = await this.client.from('usuario_missoes').select('*');
    if (error) throw error;
    return data || [];
  }

  public async getUsuarioRegionais(): Promise<UsuarioRegional[]> {
    const { data, error } = await this.client.from('usuario_regionais').select('*');
    if (error) throw error;
    return data || [];
  }

  public async checkAdminAccess(email: string): Promise<UsuarioAdmin | null> {
    const { data, error } = await this.client.from('usuarios_admin').select('*').eq('email', email).maybeSingle();
    if (error) return null;
    return data;
  }

  public async createUsuarioAdmin(email: string, nivel_acesso: NivelAcesso, criado_por: string): Promise<UsuarioAdmin> {
    const { data, error } = await this.client.from('usuarios_admin').insert([{
      email,
      nivel_acesso,
      criado_por
    }]).select().single();
    if (error) throw error;
    return data;
  }

  public async updateUsuarioAdminRole(id: string, nivel_acesso: NivelAcesso): Promise<UsuarioAdmin> {
    const { data, error } = await this.client.from('usuarios_admin').update({ nivel_acesso }).eq('id', toUuid(id)).select().single();
    if (error) throw error;
    return data;
  }

  public async deleteUsuarioAdmin(id: string): Promise<void> {
    const { error } = await this.client.from('usuarios_admin').delete().eq('id', toUuid(id));
    if (error) throw error;
  }

  public async setUsuarioMissoes(email: string, missaoIds: string[]): Promise<void> {
    // Apaga vínculos antigos
    await this.client.from('usuario_missoes').delete().eq('usuario_email', email);
    
    // Insere novos
    if (missaoIds && missaoIds.length > 0) {
      const inserts = missaoIds.map(mId => ({
        usuario_email: email,
        missao_id: toUuid(mId)
      }));
      const { error } = await this.client.from('usuario_missoes').insert(inserts);
      if (error) throw error;
    }
  }

  public async setUsuarioRegionais(email: string, regionalIds: string[]): Promise<void> {
    // Apaga vínculos antigos
    await this.client.from('usuario_regionais').delete().eq('usuario_email', email);

    // Insere novos
    if (regionalIds && regionalIds.length > 0) {
      const inserts = regionalIds.map(rId => ({
        usuario_email: email,
        regional_id: toUuid(rId)
      }));
      const { error } = await this.client.from('usuario_regionais').insert(inserts);
      if (error) throw error;
    }
  }

  // === MÍDIA PRIVADA (fotos e áudios) ===
  // Os buckets são PRIVADOS. No banco guardamos apenas o CAMINHO do objeto
  // (ex.: "foto_<uuid>.png"); ao devolver ao navegador, trocamos por URL assinada
  // com validade curta. Valores que já são URL (http/https) ou caminho absoluto
  // ("/...", usado nos dados de exemplo) passam sem alteração.
  private static readonly MIDIA_TTL_SEGUNDOS = 3600;

  private static ehCaminhoDeStorage(valor: any): valor is string {
    return typeof valor === 'string' && valor.length > 0 && !/^https?:\/\//i.test(valor) && !valor.startsWith('/');
  }

  private async assinarCampoMidia(rows: any[], campo: string, bucket: string): Promise<any[]> {
    const caminhos = Array.from(new Set(rows.map(r => r[campo]).filter(v => SupabaseDB.ehCaminhoDeStorage(v)))) as string[];
    if (caminhos.length === 0) return rows;
    const { data, error } = await this.client.storage.from(bucket).createSignedUrls(caminhos, SupabaseDB.MIDIA_TTL_SEGUNDOS);
    if (error) throw error;
    const mapa = new Map<string, string>();
    for (const item of data || []) {
      if (item.path && item.signedUrl && !item.error) mapa.set(item.path, item.signedUrl);
    }
    return rows.map(r => {
      const v = r[campo];
      if (!SupabaseDB.ehCaminhoDeStorage(v)) return r;
      return { ...r, [campo]: mapa.get(v) ?? null };
    });
  }

  private async assinarBenfeitores(rows: Benfeitor[]): Promise<Benfeitor[]> {
    return (await this.assinarCampoMidia(rows, 'foto_url', 'fotos-benfeitores')) as Benfeitor[];
  }

  private async assinarInteracoes(rows: Interacao[]): Promise<Interacao[]> {
    return (await this.assinarCampoMidia(rows, 'audio_url', 'audios-ligacoes')) as Interacao[];
  }

  // === SCOPED GETTERS ===
  public async getBenfeitores(missaoId: MissaoFilter): Promise<Benfeitor[]> {
    let query = this.client.from('benfeitores').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('nome', { ascending: true });
    if (error) throw error;
    return this.assinarBenfeitores(data || []);
  }

  public async getTipos(): Promise<TipoBenfeitoria[]> {
    const { data, error } = await this.client.from('tipos_benfeitoria').select('*').order('nome');
    if (error) throw error;
    return data || [];
  }

  // O PostgREST/Supabase devolve no máximo 1000 linhas por consulta. Sem paginar,
  // tabelas maiores (ex.: lancamentos_cb com ~8 mil linhas) chegavam truncadas ao app
  // e os meses mais antigos apareciam zerados. Aqui lemos em blocos de 1000 com
  // ordenação estável (coluna de ordem + id) e teto de páginas por segurança
  // (Cloudflare Workers limita subrequests por requisição).
  private async selectAllPaged(
    table: string,
    missaoId: MissaoFilter,
    orderCol: string,
    ascending = false,
    maxPaginas = 40
  ): Promise<any[]> {
    const out: any[] = [];
    const pagina = 1000;
    for (let i = 0; i < maxPaginas; i++) {
      const from = i * pagina;
      let query = this.client.from(table).select('*');
      query = applyMissaoFilter(query, missaoId);
      const { data, error } = await query
        .order(orderCol, { ascending })
        .order('id', { ascending: true })
        .range(from, from + pagina - 1);
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < pagina) return out;
    }
    throw new Error(`Leitura de "${table}" excedeu ${maxPaginas * pagina} linhas; aumente maxPaginas ou filtre por ano.`);
  }

  public async getBenfeitorias(missaoId: MissaoFilter): Promise<Benfeitoria[]> {
    const data = await this.selectAllPaged('benfeitorias', missaoId, 'data');
    return (data || []).map((b: any) => ({
      ...b,
      valor: b.valor !== null ? Number(b.valor) : undefined
    }));
  }

  public async getInteracoes(missaoId: MissaoFilter): Promise<Interacao[]> {
    let query = this.client.from('interacoes').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('data', { ascending: false });
    if (error) throw error;
    return this.assinarInteracoes(data || []);
  }

  public async getOracoes(missaoId: MissaoFilter): Promise<Oracao[]> {
    let query = this.client.from('oracoes').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('data', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  public async getMensagens(missaoId: MissaoFilter): Promise<MensagemPadrao[]> {
    let query = this.client.from('mensagens_padrao').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('titulo');
    if (error) throw error;
    return data || [];
  }

  public async getMembros(missaoId: MissaoFilter): Promise<MembroObra[]> {
    let query = this.client.from('membros_obra').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('nome');
    if (error) throw error;
    return data || [];
  }

  /**
   * Busca de membros no banco (função SQL `buscar_membros`: sem acento, sem
   * diferenciar maiúsculas, trecho em qualquer parte do nome ou código, índice
   * trigram). Devolve no máximo 50. O escopo de missão vem SEMPRE do backend
   * (já validado pelo login); 'all' só chega aqui para super_admin.
   */
  public async buscarMembros(missaoId: MissaoFilter, termo: string, limite = 50): Promise<any[]> {
    const ids = Array.isArray(missaoId)
      ? missaoId.map(toUuid)
      : (missaoId && missaoId !== 'all' ? [toUuid(missaoId)] : null);
    if (Array.isArray(ids) && ids.length === 0) return [];
    const { data, error } = await this.client.rpc('buscar_membros', {
      p_missao_ids: ids,
      p_termo: termo,
      p_limite: Math.min(Math.max(limite, 1), 50),
      p_offset: 0
    });
    if (error) throw error;
    return data || [];
  }

  public async getNotificacoes(missaoId: MissaoFilter): Promise<NotificacaoPendente[]> {
    let query = this.client.from('notificacoes_pendentes').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('data_gatilho', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  public async getEnvios(missaoId: MissaoFilter): Promise<EnvioMensal[]> {
    let query = this.client.from('envios_mensais').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('data_envio', { ascending: false });
    if (error) throw error;
    return data || [];
  }

  public async getCampanhas(missaoId: MissaoFilter): Promise<CampanhaPromocao[]> {
    let query = this.client.from('campanhas_promocao').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('nome');
    if (error) throw error;
    return data || [];
  }

  public async getConversoes(missaoId: MissaoFilter): Promise<CampanhaConversao[]> {
    let query = this.client.from('campanha_conversoes').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  // === SCOPED CRUD OPERATIONS ===
  
  public async createBenfeitor(missaoId: string, b: Omit<Benfeitor, 'id' | 'data_cadastro'>): Promise<Benfeitor> {
    const { data, error } = await this.client.from('benfeitores').insert([{
      missao_id: toUuid(missaoId),
      nome: b.nome,
      foto_url: b.foto_url || null,
      telefone: b.telefone || null,
      email: b.email || null,
      endereco: b.endereco || null,
      data_nascimento: b.data_nascimento || null,
      status: b.status || 'ativo',
      origem: b.origem || null,
      data_entrada: b.data_entrada || null,
      data_saida: b.data_saida || null,
      data_cadastro: new Date().toISOString()
    }]).select().single();

    if (error) throw error;
    await this.gerarNotificacoesAniversario(missaoId);
    return (await this.assinarBenfeitores([data]))[0];
  }

  public async updateBenfeitor(id: string, updates: Partial<Benfeitor>): Promise<Benfeitor> {
    const cleanUpdates = { ...updates };
    delete cleanUpdates.id;
    delete cleanUpdates.data_cadastro;

    const { data, error } = await this.client
      .from('benfeitores')
      .update(cleanUpdates)
      .eq('id', toUuid(id))
      .select()
      .single();

    if (error) throw error;
    return (await this.assinarBenfeitores([data]))[0];
  }

  public async deleteBenfeitor(id: string): Promise<void> {
    const { error } = await this.client
      .from('benfeitores')
      .delete()
      .eq('id', toUuid(id));

    if (error) throw error;
  }

  public async createBenfeitoria(missaoId: string, d: Omit<Benfeitoria, 'id'>): Promise<Benfeitoria> {
    const { data, error } = await this.client.from('benfeitorias').insert([{
      missao_id: toUuid(missaoId),
      benfeitor_id: toUuid(d.benfeitor_id),
      tipo_id: toUuid(d.tipo_id),
      valor: d.valor !== undefined ? d.valor : null,
      descricao: d.descricao || null,
      data: d.data,
      confirmado_10: d.confirmado_10 ?? false,
      disponivel: (d as any).disponivel || null,
      a_revisar: !!(d as any).a_revisar
    }]).select().single();

    if (error) throw error;
    return {
      ...data,
      valor: data.valor !== null ? Number(data.valor) : undefined
    };
  }

  public async updateBenfeitoria(id: string, updates: Partial<Benfeitoria>): Promise<Benfeitoria> {
    const cleanUpdates = { ...updates };
    delete cleanUpdates.id;

    const { data, error } = await this.client
      .from('benfeitorias')
      .update(cleanUpdates)
      .eq('id', toUuid(id))
      .select()
      .single();

    if (error) throw error;
    return {
      ...data,
      valor: data.valor !== null ? Number(data.valor) : undefined
    };
  }

  public async deleteBenfeitoria(id: string): Promise<void> {
    const { error } = await this.client
      .from('benfeitorias')
      .delete()
      .eq('id', toUuid(id));

    if (error) throw error;
  }

  public async createInteracao(missaoId: string, i: Omit<Interacao, 'id' | 'data'>): Promise<Interacao> {
    const { data, error } = await this.client.from('interacoes').insert([{
      missao_id: toUuid(missaoId),
      benfeitor_id: toUuid(i.benfeitor_id),
      canal: i.canal,
      resumo: i.resumo,
      transcricao_completa: i.transcricao_completa || null,
      audio_url: i.audio_url || null,
      data: new Date().toISOString()
    }]).select().single();

    if (error) throw error;
    return (await this.assinarInteracoes([data]))[0];
  }

  public async updateInteracao(id: string, updates: Partial<Interacao>): Promise<Interacao> {
    const cleanUpdates = { ...updates };
    delete cleanUpdates.id;

    const { data, error } = await this.client
      .from('interacoes')
      .update(cleanUpdates)
      .eq('id', toUuid(id))
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  public async createOracao(missaoId: string, o: Omit<Oracao, 'id'>): Promise<Oracao> {
    const { data, error } = await this.client.from('oracoes').insert([{
      missao_id: toUuid(missaoId),
      benfeitor_id: toUuid(o.benfeitor_id),
      conteudo: o.conteudo,
      data: o.data
    }]).select().single();

    if (error) throw error;
    return data;
  }

  public async deleteOracao(id: string): Promise<void> {
    const { error } = await this.client
      .from('oracoes')
      .delete()
      .eq('id', toUuid(id));

    if (error) throw error;
  }

  public async createMensagem(missaoId: string, m: Omit<MensagemPadrao, 'id'>): Promise<MensagemPadrao> {
    const { data, error } = await this.client.from('mensagens_padrao').insert([{
      missao_id: toUuid(missaoId),
      tipo: m.tipo,
      titulo: m.titulo,
      corpo: m.corpo,
      imagem: (m as any).imagem || null,
      ativo: m.ativo ?? true
    }]).select().single();

    if (error) throw error;
    return data;
  }

  public async updateMensagem(id: string, updates: Partial<MensagemPadrao>): Promise<MensagemPadrao> {
    const cleanUpdates = { ...updates };
    delete cleanUpdates.id;

    const { data, error } = await this.client
      .from('mensagens_padrao')
      .update(cleanUpdates)
      .eq('id', toUuid(id))
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  public async deleteMensagem(id: string): Promise<void> {
    const { error } = await this.client
      .from('mensagens_padrao')
      .delete()
      .eq('id', toUuid(id));

    if (error) throw error;
  }

  public async updateNotificacaoStatus(id: string, status: StatusNotificacao): Promise<NotificacaoPendente> {
    const { data, error } = await this.client
      .from('notificacoes_pendentes')
      .update({ status })
      .eq('id', toUuid(id))
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  public async syncMembros(missaoId: string, membrosExternos: Omit<MembroObra, 'id' | 'data_sincronizacao'>[]): Promise<MembroObra[]> {
    const now = new Date().toISOString();
    const synced: MembroObra[] = [];

    for (const ext of membrosExternos) {
      // Verificar se ref_externo_id já existe nesta missão
      const { data: existing } = await this.client
        .from('membros_obra')
        .select('*')
        .eq('missao_id', toUuid(missaoId))
        .eq('ref_externo_id', ext.ref_externo_id)
        .maybeSingle();

      if (existing) {
        const { data: updated, error } = await this.client
          .from('membros_obra')
          .update({
            nome: ext.nome,
            telefone: ext.telefone || null,
            email: ext.email || null,
            data_sincronizacao: now
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (!error && updated) {
          synced.push(updated);
        }
      } else {
        const { data: inserted, error } = await this.client
          .from('membros_obra')
          .insert([{
            missao_id: toUuid(missaoId),
            nome: ext.nome,
            ref_externo_id: ext.ref_externo_id,
            telefone: ext.telefone || null,
            email: ext.email || null,
            data_sincronizacao: now
          }])
          .select()
          .single();

        if (!error && inserted) {
          synced.push(inserted);
        }
      }
    }
    return synced;
  }

  // === GRUPOS (Planilha da Providência) ===

  public async getGrupos(missaoId: MissaoFilter): Promise<Grupo[]> {
    let query = this.client.from('grupos').select('*');
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query.order('nome');
    if (error) throw error;
    return data || [];
  }

  public async createGrupo(missaoId: string, g: Omit<Grupo, 'id' | 'missao_id' | 'criado_em'>): Promise<Grupo> {
    const { data, error } = await this.client.from('grupos').insert([{
      missao_id: toUuid(missaoId),
      nome: g.nome,
      tipo: g.tipo || null,
      cev_irradiacao: g.cev_irradiacao || null,
      formador_pastor_nome: g.formador_pastor_nome || null,
      data_inicio: g.data_inicio || null,
      data_encerramento: g.data_encerramento || null,
      grupo_difusao: g.grupo_difusao ?? false
    }]).select().single();
    if (error) throw error;
    return data;
  }

  public async updateGrupo(id: string, updates: Partial<Grupo>): Promise<Grupo> {
    const cleanUpdates: any = { ...updates };
    delete cleanUpdates.id;
    delete cleanUpdates.missao_id;
    delete cleanUpdates.criado_em;
    const { data, error } = await this.client.from('grupos').update(cleanUpdates).eq('id', toUuid(id)).select().single();
    if (error) throw error;
    return data;
  }

  public async deleteGrupo(id: string): Promise<void> {
    const { error } = await this.client.from('grupos').delete().eq('id', toUuid(id));
    if (error) throw error;
  }

  // === METAS PROVIDÊNCIA (VALOR PREVISTO mensal — CAL 10/5%, OBRA 10%) ===

  public async getMetasProvidencia(missaoId: MissaoFilter, ano: number): Promise<MetaProvidencia[]> {
    let query = this.client.from('metas_providencia').select('*').eq('ano', ano);
    query = applyMissaoFilter(query, missaoId);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  public async upsertMetaProvidencia(missaoId: string, m: { ano: number; mes: number; secao: SecaoMeta; valor_previsto: number }): Promise<MetaProvidencia> {
    const { data, error } = await this.client
      .from('metas_providencia')
      .upsert([{
        missao_id: toUuid(missaoId),
        ano: m.ano,
        mes: m.mes,
        secao: m.secao,
        valor_previsto: m.valor_previsto,
        atualizado_em: new Date().toISOString()
      }], { onConflict: 'missao_id,ano,mes,secao' })
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  // --- Helpers de gravação em lote -----------------------------------------
  // O Cloudflare Workers limita quantas chamadas (subrequests) cada requisição
  // pode fazer (50 no plano gratuito). Gravar linha a linha estourava esse
  // limite ("Too many subrequests"). Por isso a importação lê tudo de uma vez,
  // decide em memória o que é novo/atualizado e grava em blocos grandes.

  private chunk<T>(arr: T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
  }

  private async fetchAllRows(table: string, columns: string, missaoUuid: string): Promise<any[]> {
    const out: any[] = [];
    const pagina = 1000;
    for (let from = 0; ; from += pagina) {
      const { data, error } = await this.client.from(table).select(columns)
        .eq('missao_id', missaoUuid).order('id').range(from, from + pagina - 1);
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < pagina) break;
    }
    return out;
  }

  // Upsert em lote usado pela importação da Planilha da Providência.
  // Casa por (missao_id, nome) — sem match exato, cria um grupo novo.
  // Retorna um mapa nome (lowercase/trim) -> id, para a etapa de membros resolver grupo_id.
  public async upsertGruposBatch(missaoId: string, grupos: Omit<Grupo, 'id' | 'missao_id' | 'criado_em'>[]): Promise<Map<string, string>> {
    const missao = toUuid(missaoId);
    const existentes = await this.fetchAllRows('grupos', 'id, nome, ano', missao);
    // Há um grupo por ano: em nomes repetidos, vale o mais recente
    existentes.sort((a: any, b: any) => a.ano - b.ano);

    const porNome = new Map<string, string>();
    existentes.forEach((g: any) => porNome.set(g.nome.trim().toLowerCase(), g.id));

    const atualizar = new Map<string, any>(); // id -> linha
    const inserir = new Map<string, any>();   // chave(nome) -> linha

    for (const g of grupos) {
      if (!g.nome || !g.nome.trim()) continue;
      const chave = g.nome.trim().toLowerCase();
      const payload = {
        missao_id: missao,
        nome: g.nome.trim(),
        tipo: g.tipo || null,
        cev_irradiacao: g.cev_irradiacao || null,
        formador_pastor_nome: g.formador_pastor_nome || null,
        data_inicio: g.data_inicio || null,
        data_encerramento: g.data_encerramento || null,
        grupo_difusao: g.grupo_difusao ?? false
      };
      if (porNome.has(chave)) {
        const id = porNome.get(chave)!;
        atualizar.set(id, { id, ...payload });
      } else if (inserir.has(chave)) {
        inserir.set(chave, { ...inserir.get(chave), ...payload });
      } else {
        inserir.set(chave, { id: crypto.randomUUID(), ...payload });
      }
    }

    for (const lote of this.chunk(Array.from(atualizar.values()), 500)) {
      const { error } = await this.client.from('grupos').upsert(lote, { onConflict: 'id' });
      if (error) throw error;
    }
    for (const lote of this.chunk(Array.from(inserir.values()), 500)) {
      const { error } = await this.client.from('grupos').insert(lote);
      if (error) throw error;
    }
    for (const [chave, row] of inserir.entries()) porNome.set(chave, row.id);
    return porNome;
  }

  // === MEMBROS (campos completos da Planilha da Providência) ===
  // Diferente de syncMembros() (usado pela integração WOPSH, que só toca
  // nome/telefone/email), este método grava/atualiza todos os campos da
  // Providência e é usado tanto pelo CRUD manual quanto pela importação.

  public async createMembroProvidencia(missaoId: string, m: Omit<MembroObra, 'id' | 'data_sincronizacao'>): Promise<MembroObra> {
    const { data, error } = await this.client.from('membros_obra').insert([{
      missao_id: toUuid(missaoId),
      ...this.membroPayload(m),
      data_sincronizacao: new Date().toISOString()
    }]).select().single();
    if (error) throw error;
    return data;
  }

  public async updateMembroProvidencia(id: string, updates: Partial<MembroObra>): Promise<MembroObra> {
    const { data, error } = await this.client.from('membros_obra')
      .update({ ...this.membroPayload(updates), data_sincronizacao: new Date().toISOString() })
      .eq('id', toUuid(id)).select().single();
    if (error) throw error;
    return data;
  }

  public async deleteMembro(id: string): Promise<void> {
    const { error } = await this.client.from('membros_obra').delete().eq('id', toUuid(id));
    if (error) throw error;
  }

  private membroPayload(m: Partial<MembroObra>): any {
    const payload: any = {};
    const campos: (keyof MembroObra)[] = [
      'nome', 'ref_externo_id', 'telefone', 'email', 'cv', 'data_nascimento',
      'data_entrada', 'data_saida', 'grupo_id', 'tipo_membro', 'centro_evangelizacao',
      'situacao', 'is_formador_comunitario', 'is_formador_assistente', 'is_formador_pessoal',
      'is_pastor_grupo', 'is_nucleo_grupo', 'is_acompanhador_vocacional', 'is_vocacionado',
      'grupo_difusao'
    ];
    for (const c of campos) {
      if (m[c] !== undefined) payload[c] = m[c] === '' ? null : m[c];
    }
    return payload;
  }

  // Upsert em lote usado pela importação. Casa por (missao_id, ref_externo_id)
  // quando houver ID na planilha; senão por (missao_id, nome exato).
  // Faz poucas chamadas ao banco (ver nota em fetchAllRows).
  public async upsertMembrosBatch(missaoId: string, membros: Omit<MembroObra, 'id' | 'data_sincronizacao'>[]): Promise<{ nome: string; id: string; refExternoId?: string }[]> {
    const missao = toUuid(missaoId);
    const existentes = await this.fetchAllRows('membros_obra', '*', missao);

    const porRef = new Map<string, any>();
    const porNome = new Map<string, any>();
    existentes.forEach((row: any) => {
      const refKey = normalizeRefId(row.ref_externo_id);
      if (refKey) porRef.set(refKey, row);
      // Nome não é chave única (há homônimos reais no cadastro) — mantém o
      // primeiro cadastrado em caso de colisão.
      const nomeKey = row.nome.trim().toLowerCase();
      if (!porNome.has(nomeKey)) porNome.set(nomeKey, row);
    });
    // Ids já "consumidos" nesta importação: impede que dois membros de mesmo
    // nome (mas IDs diferentes) sejam fundidos num único registro.
    const usados = new Set<string>();

    const BOOLEANOS = [
      'is_formador_comunitario', 'is_formador_assistente', 'is_formador_pessoal',
      'is_pastor_grupo', 'is_nucleo_grupo', 'is_acompanhador_vocacional',
      'is_vocacionado', 'grupo_difusao'
    ];
    const COLUNAS = [
      'nome', 'ref_externo_id', 'telefone', 'email', 'cv', 'data_nascimento',
      'data_entrada', 'data_saida', 'grupo_id', 'tipo_membro', 'centro_evangelizacao',
      'situacao', ...BOOLEANOS
    ];
    // Linha completa (todas as colunas presentes) — necessário para gravar
    // linhas diferentes no mesmo lote sem violar colunas NOT NULL.
    const completa = (base: any, parcial: any) => {
      const row: any = { ...base, ...parcial };
      for (const c of COLUNAS) {
        if (BOOLEANOS.includes(c)) row[c] = row[c] ?? false;
        else if (row[c] === undefined) row[c] = null;
      }
      row.situacao = row.situacao || 'ativo';
      return row;
    };

    const resultado: { nome: string; id: string; refExternoId?: string }[] = [];
    const now = new Date().toISOString();
    const atualizar = new Map<string, any>(); // id -> linha completa (preserva campos não vindos do arquivo)
    const inserir: any[] = [];

    for (const m of membros) {
      if (!m.nome || !m.nome.trim()) continue;
      const refKey = normalizeRefId(m.ref_externo_id);
      const nomeKey = m.nome.trim().toLowerCase();

      // Casa primeiro por ID. O fallback por nome só vale se o registro do banco
      // NÃO tem ID próprio diferente e ainda não foi usado por outra linha do
      // arquivo (homônimos com IDs distintos são pessoas distintas).
      let existente = refKey ? porRef.get(refKey) : undefined;
      if (!existente) {
        const cand = porNome.get(nomeKey);
        const candRef = cand ? normalizeRefId(cand.ref_externo_id) : null;
        if (cand && !usados.has(cand.id) && (!refKey || !candRef)) existente = cand;
      }

      const parcial = { ...this.membroPayload(m), data_sincronizacao: now };

      if (existente) {
        usados.add(existente.id);
        const base = atualizar.get(existente.id) || existente;
        atualizar.set(existente.id, completa({ ...base, missao_id: missao }, parcial));
        resultado.push({ nome: m.nome.trim(), id: existente.id, refExternoId: m.ref_externo_id });
      } else {
        const id = crypto.randomUUID();
        const row = completa({ id, missao_id: missao }, parcial);
        inserir.push(row);
        usados.add(id);
        resultado.push({ nome: m.nome.trim(), id, refExternoId: m.ref_externo_id });
        if (refKey) porRef.set(refKey, { id, ref_externo_id: m.ref_externo_id });
        if (!porNome.has(nomeKey)) porNome.set(nomeKey, { id, ref_externo_id: m.ref_externo_id });
      }
    }

    for (const lote of this.chunk(Array.from(atualizar.values()), 500)) {
      const { error } = await this.client.from('membros_obra').upsert(lote, { onConflict: 'id' });
      if (error) throw error;
    }
    for (const lote of this.chunk(inserir, 500)) {
      const { error } = await this.client.from('membros_obra').insert(lote);
      if (error) throw error;
    }
    return resultado;
  }

  // Lista (id, nome, ref_externo_id) de TODOS os membros da missão, numa única
  // consulta. A importação usa isto para ligar lançamentos a membros que já
  // estão no banco mesmo quando o arquivo importado não traz o cadastro deles
  // (ex.: planilha só com lançamentos).
  public async listarMembrosRefs(missaoId: string): Promise<{ nome: string; id: string; refExternoId?: string }[]> {
    const rows = await this.fetchAllRows('membros_obra', 'id, nome, ref_externo_id', toUuid(missaoId));
    return rows.map((r: any) => ({ nome: r.nome, id: r.id, refExternoId: r.ref_externo_id ?? undefined }));
  }

  // === LANÇAMENTOS CB (Planilha da Providência) ===

  public async getLancamentosCB(missaoId: MissaoFilter): Promise<LancamentoCB[]> {
    const data = await this.selectAllPaged('lancamentos_cb', missaoId, 'data_recebimento');
    return (data || []).map((l: any) => ({ ...l, valor_10: Number(l.valor_10 || 0), valor_5: Number(l.valor_5 || 0) }));
  }

  public async createLancamentoCB(missaoId: string, l: Omit<LancamentoCB, 'id' | 'missao_id' | 'created_at'>): Promise<LancamentoCB> {
    const { data, error } = await this.client.from('lancamentos_cb').insert([{
      missao_id: toUuid(missaoId),
      membro_id: l.membro_id || null,
      membro_nome_bruto: l.membro_nome_bruto || null,
      data_recebimento: l.data_recebimento || null,
      disponivel: l.disponivel || null,
      valor_10: l.valor_10 ?? 0,
      valor_5: l.valor_5 ?? 0,
      observacao: l.observacao || null,
      mensagem_enviada: l.mensagem_enviada ?? false,
      data_ultimo_envio: l.data_ultimo_envio || null,
      a_revisar: !!(l as any).a_revisar
    }]).select().single();
    if (error) throw error;
    return data;
  }

  public async updateLancamentoCB(id: string, updates: Partial<LancamentoCB>): Promise<LancamentoCB> {
    const cleanUpdates: any = { ...updates };
    delete cleanUpdates.id;
    delete cleanUpdates.missao_id;
    delete cleanUpdates.created_at;
    const { data, error } = await this.client.from('lancamentos_cb').update(cleanUpdates).eq('id', toUuid(id)).select().single();
    if (error) throw error;
    return data;
  }

  public async deleteLancamentoCB(id: string): Promise<void> {
    const { error } = await this.client.from('lancamentos_cb').delete().eq('id', toUuid(id));
    if (error) throw error;
  }

  // Insert em lote usado pela importação, SEM duplicar o que já existe.
  // Lançamentos não têm ID na planilha, então a "identidade" de um lançamento é
  // (membro, data de recebimento, valor 10%, valor 5%). A comparação é por
  // CONTAGEM: se o banco já tem 1 lançamento com essa identidade e o arquivo
  // traz 2, só o segundo entra (dois lançamentos idênticos no mesmo dia são
  // legítimos). Assim reimportar o mesmo arquivo — ou importar uma versão
  // atualizada da planilha — insere apenas os lançamentos novos.
  // Observação/disponível ficam fora da chave de propósito, para que edições
  // feitas só no app ou só na planilha não gerem duplicata.
  // Retorna a quantidade efetivamente INSERIDA (não a lida do arquivo).
  public async insertLancamentosBatch(missaoId: string, lancamentos: Omit<LancamentoCB, 'id' | 'missao_id' | 'created_at'>[]): Promise<number> {
    if (lancamentos.length === 0) return 0;
    const missao = toUuid(missaoId);

    const chaveLanc = (membroId: any, nomeBruto: any, data: any, v10: any, v5: any): string => {
      const quem = membroId ? `m:${membroId}` : `n:${String(nomeBruto ?? '').trim().toLowerCase()}`;
      return `${quem}|${String(data ?? '').slice(0, 10)}|${Number(v10 || 0).toFixed(2)}|${Number(v5 || 0).toFixed(2)}`;
    };

    const existentes = await this.fetchAllRows(
      'lancamentos_cb', 'id, membro_id, membro_nome_bruto, data_recebimento, valor_10, valor_5', missao
    );
    const contagem = new Map<string, number>();
    for (const e of existentes) {
      const k = chaveLanc(e.membro_id, e.membro_nome_bruto, e.data_recebimento, e.valor_10, e.valor_5);
      contagem.set(k, (contagem.get(k) || 0) + 1);
    }

    const rows: any[] = [];
    for (const l of lancamentos) {
      const k = chaveLanc(l.membro_id, l.membro_nome_bruto, l.data_recebimento, l.valor_10, l.valor_5);
      const jaTem = contagem.get(k) || 0;
      if (jaTem > 0) { contagem.set(k, jaTem - 1); continue; } // já existe: pula
      rows.push({
        missao_id: missao,
        membro_id: l.membro_id || null,
        membro_nome_bruto: l.membro_nome_bruto || null,
        data_recebimento: l.data_recebimento || null,
        disponivel: l.disponivel || null,
        valor_10: l.valor_10 ?? 0,
        valor_5: l.valor_5 ?? 0,
        observacao: l.observacao || null,
        mensagem_enviada: l.mensagem_enviada ?? false,
        data_ultimo_envio: l.data_ultimo_envio || null
      });
    }

    for (const lote of this.chunk(rows, 500)) {
      const { error } = await this.client.from('lancamentos_cb').insert(lote);
      if (error) throw error;
    }
    return rows.length;
  }

  // === COMPROVANTES DOS LANÇAMENTOS CB ===

  private static readonly COMPROVANTES_BUCKET = 'comprovantes-cb';
  private readonly comprovanteColumns =
    'id, lancamento_id, missao_id, nome_original, mime_type, tamanho_bytes, sha256, anexado_por, created_at';

  public async getComprovantes(
    missaoId: MissaoFilter,
    lancamentoId?: string,
  ): Promise<ComprovanteCB[]> {
    let query: any = this.client
      .from('comprovantes_cb')
      .select(this.comprovanteColumns)
      .order('created_at', { ascending: false });
    query = applyMissaoFilter(query, missaoId);
    if (lancamentoId) query = query.eq('lancamento_id', toUuid(lancamentoId));
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map((c: any) => ({
      ...c,
      tamanho_bytes: Number(c.tamanho_bytes || 0),
    }));
  }

  private async getComprovanteById(id: string): Promise<any> {
    const { data, error } = await this.client
      .from('comprovantes_cb')
      .select('*')
      .eq('id', toUuid(id))
      .single();
    if (error) throw error;
    return data;
  }

  public async createComprovante(
    missaoId: string,
    lancamentoId: string,
    arquivo: Uint8Array,
    dados: Pick<ComprovanteCB, 'nome_original' | 'mime_type' | 'sha256' | 'anexado_por'>,
  ): Promise<{ comprovante: ComprovanteCB; duplicado: boolean }> {
    const missao = toUuid(missaoId);
    const lancamento = toUuid(lancamentoId);

    const { data: lancamentoRow, error: lancamentoError } = await this.client
      .from('lancamentos_cb')
      .select('id, missao_id')
      .eq('id', lancamento)
      .maybeSingle();
    if (lancamentoError) throw lancamentoError;
    if (!lancamentoRow || lancamentoRow.missao_id !== missao) {
      throw new Error('Lançamento não encontrado ou não pertence à missão selecionada.');
    }

    const { data: existente, error: buscaError } = await this.client
      .from('comprovantes_cb')
      .select(this.comprovanteColumns)
      .eq('missao_id', missao)
      .eq('lancamento_id', lancamento)
      .eq('sha256', dados.sha256)
      .maybeSingle();
    if (buscaError) throw buscaError;
    if (existente) {
      return {
        comprovante: { ...existente, tamanho_bytes: Number(existente.tamanho_bytes || 0) },
        duplicado: true,
      };
    }

    const storagePath =
      `${missao}/${lancamento}/${crypto.randomUUID()}-${nomeComprovanteSeguro(dados.nome_original)}`;
    const upload = await this.client.storage
      .from(SupabaseDB.COMPROVANTES_BUCKET)
      .upload(storagePath, arquivo, { contentType: dados.mime_type, upsert: false });
    if (upload.error) throw upload.error;

    const { data, error } = await this.client
      .from('comprovantes_cb')
      .insert({
        missao_id: missao,
        lancamento_id: lancamento,
        nome_original: dados.nome_original,
        mime_type: dados.mime_type,
        tamanho_bytes: arquivo.byteLength,
        sha256: dados.sha256,
        storage_path: storagePath,
        anexado_por: dados.anexado_por,
      })
      .select(this.comprovanteColumns)
      .single();
    if (error) {
      await this.client.storage.from(SupabaseDB.COMPROVANTES_BUCKET).remove([storagePath]);
      throw error;
    }
    return {
      comprovante: { ...data, tamanho_bytes: Number(data.tamanho_bytes || 0) },
      duplicado: false,
    };
  }

  public async getComprovanteArquivo(id: string): Promise<{ arquivo: Blob; mime_type: string; nome_original: string }> {
    const row = await this.getComprovanteById(id);
    const { data, error } = await this.client.storage
      .from(SupabaseDB.COMPROVANTES_BUCKET)
      .download(row.storage_path);
    if (error) throw error;
    return { arquivo: data, mime_type: row.mime_type, nome_original: row.nome_original };
  }

  public async updateComprovante(
    id: string,
    arquivo: Uint8Array,
    dados: Pick<ComprovanteCB, 'nome_original' | 'mime_type' | 'sha256' | 'anexado_por'>,
  ): Promise<ComprovanteCB> {
    const row = await this.getComprovanteById(id);
    const { data: duplicado, error: buscaError } = await this.client
      .from('comprovantes_cb')
      .select('id')
      .eq('lancamento_id', row.lancamento_id)
      .eq('sha256', dados.sha256)
      .neq('id', row.id)
      .maybeSingle();
    if (buscaError) throw buscaError;
    if (duplicado) throw new Error('Este arquivo já está anexado a este lançamento.');

    const upload = await this.client.storage
      .from(SupabaseDB.COMPROVANTES_BUCKET)
      .update(row.storage_path, arquivo, { contentType: dados.mime_type, upsert: true });
    if (upload.error) throw upload.error;

    const { data, error } = await this.client
      .from('comprovantes_cb')
      .update({
        nome_original: dados.nome_original,
        mime_type: dados.mime_type,
        tamanho_bytes: arquivo.byteLength,
        sha256: dados.sha256,
        anexado_por: dados.anexado_por,
      })
      .eq('id', row.id)
      .select(this.comprovanteColumns)
      .single();
    if (error) throw error;
    return { ...data, tamanho_bytes: Number(data.tamanho_bytes || 0) };
  }

  public async deleteComprovante(id: string): Promise<void> {
    const row = await this.getComprovanteById(id);
    const { error } = await this.client.from('comprovantes_cb').delete().eq('id', row.id);
    if (error) throw error;
    const storageError = await this.client.storage
      .from(SupabaseDB.COMPROVANTES_BUCKET)
      .remove([row.storage_path]);
    if (storageError.error) {
      console.warn('[Comprovantes] metadado removido, mas o arquivo não foi apagado:', storageError.error);
    }
  }

  // === BENFEITORES / BENFEITORIAS (Planilha da Providência) ===

  // Upsert em lote de benfeitores. Casa por (missao_id, ref_externo_id); o
  // fallback por nome só vale para um registro do banco SEM ID próprio e ainda
  // não usado nesta importação — homônimos com IDs diferentes são pessoas
  // diferentes (a planilha tem 3 pares assim, ex.: "Paulo Leandro" 38 e 164).
  // Faz poucas chamadas ao banco: 1 leitura + até 1 gravação por bloco de 500.
  public async upsertBenfeitoresBatch(missaoId: string, benfeitores: any[]): Promise<{ nome: string; id: string; refExternoId?: string }[]> {
    const missao = toUuid(missaoId);
    const existentes = await this.fetchAllRows('benfeitores', '*', missao);
    const chaveNome = (n: any) => String(n ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

    const porRef = new Map<string, any>();
    const porNome = new Map<string, any>();
    existentes.forEach((row: any) => {
      const refKey = normalizeRefId(row.ref_externo_id);
      if (refKey) porRef.set(refKey, row);
      const nk = chaveNome(row.nome);
      if (!porNome.has(nk)) porNome.set(nk, row);
    });
    const usados = new Set<string>();

    const COLUNAS = [
      'nome', 'ref_externo_id', 'apelido', 'sexo', 'cpf', 'telefone', 'email', 'endereco',
      'data_nascimento', 'centro_evangelizacao', 'data_entrada', 'data_saida', 'status',
      'foto_url', 'origem'
    ];
    const agora = new Date().toISOString();
    // Linha completa (todas as colunas presentes) — necessário para gravar
    // linhas diferentes no mesmo lote sem violar colunas NOT NULL.
    const completa = (base: any, parcial: any) => {
      const row: any = { ...base, ...parcial };
      for (const c of COLUNAS) if (row[c] === undefined) row[c] = null;
      row.status = row.status || 'ativo';
      row.data_cadastro = row.data_cadastro || agora;
      return row;
    };

    const resultado: { nome: string; id: string; refExternoId?: string }[] = [];
    const atualizar = new Map<string, any>(); // id -> linha completa
    const inserir: any[] = [];

    for (const b of benfeitores) {
      const nome = String(b.nome ?? '').replace(/\s+/g, ' ').trim();
      if (!nome) continue;
      const refKey = normalizeRefId(b.ref_externo_id);
      const nk = chaveNome(nome);

      let existente = refKey ? porRef.get(refKey) : undefined;
      if (!existente) {
        const cand = porNome.get(nk);
        const candRef = cand ? normalizeRefId(cand.ref_externo_id) : null;
        if (cand && !usados.has(cand.id) && (!refKey || !candRef)) existente = cand;
      }

      // Campo vazio na planilha NÃO apaga o que já existe no banco (ex.: foto).
      // Exceção: situação/data de saída, que a planilha decide — quem voltou a
      // "Ativo" perde a data de saída antiga.
      const parcial: any = {};
      const set = (k: string, v: any) => { if (v !== undefined && v !== null && v !== '') parcial[k] = v; };
      set('nome', nome);
      set('ref_externo_id', b.ref_externo_id);
      set('apelido', b.apelido);
      set('sexo', b.sexo);
      set('cpf', b.cpf);
      set('telefone', b.telefone);
      set('email', b.email);
      set('endereco', b.endereco);
      set('data_nascimento', b.data_nascimento);
      set('centro_evangelizacao', b.centro_evangelizacao);
      set('data_entrada', b.data_entrada);
      parcial.status = b.situacao === 'inativo' ? 'inativo' : 'ativo';
      if (parcial.status === 'ativo') parcial.data_saida = null;
      else set('data_saida', b.data_saida);

      if (existente) {
        usados.add(existente.id);
        const base = atualizar.get(existente.id) || existente;
        atualizar.set(existente.id, completa({ ...base, missao_id: missao }, parcial));
        resultado.push({ nome, id: existente.id, refExternoId: b.ref_externo_id });
      } else {
        const id = crypto.randomUUID();
        inserir.push(completa({ id, missao_id: missao }, parcial));
        usados.add(id);
        resultado.push({ nome, id, refExternoId: b.ref_externo_id });
        if (refKey) porRef.set(refKey, { id, ref_externo_id: b.ref_externo_id });
        if (!porNome.has(nk)) porNome.set(nk, { id, ref_externo_id: b.ref_externo_id });
      }
    }

    for (const lote of this.chunk(Array.from(atualizar.values()), 500)) {
      const { error } = await this.client.from('benfeitores').upsert(lote, { onConflict: 'id' });
      if (error) throw error;
    }
    for (const lote of this.chunk(inserir, 500)) {
      const { error } = await this.client.from('benfeitores').insert(lote);
      if (error) throw error;
    }
    return resultado;
  }

  // Grava em lote as benfeitorias do tipo Dinheiro vindas de "Lançamento
  // Benfeitor", SEM duplicar o que já existe. Lançamentos não têm ID na
  // planilha; a identidade é (benfeitor, data, valor) e a comparação é por
  // CONTAGEM (dois lançamentos idênticos no mesmo dia são legítimos: se o banco
  // já tem 1 e o arquivo traz 2, só o segundo entra). Reimportar o mesmo
  // arquivo insere 0. Disponível/observação ficam fora da chave de propósito.
  // Um lançamento que já existe e ainda estava sem "SIM 10%" é marcado como
  // confirmado (nunca o contrário: o app não desconfirma o que já foi confirmado).
  public async importarBenfeitoriasBatch(
    missaoId: string,
    itens: { benfeitor_id: string; data: string; valor: number; disponivel?: string; observacao?: string; confirmado_10?: boolean }[]
  ): Promise<{ inseridas: number; confirmadas: number; tipoAusente: boolean }> {
    if (itens.length === 0) return { inseridas: 0, confirmadas: 0, tipoAusente: false };
    const missao = toUuid(missaoId);

    const { data: tipos, error: errTipos } = await this.client.from('tipos_benfeitoria').select('id, nome');
    if (errTipos) throw errTipos;
    const dinheiro = (tipos || []).find((t: any) => String(t.nome).trim().toLowerCase() === 'dinheiro');
    if (!dinheiro) return { inseridas: 0, confirmadas: 0, tipoAusente: true };

    const chave = (benfeitorId: any, data: any, valor: any): string =>
      `${benfeitorId}|${String(data ?? '').slice(0, 10)}|${Number(valor || 0).toFixed(2)}`;

    const existentes = await this.fetchAllRows('benfeitorias', '*', missao);
    const fila = new Map<string, any[]>();
    for (const e of existentes) {
      if (e.tipo_id !== dinheiro.id) continue; // doação de outro tipo não bloqueia
      const k = chave(e.benfeitor_id, e.data, e.valor);
      const lista = fila.get(k);
      if (lista) lista.push(e); else fila.set(k, [e]);
    }

    const inserir: any[] = [];
    const atualizar: any[] = [];
    for (const it of itens) {
      const lista = fila.get(chave(it.benfeitor_id, it.data, it.valor));
      if (lista && lista.length > 0) {
        const ex = lista.shift()!; // já existe: pula (e só confirma, se for o caso)
        if (it.confirmado_10 && !ex.confirmado_10) atualizar.push({ ...ex, confirmado_10: true });
        continue;
      }
      inserir.push({
        missao_id: missao,
        benfeitor_id: it.benfeitor_id,
        tipo_id: dinheiro.id,
        valor: it.valor,
        descricao: it.observacao || null,
        data: it.data,
        confirmado_10: !!it.confirmado_10,
        disponivel: it.disponivel || null
      });
    }

    for (const lote of this.chunk(atualizar, 500)) {
      const { error } = await this.client.from('benfeitorias').upsert(lote, { onConflict: 'id' });
      if (error) throw error;
    }
    for (const lote of this.chunk(inserir, 500)) {
      const { error } = await this.client.from('benfeitorias').insert(lote);
      if (error) throw error;
    }
    return { inseridas: inserir.length, confirmadas: atualizar.length, tipoAusente: false };
  }

  // Orquestra a importação de Benfeitores + Benfeitorias (chamada pela rota
  // /api/importar-providencia depois de grupos/membros/lançamentos CB).
  public async importarBenfeitoresProvidencia(
    missaoId: string, benfeitores: any[], benfeitorias: any[]
  ): Promise<{ benfeitores: number; benfeitorias: number; benfeitorias_confirmadas: number; avisos: string[] }> {
    const avisos: string[] = [];
    const rel = { benfeitores: 0, benfeitorias: 0, benfeitorias_confirmadas: 0, avisos };
    if (benfeitores.length === 0 && benfeitorias.length === 0) return rel;

    const chaveNome = (n: any) => String(n ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

    let salvos: { nome: string; id: string; refExternoId?: string }[];
    if (benfeitores.length > 0) {
      salvos = await this.upsertBenfeitoresBatch(missaoId, benfeitores);
    } else {
      // Arquivo sem a aba de cadastro: os lançamentos se ligam aos benfeitores já gravados.
      const doBanco = await this.fetchAllRows('benfeitores', 'id, nome, ref_externo_id', toUuid(missaoId));
      salvos = doBanco.map((b: any) => ({ nome: b.nome, id: b.id, refExternoId: b.ref_externo_id }));
    }
    rel.benfeitores = benfeitores.length > 0 ? salvos.length : 0;

    const porRef = new Map<string, string>();
    const porNome = new Map<string, string[]>();
    for (const b of salvos) {
      const rk = normalizeRefId(b.refExternoId);
      if (rk) porRef.set(rk, b.id);
      const nk = chaveNome(b.nome);
      porNome.set(nk, [...(porNome.get(nk) || []), b.id]);
    }

    const itens: { benfeitor_id: string; data: string; valor: number; disponivel?: string; observacao?: string; confirmado_10?: boolean }[] = [];
    const semBenfeitor: string[] = [];
    let semDataOuValor = 0;
    for (const l of benfeitorias) {
      if (!l.data || !(Number(l.valor) > 0)) { semDataOuValor++; continue; }
      let benfeitorId: string | undefined;
      const rk = normalizeRefId(l.benfeitor_ref_externo_id);
      if (rk && porRef.has(rk)) {
        benfeitorId = porRef.get(rk);
      } else {
        // Nome só serve se for inequívoco (homônimos não são adivinhados).
        const ids = porNome.get(chaveNome(l.benfeitor_nome_bruto));
        if (ids && ids.length === 1) benfeitorId = ids[0];
      }
      if (!benfeitorId) {
        semBenfeitor.push(l.benfeitor_nome_bruto || l.benfeitor_ref_externo_id || '(sem identificação)');
        continue;
      }
      itens.push({
        benfeitor_id: benfeitorId, data: l.data, valor: Number(l.valor),
        disponivel: l.disponivel, observacao: l.observacao, confirmado_10: !!l.confirmado_10
      });
    }
    if (semDataOuValor > 0) {
      avisos.push(`Lançamentos de benfeitores: ${semDataOuValor} sem data ou com valor zerado foram ignorados.`);
    }
    if (semBenfeitor.length > 0) {
      const exemplos = Array.from(new Set(semBenfeitor)).slice(0, 3).join(', ');
      avisos.push(`Lançamentos de benfeitores: ${semBenfeitor.length} sem benfeitor correspondente no cadastro foram ignorados (ex.: ${exemplos}).`);
    }

    const r = await this.importarBenfeitoriasBatch(missaoId, itens);
    if (r.tipoAusente) {
      avisos.push('O tipo de benfeitoria "Dinheiro" não existe em tipos_benfeitoria; nenhum lançamento de benfeitor foi gravado.');
    }
    rel.benfeitorias = r.inseridas;
    rel.benfeitorias_confirmadas = r.confirmadas;
    return rel;
  }

  public async createEnvioMensal(missaoId: string, e: Omit<EnvioMensal, 'id' | 'data_envio'>): Promise<EnvioMensal> {
    const { data, error } = await this.client.from('envios_mensais').insert([{
      missao_id: toUuid(missaoId),
      membro_id: toUuid(e.membro_id),
      mensagem_id: toUuid(e.mensagem_id),
      status: e.status || 'enviado',
      data_envio: new Date().toISOString()
    }]).select().single();

    if (error) throw error;
    return data;
  }

  public async createCampanha(missaoId: string, c: Omit<CampanhaPromocao, 'id'>): Promise<CampanhaPromocao> {
    const { data, error } = await this.client.from('campanhas_promocao').insert([{
      missao_id: toUuid(missaoId),
      nome: c.nome,
      canal: c.canal || null,
      data_inicio: c.data_inicio || null,
      data_fim: c.data_fim || null
    }]).select().single();

    if (error) throw error;
    return data;
  }

  public async deleteCampanha(id: string): Promise<void> {
    const { error } = await this.client
      .from('campanhas_promocao')
      .delete()
      .eq('id', toUuid(id));

    if (error) throw error;
  }

  public async createConversao(missaoId: string, conv: Omit<CampanhaConversao, 'id'>): Promise<CampanhaConversao> {
    const { data, error } = await this.client.from('campanha_conversoes').insert([{
      missao_id: toUuid(missaoId),
      campanha_id: toUuid(conv.campanha_id),
      benfeitor_id: toUuid(conv.benfeitor_id),
      data: conv.data
    }]).select().single();

    if (error) throw error;
    return data;
  }

  // === AUTOMATIC NOTIFICATIONS OF ANNIVERSARY ===
  public async gerarNotificacoesAniversario(missaoId: MissaoFilter): Promise<void> {
    if (Array.isArray(missaoId)) {
      // As missões são independentes entre si — processa todas em paralelo,
      // em vez de esperar uma terminar para começar a próxima.
      await Promise.all(missaoId.map(mId => this.gerarNotificacoesAniversario(mId)));
      return;
    }
    if (!missaoId || missaoId === 'all') return;
    const hoje = new Date();
    const mesHoje = hoje.getMonth() + 1;
    const anoHoje = hoje.getFullYear();

    const { data: benfeitores, error } = await this.client
      .from('benfeitores')
      .select('*')
      .eq('missao_id', toUuid(missaoId))
      .eq('status', 'ativo');

    if (error || !benfeitores) return;

    // Antes: 1 consulta (checar existente) + possivelmente 1 inserção, POR CADA
    // benfeitor aniversariante do mês, uma de cada vez (N+1). Com dezenas de
    // benfeitores isso significava dezenas de idas e vindas seriais ao banco
    // toda vez que o app abria. Agora: no máximo 2 consultas no total, não
    // importa quantos benfeitores tenham aniversário.
    const aniversariantes = benfeitores.filter(b => {
      if (!b.data_nascimento) return false;
      const bMes = Number(b.data_nascimento.split('-')[1]);
      return bMes === mesHoje;
    });

    if (aniversariantes.length === 0) return;

    const dataGatilhoPrefix = `${anoHoje}-${String(mesHoje).padStart(2, '0')}`;
    const idsAniversariantes = aniversariantes.map(b => b.id);

    const { data: existentes } = await this.client
      .from('notificacoes_pendentes')
      .select('benfeitor_id')
      .eq('missao_id', toUuid(missaoId))
      .eq('tipo', 'aniversario')
      .in('benfeitor_id', idsAniversariantes)
      .like('data_gatilho', `${dataGatilhoPrefix}-%`);

    const idsComNotificacao = new Set((existentes || []).map(n => n.benfeitor_id));

    const novasNotificacoes = aniversariantes
      .filter(b => !idsComNotificacao.has(b.id))
      .map(b => {
        const [, , bDiaStr] = b.data_nascimento!.split('-');
        return {
          missao_id: toUuid(missaoId),
          benfeitor_id: b.id,
          tipo: 'aniversario',
          data_gatilho: `${dataGatilhoPrefix}-${bDiaStr.padStart(2, '0')}`,
          status: 'pendente'
        };
      });

    if (novasNotificacoes.length > 0) {
      await this.client.from('notificacoes_pendentes').insert(novasNotificacoes);
    }
  }

  // === STATS DO DASHBOARD ===
  public async getDashboardStats(missaoId: MissaoFilter): Promise<DashboardStats> {
    // As 5 tabelas necessárias são buscadas EM PARALELO.
    // Antes eram 5 chamadas em série ao Supabase (uma esperando a outra terminar),
    // o que multiplicava o tempo de resposta deste endpoint por ~5.
    const [benfeitores, benfeitorias, tipos, conversoes, campanhas] = await Promise.all([
      this.getBenfeitores(missaoId),
      this.getBenfeitorias(missaoId),
      this.getTipos(),
      this.getConversoes(missaoId),
      this.getCampanhas(missaoId),
    ]);

    return this.buildDashboardStats(benfeitores, benfeitorias, tipos, conversoes, campanhas);
  }

  // Função pura: recebe dados já carregados e só faz o cálculo.
  // Extraída de getDashboardStats para ser reaproveitada pelo endpoint /api/bootstrap,
  // que já buscou essas mesmas tabelas uma única vez (evita buscar tudo de novo).
  public buildDashboardStats(
    benfeitores: Benfeitor[],
    benfeitorias: Benfeitoria[],
    tipos: TipoBenfeitoria[],
    conversoes: CampanhaConversao[],
    campanhas: CampanhaPromocao[]
  ): DashboardStats {
    // 1. Total ativos/inativos
    const totalAtivos = benfeitores.filter(x => x.status === 'ativo').length;
    const totalInativos = benfeitores.filter(x => x.status === 'inativo').length;

    // 2. Novos benfeitores por semestre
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
      const parts = d.data.split('-');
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

    // 5. LTV por benfeitor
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

    // Ticket médio por benfeitor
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

    // 8. Distribuição geográfica
    const geoMap: Record<string, number> = {};
    for (const b of benfeitores) {
      let regiao = 'Não informado';
      if (b.endereco) {
        const parts = b.endereco.split('-');
        if (parts.length > 1) {
          const subparts = parts[0].split(',');
          if (subparts.length > 1) {
            regiao = subparts[1].trim();
          } else {
            regiao = parts[0].trim();
          }
        } else {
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

    // 9. Taxa de retenção/churn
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

    // 10. Fila de reengajamento
    const filaReengajamento = ativos.map(b => {
      const doacoesB = benfeitorias.filter(x => x.benfeitor_id === b.id && x.tipo_id === tipoDinheiro?.id && x.valor);
      const datas = doacoesB.map(x => new Date(x.data));
      
      let dataUltimaDoacao: string | null = null;
      let diasSemDoacao = 999;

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
    .filter(x => x.diasSemDoacao > 30)
    .sort((a, b) => b.diasSemDoacao - a.diasSemDoacao);

    return {
      totalAtivos,
      totalInativos,
      novosPorSemestre,
      doacoesPorMes,
      distribuicaoTipo,
      ticketMedio,
      taxaRetencao,
      ltvTopBenefactors: ltvTopBenefactors.slice(0, 10),
      aniversariantesMes,
      distribuicaoGeografica,
      filaReengajamento,
      retornoCampanhas
    };
  }

  // === UPLOADS PARA SUPABASE STORAGE ===
  // Uploads para buckets PRIVADOS. Retornam o CAMINHO do objeto (não uma URL):
  // é o que fica salvo no banco; as URLs assinadas são geradas na leitura.
  private static readonly FOTO_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic'];
  private static readonly AUDIO_EXTS = ['mpeg', 'mp3', 'mp4', 'm4a', 'wav', 'ogg', 'webm', 'aac'];
  private static readonly FOTO_MAX_BYTES = 5 * 1024 * 1024;
  private static readonly AUDIO_MAX_BYTES = 25 * 1024 * 1024;

  private decodificarBase64(base64Data: string): Uint8Array {
    const raw = atob(base64Data);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  public async uploadFoto(base64WithHeader: string): Promise<string> {
    const match = base64WithHeader.match(/^data:image\/(\w+);base64,(.+)$/);
    if (!match) throw new Error('Formato de imagem inválido');
    const ext = match[1].toLowerCase();
    if (!SupabaseDB.FOTO_EXTS.includes(ext)) throw new Error('Tipo de imagem não permitido');
    const fileData = this.decodificarBase64(match[2]);
    if (fileData.length > SupabaseDB.FOTO_MAX_BYTES) throw new Error('Imagem maior que 5 MB');
    const fileName = `foto_${crypto.randomUUID()}.${ext}`;

    const { error } = await this.client.storage
      .from('fotos-benfeitores')
      .upload(fileName, fileData, { contentType: `image/${ext}`, upsert: false });
    if (error) throw error;
    return fileName;
  }

  public async uploadAudio(base64WithHeader: string): Promise<string> {
    const match = base64WithHeader.match(/^data:audio\/(\w+);base64,(.+)$/);
    if (!match) throw new Error('Formato de áudio inválido');
    const ext = match[1].toLowerCase();
    if (!SupabaseDB.AUDIO_EXTS.includes(ext)) throw new Error('Tipo de áudio não permitido');
    const fileData = this.decodificarBase64(match[2]);
    if (fileData.length > SupabaseDB.AUDIO_MAX_BYTES) throw new Error('Áudio maior que 25 MB');
    const fileName = `audio_${crypto.randomUUID()}.${ext}`;

    const { error } = await this.client.storage
      .from('audios-ligacoes')
      .upload(fileName, fileData, { contentType: `audio/${ext}`, upsert: false });
    if (error) throw error;
    return fileName;
  }

  // === CONFIGURAÇÕES ===
  public async getSettings(missaoId: string): Promise<{ wopsh_api_url: string; wopsh_api_key: string }> {
    try {
      const { data, error } = await this.client
        .from('configuracoes')
        .select('*')
        .eq('missao_id', toUuid(missaoId))
        .maybeSingle();

      if (data && !error) {
        return {
          wopsh_api_url: data.wopsh_api_url || 'https://wopsh.pages.dev/api/membros',
          wopsh_api_key: data.wopsh_api_key || 'wopsh-secret-key-123'
        };
      }
    } catch (e) {
      console.warn('[Supabase] Erro ao carregar configuracoes. Usando defaults.', e);
    }
    
    return {
      wopsh_api_url: 'https://wopsh.pages.dev/api/membros',
      wopsh_api_key: 'wopsh-secret-key-123'
    };
  }

  public async setSettings(missaoId: string, wopsh_api_url: string, wopsh_api_key: string): Promise<void> {
    try {
      const { error } = await this.client
        .from('configuracoes')
        .upsert({
          missao_id: toUuid(missaoId),
          wopsh_api_url,
          wopsh_api_key
        });
      if (error) throw error;
    } catch (e: any) {
      console.error('[Supabase] Erro ao salvar configurações no banco de dados:', e.message);
      throw e;
    }
  }
}
