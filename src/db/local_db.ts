import fs from 'node:fs';
import path from 'node:path';
import { 
  Benfeitor, TipoBenfeitoria, Benfeitoria, Interacao, Oracao, 
  MensagemPadrao, MembroObra, NotificacaoPendente, EnvioMensal, 
  CampanhaPromocao, CampanhaConversao, DashboardStats, StatusBenfeitor,
  StatusNotificacao, StatusEnvio
} from '../types.js';

const DB_DIR = path.join(process.cwd(), 'src', 'db');
const DB_FILE = path.join(DB_DIR, 'db.json');

interface Schema {
  benfeitores: Benfeitor[];
  tipos_benfeitoria: TipoBenfeitoria[];
  benfeitorias: Benfeitoria[];
  interacoes: Interacao[];
  oracoes: Oracao[];
  mensagens_padrao: MensagemPadrao[];
  membros_obra: MembroObra[];
  notificacoes_pendentes: NotificacaoPendente[];
  envios_mensais: EnvioMensal[];
  campanhas_promocao: CampanhaPromocao[];
  campanha_conversoes: CampanhaConversao[];
  settings: {
    wopsh_api_url: string;
    wopsh_api_key: string;
  };
}

const DEFAULT_TIPOS: TipoBenfeitoria[] = [
  { id: 't1', nome: 'Dinheiro' },
  { id: 't2', nome: 'Alimentos' },
  { id: 't3', nome: 'Materiais' },
  { id: 't4', nome: 'Serviços' },
  { id: 't5', nome: 'Oração' }
];

const DEFAULT_MENSAGENS: MensagemPadrao[] = [
  {
    id: 'm1',
    tipo: 'aniversario',
    titulo: 'Aniversário - Benfeitor Shalom',
    corpo: 'Olá, {{nome}}! A Comunidade Shalom deseja a você um feliz aniversário! Hoje rezamos especialmente por suas intenções e agradecemos imensamente a sua fidelidade como benfeitor Shalom. Que a paz de Cristo Jesus inunde o seu lar e o seu coração! Parabéns e Shalom!',
    ativo: true
  },
  {
    id: 'm2',
    tipo: 'oracao',
    titulo: 'Compromisso de Intercessão',
    corpo: 'Querido(a) {{nome}}, hoje nossa comunidade reza especialmente pelas suas intenções: "{{conteudo}}". É uma alegria ter você conosco nesta obra de evangelização. Que o Senhor lhe abençoe abundantemente! Shalom!',
    ativo: true
  },
  {
    id: 'm3',
    tipo: 'mensal_membro',
    titulo: 'Carta de Oração Mensal (Membros da Obra)',
    corpo: 'Caro(a) membro da obra, segue o conteúdo de oração e partilha deste mês de {{data}}. Rezemos juntos por nossos benfeitores nesta jornada de evangelização. Conteúdo: {{conteudo}}.',
    ativo: true
  }
];

const DEFAULT_CAMPANHAS: CampanhaPromocao[] = [
  { id: 'c1', nome: 'Campanha Benfeitor da Paz 2026', canal: 'Rádio e Redes Sociais', data_inicio: '2026-01-01', data_fim: '2026-06-30' },
  { id: 'c2', nome: 'Ação Solidária de Natal 2025', canal: 'Eventos Paroquiais', data_inicio: '2025-11-01', data_fim: '2025-12-25' },
  { id: 'c3', nome: 'Quaresma Sem Fome 2026', canal: 'Panfletagem e Missas', data_inicio: '2026-02-18', data_fim: '2026-04-05' }
];

