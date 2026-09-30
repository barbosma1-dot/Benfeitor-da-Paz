import { 
  Benfeitor, TipoBenfeitoria, Benfeitoria, Interacao, Oracao, 
  MensagemPadrao, MembroObra, NotificacaoPendente, EnvioMensal, 
  CampanhaPromocao, CampanhaConversao, LancamentoCB, ComprovanteCB
} from '../types.js';

export interface Schema {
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
  lancamentos_cb: LancamentoCB[];
  comprovantes_cb: ComprovanteCB[];
  settings: {
    wopsh_api_url: string;
    wopsh_api_key: string;
  };
}

export const DEFAULT_TIPOS: TipoBenfeitoria[] = [
  { id: 't1', nome: 'Dinheiro' },
  { id: 't2', nome: 'Alimentos' },
  { id: 't3', nome: 'Materiais' },
  { id: 't4', nome: 'Serviços' },
  { id: 't5', nome: 'Oração' }
];

export const DEFAULT_MENSAGENS: MensagemPadrao[] = [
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

export const DEFAULT_CAMPANHAS: CampanhaPromocao[] = [
  { id: 'c1', nome: 'Campanha Benfeitor da Paz 2026', canal: 'Rádio e Redes Sociais', data_inicio: '2026-01-01', data_fim: '2026-06-30' },
  { id: 'c2', nome: 'Ação Solidária de Natal 2025', canal: 'Eventos Paroquiais', data_inicio: '2025-11-01', data_fim: '2025-12-25' },
  { id: 'c3', nome: 'Quaresma Sem Fome 2026', canal: 'Panfletagem e Missas', data_inicio: '2026-02-18', data_fim: '2026-04-05' }
];

export function seedData(): Schema {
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
    { id: 'do1', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Janeira', data: '2026-01-15' },
    { id: 'do2', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Fevereiro', data: '2026-02-15' },
    { id: 'do3', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Março', data: '2026-03-15' },
    { id: 'do4', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Abril', data: '2026-04-15' },
    { id: 'do5', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Maio', data: '2026-05-15' },
    { id: 'do6', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Junho', data: '2026-06-15' },
    { id: 'do7', benfeitor_id: 'b1', tipo_id: 't1', valor: 150, descricao: 'Contribuição Mensal Julho', data: '2026-07-10' },
    { id: 'do8', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Fevereiro', data: '2026-02-20' },
    { id: 'do9', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Março', data: '2026-03-20' },
    { id: 'do10', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Abril', data: '2026-04-20' },
    { id: 'do11', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Maio', data: '2026-05-20' },
    { id: 'do12', benfeitor_id: 'b2', tipo_id: 't1', valor: 100, descricao: 'Contribuição Mensal Junho', data: '2026-06-20' },
    { id: 'do13', benfeitor_id: 'b3', tipo_id: 't1', valor: 50, descricao: 'Dízimo Mensal Março', data: '2026-03-10' },
    { id: 'do14', benfeitor_id: 'b3', tipo_id: 't1', valor: 50, descricao: 'Dízimo Mensal Abril', data: '2026-04-10' },
    { id: 'do15', benfeitor_id: 'b3', tipo_id: 't2', valor: 0, descricao: 'Doação de Cesta Básica para os pobres', data: '2026-05-02' },
    { id: 'do16', benfeitor_id: 'b3', tipo_id: 't1', valor: 50, descricao: 'Dízimo Mensal Maio', data: '2026-05-10' },
    { id: 'do17', benfeitor_id: 'b3', tipo_id: 't1', valor: 50, descricao: 'Dízimo Mensal Junho', data: '2026-06-10' },
    { id: 'do18', benfeitor_id: 'b4', tipo_id: 't1', valor: 200, descricao: 'Contribuição Benfeitor de Janeiro', data: '2026-01-22' },
    { id: 'do19', benfeitor_id: 'b4', tipo_id: 't1', valor: 200, descricao: 'Contribuição Benfeitor de Março', data: '2026-03-25' },
    { id: 'do20', benfeitor_id: 'b4', tipo_id: 't1', valor: 200, descricao: 'Contribuição Benfeitor de Maio', data: '2026-05-22' },
    { id: 'do21', benfeitor_id: 'b4', tipo_id: 't5', valor: 0, descricao: 'Compromisso diário de oração por vocações', data: '2026-06-01' },
    { id: 'do22', benfeitor_id: 'b5', tipo_id: 't1', valor: 300, descricao: 'Doação para Obras Sociais', data: '2026-04-12' },
    { id: 'do23', benfeitor_id: 'b5', tipo_id: 't1', valor: 300, descricao: 'Doação para Obras Sociais', data: '2026-05-15' },
    { id: 'do24', benfeitor_id: 'b5', tipo_id: 't1', valor: 300, descricao: 'Doação para Obras Sociais', data: '2026-06-15' },
    { id: 'do25', benfeitor_id: 'b5', tipo_id: 't1', valor: 300, descricao: 'Doação para Obras Sociais', data: '2026-07-12' },
    { id: 'do26', benfeitor_id: 'b6', tipo_id: 't1', valor: 80, descricao: 'Contribuição Mensal Maio', data: '2026-05-20' },
    { id: 'do27', benfeitor_id: 'b6', tipo_id: 't1', valor: 80, descricao: 'Contribuição Mensal Junho', data: '2026-06-18' },
    { id: 'do28', benfeitor_id: 'b6', tipo_id: 't4', valor: 0, descricao: 'Prestação de Serviço de Assessoria Jurídica voluntária', data: '2026-07-02' },
    { id: 'do29', benfeitor_id: 'b7', tipo_id: 't1', valor: 120, descricao: 'Fidelidade Mensal Junho', data: '2026-06-05' },
    { id: 'do30', benfeitor_id: 'b7', tipo_id: 't1', valor: 120, descricao: 'Fidelidade Mensal Julho', data: '2026-07-05' },
    { id: 'do31', benfeitor_id: 'b8', tipo_id: 't1', valor: 50, descricao: 'Contribuição Trimestral Março', data: '2026-03-05' },
    { id: 'do32', benfeitor_id: 'b8', tipo_id: 't3', valor: 0, descricao: 'Doação de 5 fardos de copos descartáveis', data: '2026-05-15' },
    { id: 'do33', benfeitor_id: 'b8', tipo_id: 't1', valor: 50, descricao: 'Contribuição Trimestral Junho', data: '2026-06-05' },
    { id: 'do34', benfeitor_id: 'b9', tipo_id: 't1', valor: 100, descricao: 'Primeira contribuição - Campanha Quaresma', data: '2026-07-06' },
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
      transcricao_completa: 'Atendente: Olá Dona Maria de Fátima, tudo bem? Aqui é o Pedro da Comunidade Shalom. Ligamos para agradecer o seu carinho e doação no mês passado. E também para desejar um feliz aniversário antecipado, pois vimos que seu aniversário é agora dia 12 de julho!\nMaria: Oh meu filho, que alegria ouvir você! Muito obrigada pela lembrança e pelas orações. Eu amo ajudar essa obra de Deus. Rezem por mi e pela minha saúde.\nAtendente: Com certeza Dona Maria, anotamos seu pedido de oração aqui e colocaremos na nossa capela. Shalom!\nMaria: Amém, meu filho. Shalom!',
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
    { id: 'membro1', nome: 'Felipe Ribeiro Cruz', ref_externo_id: 'wop-01', telefone: '(85) 99777-1122', email: 'felipe.cruz@wopsh.pages.dev', data_sincronizacao: '2026-07-13T09:00:00.000Z', situacao: 'ativo', is_formador_comunitario: false, is_formador_assistente: false, is_formador_pessoal: false, is_pastor_grupo: false, is_nucleo_grupo: false, is_acompanhador_vocacional: false, is_vocacionado: false },
    { id: 'membro2', nome: 'Gabriela Vasconcelos', ref_externo_id: 'wop-02', telefone: '(85) 98888-2233', email: 'gabriela.v@wopsh.pages.dev', data_sincronizacao: '2026-07-13T09:00:00.000Z', situacao: 'ativo', is_formador_comunitario: false, is_formador_assistente: false, is_formador_pessoal: false, is_pastor_grupo: false, is_nucleo_grupo: false, is_acompanhador_vocacional: false, is_vocacionado: false },
    { id: 'membro3', nome: 'Rodrigo Medeiros', ref_externo_id: 'wop-03', telefone: '(85) 98111-4455', email: 'rodrigo.m@wopsh.pages.dev', data_sincronizacao: '2026-07-13T09:00:00.000Z', situacao: 'ativo', is_formador_comunitario: false, is_formador_assistente: false, is_formador_pessoal: false, is_pastor_grupo: false, is_nucleo_grupo: false, is_acompanhador_vocacional: false, is_vocacionado: false }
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
    lancamentos_cb: [],
    comprovantes_cb: [],
    settings: {
      wopsh_api_url: 'https://wopsh.pages.dev/api/membros',
      wopsh_api_key: 'wopsh-sync-secret-key-1234'
    }
  };
}