function seedData(): Schema {
  const benfeitores: Benfeitor[] = [
    { id: 'b1', nome: 'Maria de Fátima Silva', email: 'maria.fatima@email.com', telefone: '(85) 99123-4567', endereco: 'Rua Nunes Valente, 1200 - Aldeota, Fortaleza - CE', data_nascimento: '1975-07-12', data_cadastro: '2025-01-10T10:00:00.000Z', status: 'ativo', origem: 'Campanha Benfeitor da Paz' },
    { id: 'b2', nome: 'José Alencar Bezerra', email: 'jose.alencar@email.com', telefone: '(85) 98876-5432', endereco: 'Av. Dom Luís, 300 - Meireles, Fortaleza - CE', data_nascimento: '1962-07-25', data_cadastro: '2025-02-15T11:30:00.000Z', status: 'ativo', origem: 'Rádio Shalom' },
    { id: 'b3', nome: 'Francisca Chagas Sousa', email: 'chagas.fran@email.com', telefone: '(85) 98765-1234', endereco: 'Rua Padre Valdevino, 450 - Fátima, Fortaleza - CE', data_nascimento: '1988-03-05', data_cadastro: '2025-03-01T09:15:00.000Z', status: 'ativo', origem: 'Ação de Natal 2025' },
    { id: 'b4', nome: 'Teresa de Jesus Oliveira', email: 'teresa.jesus@email.com', telefone: '(85) 99654-9876', endereco: 'Rua Barbosa de Freitas, 789 - Aldeota, Fortaleza - CE', data_nascimento: '1955-09-18', data_cadastro: '2025-01-20T14:45:00.000Z', status: 'ativo', origem: 'Indicação de Membro' },
    { id: 'b5', nome: 'Antônio Carlos Mendes', email: 'antonio.mendes@email.com', telefone: '(85) 98111-2222', endereco: 'Av. Washington Soares, 4500 - Edson Queiroz, Fortaleza - CE', data_nascimento: '1980-07-02', data_cadastro: '2025-04-10T16:20:00.000Z', status: 'ativo', origem: 'Redes Sociais' },
    { id: 'b6', nome: 'Ana Clara Santos', email: 'ana.clara@email.com', telefone: '(85) 99222-3333', endereco: 'Rua Major Facundo, 200 - Centro, Fortaleza - CE', data_nascimento: '1992-11-23', data_cadastro: '2025-05-18T08:00:00.000Z', status: 'ativo', origem: 'Eventos' },
    { id: 'b7', nome: 'Benedito Bento Costa', email: 'benedito.costa@email.com', telefone: '(85) 98555-4444', endereco: 'Av. Eusébio de Queiroz, 1500 - Centro, Eusébio - CE', data_nascimento: '1968-07-14', data_cadastro: '2025-06-01T10:10:00.000Z', status: 'ativo', origem: 'Campanha Benfeitor da Paz' },
    { id: 'b8', nome: 'Rita de Cássia Rocha', email: 'rita.rocha@email.com', telefone: '(85) 98888-7777', endereco: 'Rua Jovita Feitosa, 850 - Parquelândia, Fortaleza - CE', data_nascimento: '1970-05-22', data_cadastro: '2025-02-28T15:30:00.000Z', status: 'ativo', origem: 'Ação de Natal 2025' },
    { id: 'b9', nome: 'Inácio de Loyola Neto', email: 'inacio.loyola@email.com', telefone: '(85) 98777-6666', endereco: 'Rua 24 de Maio, 100 - Centro, Fortaleza - CE', data_nascimento: '1985-10-31', data_cadastro: '2025-07-05T11:00:00.000Z', status: 'ativo', origem: 'Quaresma Sem Fome' },
    { id: 'b10', nome: 'Clara de Assis Lima', email: 'clara.assis@email.com', telefone: '(85) 99333-4444', endereco: 'Rua Coronel Correia, 120 - Centro, Caucaia - CE', data_nascimento: '1995-08-11', data_cadastro: '2025-08-20T14:00:00.000Z', status: 'inativo', origem: 'Eventos' },
    { id: 'b11', nome: 'Geraldo Magela Souza', email: 'geraldo.magela@email.com', telefone: '(85) 98123-9999', endereco: 'Av. Bezerra de Menezes, 1800 - São Gerardo, Fortaleza - CE', data_nascimento: '1964-12-15', data_cadastro: '2024-06-10T09:00:00.000Z', status: 'inativo', origem: 'Rádio Shalom' },
    { id: 'b12', nome: 'Tarcísio Meira Filho', email: 'tarcisio.meira@email.com', telefone: '(85) 98222-1111', endereco: 'Rua Frei Mansueto, 150 - Varjota, Fortaleza - CE', data_nascimento: '1979-02-28', data_cadastro: '2024-08-12T10:00:00.000Z', status: 'ativo', origem: 'Indicação de Membro' }
  ];

  const benfeitorias: Benfeitoria[] = [
    // b1: Maria de Fátima Silva (LTV expressivo)
    { id: 'do1', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Janeira', data: '2026-01-15' },
    { id: 'do2', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Fevereiro', data: '2026-02-15' },
    { id: 'do3', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Março', data: '2026-03-15' },
    { id: 'do4', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Abril', data: '2026-04-15' },
    { id: 'do5', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Maio', data: '2026-05-15' },
    { id: 'do6', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Junho', data: '2026-06-15' },
    { id: 'do7', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Julho', data: '2026-07-10' },

    // b2: José Alencar Bezerra
    { id: 'do8', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Fevereiro', data: '2026-02-20' },
    { id: 'do9', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Março', data: '2026-03-20' },
    { id: 'do10', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Abril', data: '2026-04-20' },
    { id: 'do11', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Maio', data: '2026-05-20' },
    { id: 'do12', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Junho', data: '2026-06-20' },
    
    // b3: Francisca Chagas Sousa
    { id: 'do13', benfeitor_id: 'b3', tipo_id: 't1', valor: 50, descricao: 'Dízimo Mensal Março', data: '2026-03-10' },
    { id: 'do14', benfeitor_id: 'b3', tipo_id: 't1', valor: 50, descricao: 'Dízimo Mensal Abril', data: '2026-04-10' },
    { id: 'do15', benfeitor_id: 'b3', tipo_id: 't2', valor: 0, descricao: 'Doação de Cesta Básica para os pobres', data: '2026-05-02' },
    { id: 'do16', benfeitor_id: 'b3', tipo_id: 't1', valor: 50, descricao: 'Dízimo Mensal Maio', data: '2026-05-10' },
    { id: 'do17', benfeitor_id: 'b3', tipo_id: 't1', valor: 50, descricao: 'Dízimo Mensal Junho', data: '2026-06-10' },

    // b4: Teresa de Jesus Oliveira (Alimentos, Oração)
    { id: 'do18', benfeitor_id: 'b4', tipo_id: 't1', valor: 200, descricao: 'Contribuição Benfeitor de Janeiro', data: '2026-01-22' },
    { id: 'do19', benfeitor_id: 'b4', tipo_id: 't1', valor: 200, descricao: 'Contribuição Benfeitor de Março', data: '2026-03-25' },
    { id: 'do20', benfeitor_id: 'b4', tipo_id: 't1', valor: 200, descricao: 'Contribuição Benfeitor de Maio', data: '2026-05-22' },
    { id: 'do21', benfeitor_id: 'b4', tipo_id: 't5', valor: 0, descricao: 'Compromisso diário de oração por vocações', data: '2026-06-01' },

    // b5: Antônio Carlos Mendes
    { id: 'do22', benfeitor_id: 'b5', tipo_id: 't1', valor: 300, descricao: 'Doação para Obras Sociais', data: '2026-04-12' },
    { id: 'do23', benfeitor_id: 'b5', tipo_id: 't1', valor: 300, descricao: 'Doação para Obras Sociais', data: '2026-05-15' },
    { id: 'do24', benfeitor_id: 'b5', tipo_id: 't1', valor: 300, descricao: 'Doação para Obras Sociais', data: '2026-06-15' },
    { id: 'do25', benfeitor_id: 'b5', tipo_id: 't1', valor: 300, descricao: 'Doação para Obras Sociais', data: '2026-07-12' },

    // b6: Ana Clara Santos
    { id: 'do26', benfeitor_id: 'b6', tipo_id: 't1', valor: 80, descricao: 'Contribuição Mensal Maio', data: '2026-05-20' },
    { id: 'do27', benfeitor_id: 'b6', tipo_id: 't1', valor: 80, descricao: 'Contribuição Mensal Junho', data: '2026-06-18' },
    { id: 'do28', benfeitor_id: 'b6', tipo_id: 't4', valor: 0, descricao: 'Prestação de Serviço de Assessoria Jurídica voluntária', data: '2026-07-02' },

    // b7: Benedito Bento Costa
    { id: 'do29', benfeitor_id: 'b7', tipo_id: 't1', valor: 120, descricao: 'Fidelidade Mensal Junho', data: '2026-06-05' },
    { id: 'do30', benfeitor_id: 'b7', tipo_id: 't1', valor: 120, descricao: 'Fidelidade Mensal Julho', data: '2026-07-05' },

    // b8: Rita de Cássia Rocha
    { id: 'do31', benfeitor_id: 'b8', tipo_id: 't1', valor: 50, descricao: 'Contribuição Trimestral Março', data: '2026-03-05' },
    { id: 'do32', benfeitor_id: 'b8', tipo_id: 't3', valor: 0, descricao: 'Doação de 5 fardos de copos descartáveis', data: '2026-05-15' },
    { id: 'do33', benfeitor_id: 'b8', tipo_id: 't1', valor: 50, descricao: 'Contribuição Trimestral Junho', data: '2026-06-05' },

    // b9: Inácio de Loyola Neto (Novo, contribuiu em Julho)
    { id: 'do34', benfeitor_id: 'b9', tipo_id: 't1', valor: 100, descricao: 'Primeira contribuição - Campanha Quaresma', data: '2026-07-06' },

    // b12: Tarcísio Meira Filho (Não contribui há 6 meses - Fila de reengajamento!)
    { id: 'do35', benfeitor_id: 'b12', tipo_id: 't1', valor: 150, descricao: 'Contribuição Avulsa', data: '2025-10-15' },
    { id: 'do36', benfeitor_id: 'b12', tipo_id: 't1', valor: 150, descricao: 'Contribuição Avulsa', data: '2025-11-15' },
    { id: 'do37', benfeitor_id: 'b12', tipo_id: 't1', valor: 150, descricao: 'Última Contribuição', data: '2025-12-15' }
  ];

  const interacoes: Interacao[] = [
    {
      id: 'i1',
      benfeitor_id: 'b1',
      data: '2026-07-05T14:30:00.000Z',
      canal: 'ligacao',
      resumo: 'Ligação de agradecimento pela contribuição de junho e felicitação prévia do aniversário.',
      transcricao_completa: 'Atendente: Olá Dona Maria de Fátima, tudo bem? Aqui é o Pedro da Comunidade Shalom. Ligamos para agradecer o seu carinho e doação no mês passado. E também para desejar um feliz aniversário antecipado, pois vimos que seu aniversário é agora dia 12 de julho!\nMaria: Oh meu filho, que alegria ouvir você! Muito obrigada pela lembrança e pelas orações. Eu amo ajudar essa obra de Deus. Rezem por mim e pela minha saúde.\nAtendente: Com certeza Dona Maria, anotamos seu pedido de oração aqui e colocaremos na nossa capela. Shalom!\nMaria: Amém, meu filho. Shalom!',
      audio_url: '/mock-audios/ligacao-b1.mp3'
    },
    {
      id: 'i2',
      benfeitor_id: 'b3',
      data: '2026-06-15T10:00:00.000Z',
      canal: 'whatsapp',
      resumo: 'Contato via Whatsapp enviando comprovante de dízimo e pedindo oração pela cirurgia do esposo.',
      transcricao_completa: undefined,
      audio_url: undefined
    },
    {
      id: 'i3',
      benfeitor_id: 'b12',
      data: '2026-05-20T16:00:00.000Z',
      canal: 'ligacao',
      resumo: 'Tentativa de reengajamento. Benfeitor informou que passou por dificuldades financeiras mas deseja retornar em breve.',
      transcricao_completa: 'Atendente: Olá Tarcísio, tudo bem? Como vai? É o Lucas da Comunidade Shalom. Fazia um tempinho que não nos falávamos.\nTarcísio: Olá Lucas! Pois é, meu irmão. Eu tive uns problemas de saúde na família e acabei tendo que cortar alguns gastos, por isso parei as contribuições.\nAtendente: Entendemos perfeitamente, Tarcísio. A saúde em primeiro lugar. Saiba que continuamos rezando por você e sua família. Sinta-se abraçado.\nTarcísio: Muito obrigado pela compreensão. Assim que as coisas melhorarem, quero voltar a contribuir de coração. Fiquem com Deus.',
      audio_url: undefined
    }
  ];

  const oracoes: Oracao[] = [
    { id: 'or1', benfeitor_id: 'b1', conteudo: 'Pela cura da minha osteoporose e pela harmonia da minha família, em especial meus filhos.', data: '2026-07-05' },
    { id: 'or2', benfeitor_id: 'b3', conteudo: 'Pela cirurgia cardíaca do meu esposo, Sr. Antônio, marcada para o próximo mês.', data: '2026-06-15' },
    { id: 'or3', benfeitor_id: 'b12', conteudo: 'Por emprego estável para meu filho Tarcísio Júnior.', data: '2025-11-15' }
  ];

  const membros_obra: MembroObra[] = [
    { id: 'membro1', nome: 'Felipe Ribeiro Cruz', ref_externo_id: 'wop-01', telefone: '(85) 99777-1122', email: 'felipe.cruz@wopsh.pages.dev', data_sincronizacao: '2026-07-13T09:00:00.000Z' },
    { id: 'membro2', nome: 'Gabriela Vasconcelos', ref_externo_id: 'wop-02', telefone: '(85) 98888-2233', email: 'gabriela.v@wopsh.pages.dev', data_sincronizacao: '2026-07-13T09:00:00.000Z' },
    { id: 'membro3', nome: 'Rodrigo Medeiros', ref_externo_id: 'wop-03', telefone: '(85) 98111-4455', email: 'rodrigo.m@wopsh.pages.dev', data_sincronizacao: '2026-07-13T09:00:00.000Z' }
  ];

  const campanha_conversoes: CampanhaConversao[] = [
    { id: 'con1', campanha_id: 'c1', benfeitor_id: 'b1', data: '2025-01-10' },
    { id: 'con2', campanha_id: 'c1', benfeitor_id: 'b7', data: '2025-06-01' },
    { id: 'con3', campanha_id: 'c2', benfeitor_id: 'b3', data: '2025-11-01' },
    { id: 'con4', campanha_id: 'c2', benfeitor_id: 'b8', data: '2025-12-05' },
    { id: 'con5', campanha_id: 'c3', benfeitor_id: 'b9', data: '2026-03-10' }
  ];

  const notificacoes_pendentes: NotificacaoPendente[] = [
    { id: 'n1', benfeitor_id: 'b1', tipo: 'aniversario', data_gatilho: '2026-07-12', status: 'pendente' },
    { id: 'n2', benfeitor_id: 'b7', tipo: 'aniversario', data_gatilho: '2026-07-14', status: 'pendente' }
  ];

  const envios_mensais: EnvioMensal[] = [];

  return {
    benfeitores,
    tipos_benfeitoria: DEFAULT_TIPOS,
    benfeitorias,
    interacoes,
    oracoes,
    mensagens_padrao: DEFAULT_MENSAGENS,
    membros_obra,
    notificacoes_pendentes,
    envios_mensais,
    campanhas_promocao: DEFAULT_CAMPANHAS,
    campanha_conversoes,
    settings: {
      wopsh_api_url: 'https://wopsh.pages.dev/api/membros',
      wopsh_api_key: 'wopsh-sync-secret-key-1234'
    }
  };
}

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
        return JSON.parse(content);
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
          data_sincronizacao: now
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
          data_sincronizacao: now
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

    // 3. Soma de doações em dinheiro por mês nos últimos 12 meses (terminando em Julho de 2026)
    // Inicializar os últimos 12 meses
    const mesesDoacoes: Record<string, number> = {};
    const dataLimite = new Date('2026-07-15');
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

    // 7. Aniversariantes do mês (Julho)
    const mesAtual = 7; // Julho (conforme local time de 2026-07-14)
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
    // Referência: 2026-07-15
    const refDate = new Date('2026-07-15');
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
  private supabaseDb: SupabaseDB | null = null;

  constructor() {
    this.localDb = new LocalDB();
    const url = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && serviceKey && url !== "" && serviceKey !== "") {
      console.log('[Database] Inicializando adaptador Supabase...');
      this.supabaseDb = new SupabaseDB(url, serviceKey);
      // Semeia se necessário em segundo plano
      this.supabaseDb.ensureSeeded(this.localDb.getRawSchema());
    } else {
      console.log('[Database] Inicializando banco de dados local (JSON)...');
    }
  }

  public getRawSchema() {
    return this.localDb.getRawSchema();
  }

  public async getBenfeitores() {
    if (this.supabaseDb) return this.supabaseDb.getBenfeitores();
    return this.localDb.getBenfeitores();
  }

  public async getTipos() {
    if (this.supabaseDb) return this.supabaseDb.getTipos();
    return this.localDb.getTipos();
  }

  public async getBenfeitorias() {
    if (this.supabaseDb) return this.supabaseDb.getBenfeitorias();
    return this.localDb.getBenfeitorias();
  }

  public async getInteracoes() {
    if (this.supabaseDb) return this.supabaseDb.getInteracoes();
    return this.localDb.getInteracoes();
  }

  public async getOracoes() {
    if (this.supabaseDb) return this.supabaseDb.getOracoes();
    return this.localDb.getOracoes();
  }

  public async getMensagens() {
    if (this.supabaseDb) return this.supabaseDb.getMensagens();
    return this.localDb.getMensagens();
  }

  public async getMembros() {
    if (this.supabaseDb) return this.supabaseDb.getMembros();
    return this.localDb.getMembros();
  }

  public async getNotificacoes() {
    if (this.supabaseDb) return this.supabaseDb.getNotificacoes();
    return this.localDb.getNotificacoes();
  }

  public async getEnvios() {
    if (this.supabaseDb) return this.supabaseDb.getEnvios();
    return this.localDb.getEnvios();
  }

  public async getCampanhas() {
    if (this.supabaseDb) return this.supabaseDb.getCampanhas();
    return this.localDb.getCampanhas();
  }

  public async getConversoes() {
    if (this.supabaseDb) return this.supabaseDb.getConversoes();
    return this.localDb.getConversoes();
  }

  public getSettings() {
    return this.localDb.getSettings();
  }

  public setSettings(wopsh_api_url: string, wopsh_api_key: string) {
    return this.localDb.setSettings(wopsh_api_url, wopsh_api_key);
  }

  public async createBenfeitor(b: any) {
    if (this.supabaseDb) return this.supabaseDb.createBenfeitor(b);
    return this.localDb.createBenfeitor(b);
  }

  public async updateBenfeitor(id: string, updates: any) {
    if (this.supabaseDb) return this.supabaseDb.updateBenfeitor(id, updates);
    return this.localDb.updateBenfeitor(id, updates);
  }

  public async deleteBenfeitor(id: string) {
    if (this.supabaseDb) return this.supabaseDb.deleteBenfeitor(id);
    return this.localDb.deleteBenfeitor(id);
  }

  public async createBenfeitoria(d: any) {
    if (this.supabaseDb) return this.supabaseDb.createBenfeitoria(d);
    return this.localDb.createBenfeitoria(d);
  }

  public async deleteBenfeitoria(id: string) {
    if (this.supabaseDb) return this.supabaseDb.deleteBenfeitoria(id);
    return this.localDb.deleteBenfeitoria(id);
  }

  public async createInteracao(i: any) {
    if (this.supabaseDb) return this.supabaseDb.createInteracao(i);
    return this.localDb.createInteracao(i);
  }

  public async updateInteracao(id: string, updates: any) {
    if (this.supabaseDb) return this.supabaseDb.updateInteracao(id, updates);
    return this.localDb.updateInteracao(id, updates);
  }

  public async createOracao(o: any) {
    if (this.supabaseDb) return this.supabaseDb.createOracao(o);
    return this.localDb.createOracao(o);
  }

  public async deleteOracao(id: string) {
    if (this.supabaseDb) return this.supabaseDb.deleteOracao(id);
    return this.localDb.deleteOracao(id);
  }

  public async createMensagem(m: any) {
    if (this.supabaseDb) return this.supabaseDb.createMensagem(m);
    return this.localDb.createMensagem(m);
  }

  public async updateMensagem(id: string, updates: any) {
    if (this.supabaseDb) return this.supabaseDb.updateMensagem(id, updates);
    return this.localDb.updateMensagem(id, updates);
  }

  public async deleteMensagem(id: string) {
    if (this.supabaseDb) return this.supabaseDb.deleteMensagem(id);
    return this.localDb.deleteMensagem(id);
  }

  public async updateNotificacaoStatus(id: string, status: any) {
    if (this.supabaseDb) return this.supabaseDb.updateNotificacaoStatus(id, status);
    return this.localDb.updateNotificacaoStatus(id, status);
  }

  public async syncMembros(membrosExternos: any) {
    if (this.supabaseDb) return this.supabaseDb.syncMembros(membrosExternos);
    return this.localDb.syncMembros(membrosExternos);
  }

  public async createEnvioMensal(e: any) {
    if (this.supabaseDb) return this.supabaseDb.createEnvioMensal(e);
    return this.localDb.createEnvioMensal(e);
  }

  public async createCampanha(c: any) {
    if (this.supabaseDb) return this.supabaseDb.createCampanha(c);
    return this.localDb.createCampanha(c);
  }

  public async deleteCampanha(id: string) {
    if (this.supabaseDb) return this.supabaseDb.deleteCampanha(id);
    return this.localDb.deleteCampanha(id);
  }

  public async createConversao(conv: any) {
    if (this.supabaseDb) return this.supabaseDb.createConversao(conv);
    return this.localDb.createConversao(conv);
  }

  public async gerarNotificacoesAniversario() {
    if (this.supabaseDb) return this.supabaseDb.gerarNotificacoesAniversario();
    return this.localDb.gerarNotificacoesAniversario();
  }

  public async getDashboardStats() {
    if (this.supabaseDb) return this.supabaseDb.getDashboardStats();
    return this.localDb.getDashboardStats();
  }

  public async uploadFoto(base64: string): Promise<string> {
    if (this.supabaseDb) return this.supabaseDb.uploadFoto(base64);
    return this.localDb.uploadFoto(base64);
  }

  public async uploadAudio(base64: string): Promise<string> {
    if (this.supabaseDb) return this.supabaseDb.uploadAudio(base64);
    return this.localDb.uploadAudio(base64);
  }
}

export const dbInstance = new DatabaseAdapter();
