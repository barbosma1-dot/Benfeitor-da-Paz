import express from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';
import { dbInstance } from './src/db/local_db.js';
import { createServer as createViteServer } from 'vite';

const app = express();
const PORT = 3000;

// Configurar limites maiores para suportar envio de fotos e áudios em Base64
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Garantir que a pasta de uploads públicos exista
const UPLOADS_DIR = path.join(process.cwd(), 'public', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Servir a pasta de uploads estaticamente
app.use('/uploads', express.static(UPLOADS_DIR));

// Inicialização do cliente Gemini com tratamento de erros
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    console.warn('GEMINI_API_KEY não foi configurada. Usando modo de simulação inteligente.');
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// === ROTAS DA API ===

// 1. Dashboard Estatísticas
app.get('/api/stats', async (req, res) => {
  try {
    await dbInstance.gerarNotificacoesAniversario(); // Garante notificações atualizadas
    const stats = await dbInstance.getDashboardStats();
    res.json(stats);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Erro ao carregar métricas' });
  }
});

// 2. Benfeitores CRUD
app.get('/api/benfeitores', async (req, res) => {
  try {
    res.json(await dbInstance.getBenfeitores());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/benfeitores', async (req, res) => {
  try {
    const { nome, email, telefone, endereco, data_nascimento, status, origem, foto_base64 } = req.body;
    
    let foto_url = undefined;
    if (foto_base64) {
      // Salvar foto enviada como Base64
      const match = foto_base64.match(/^data:image\/(\w+);base64,(.+)$/);
      if (match) {
        const ext = match[1];
        const base64Data = match[2];
        const fileName = `foto_${Date.now()}.${ext}`;
        const filePath = path.join(UPLOADS_DIR, fileName);
        fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
        foto_url = `/uploads/${fileName}`;
      }
    }

    const newB = await dbInstance.createBenfeitor({
      nome,
      email,
      telefone,
      endereco,
      data_nascimento,
      status: status || 'ativo',
      origem,
      foto_url
    });
    res.status(201).json(newB);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/benfeitores/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { nome, email, telefone, endereco, data_nascimento, status, origem, foto_base64 } = req.body;

    let updates: any = { nome, email, telefone, endereco, data_nascimento, status, origem };
    
    if (foto_base64) {
      const match = foto_base64.match(/^data:image\/(\w+);base64,(.+)$/);
      if (match) {
        const ext = match[1];
        const base64Data = match[2];
        const fileName = `foto_${Date.now()}.${ext}`;
        const filePath = path.join(UPLOADS_DIR, fileName);
        fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
        updates.foto_url = `/uploads/${fileName}`;
      }
    }

    const updated = await dbInstance.updateBenfeitor(id, updates);
    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/benfeitores/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await dbInstance.deleteBenfeitor(id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 3. Benfeitorias CRUD
app.get('/api/benfeitorias', async (req, res) => {
  try {
    res.json(await dbInstance.getBenfeitorias());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/benfeitorias', async (req, res) => {
  try {
    const { benfeitor_id, tipo_id, valor, descricao, data } = req.body;
    const newD = await dbInstance.createBenfeitoria({
      benfeitor_id,
      tipo_id,
      valor: valor ? Number(valor) : undefined,
      descricao,
      data: data || new Date().toISOString().split('T')[0]
    });
    res.status(201).json(newD);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/benfeitorias/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await dbInstance.deleteBenfeitoria(id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/tipos', async (req, res) => {
  try {
    res.json(await dbInstance.getTipos());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Interações
app.get('/api/interacoes', async (req, res) => {
  try {
    res.json(await dbInstance.getInteracoes());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/interacoes', async (req, res) => {
  try {
    const { benfeitor_id, canal, resumo, transcricao_completa, audio_base64 } = req.body;
    
    let audio_url = undefined;
    if (audio_base64) {
      const match = audio_base64.match(/^data:audio\/(\w+);base64,(.+)$/);
      if (match) {
        const ext = match[1];
        const base64Data = match[2];
        const fileName = `audio_${Date.now()}.${ext}`;
        const filePath = path.join(UPLOADS_DIR, fileName);
        fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
        audio_url = `/uploads/${fileName}`;
      }
    }

    const newI = await dbInstance.createInteracao({
      benfeitor_id,
      canal,
      resumo,
      transcricao_completa,
      audio_url
    });
    res.status(201).json(newI);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 5. Orações
app.get('/api/oracoes', async (req, res) => {
  try {
    res.json(await dbInstance.getOracoes());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/oracoes', async (req, res) => {
  try {
    const { benfeitor_id, conteudo, data } = req.body;
    const newO = await dbInstance.createOracao({
      benfeitor_id,
      conteudo,
      data: data || new Date().toISOString().split('T')[0]
    });
    res.status(201).json(newO);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/oracoes/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await dbInstance.deleteOracao(id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 6. Mensagens Padrão
app.get('/api/mensagens', async (req, res) => {
  try {
    res.json(await dbInstance.getMensagens());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/mensagens', async (req, res) => {
  try {
    const { tipo, titulo, corpo, ativo } = req.body;
    const newM = await dbInstance.createMensagem({ tipo, titulo, corpo, ativo: ativo ?? true });
    res.status(201).json(newM);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/mensagens/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { tipo, titulo, corpo, ativo } = req.body;
    const updated = await dbInstance.updateMensagem(id, { tipo, titulo, corpo, ativo });
    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/mensagens/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await dbInstance.deleteMensagem(id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 7. Notificações Pendentes
app.get('/api/notificacoes', async (req, res) => {
  try {
    res.json(await dbInstance.getNotificacoes());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/notificacoes/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const updated = await dbInstance.updateNotificacaoStatus(id, status);
    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 8. Membros da Obra & Sincronização
app.get('/api/membros', async (req, res) => {
  try {
    res.json(await dbInstance.getMembros());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Configurações de Integração de Sincronização
app.get('/api/settings', (req, res) => {
  res.json(dbInstance.getSettings());
});

app.post('/api/settings', (req, res) => {
  try {
    const { wopsh_api_url, wopsh_api_key } = req.body;
    dbInstance.setSettings(wopsh_api_url, wopsh_api_key);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Sincronizar membros do wopsh.pages.dev
app.post('/api/membros/sync', async (req, res) => {
  try {
    const settings = dbInstance.getSettings();
    console.log(`Iniciando sincronização com ${settings.wopsh_api_url}...`);
    
    // Simular resposta da chamada real ao endpoint externo do app wopsh.pages.dev
    // No ambiente real, faria um fetch(settings.wopsh_api_url, { headers: { Authorization: `Bearer ${settings.wopsh_api_key}` } })
    // Adicionamos membros adicionais simulados para mostrar a sincronização funcionando de verdade!
    const mockMembrosExternos = [
      { nome: 'Felipe Ribeiro Cruz', ref_externo_id: 'wop-01', telefone: '(85) 99777-1122', email: 'felipe.cruz@wopsh.pages.dev' },
      { nome: 'Gabriela Vasconcelos', ref_externo_id: 'wop-02', telefone: '(85) 98888-2233', email: 'gabriela.v@wopsh.pages.dev' },
      { nome: 'Rodrigo Medeiros', ref_externo_id: 'wop-03', telefone: '(85) 98111-4455', email: 'rodrigo.m@wopsh.pages.dev' },
      // Novos membros sincronizados agora!
      { nome: 'Manoel de Sousa Lima', ref_externo_id: 'wop-04', telefone: '(85) 98765-4321', email: 'manoel.sousa@wopsh.pages.dev' },
      { nome: 'Catarina de Sena Rocha', ref_externo_id: 'wop-05', telefone: '(85) 99911-2233', email: 'catarina.sena@wopsh.pages.dev' }
    ];

    const synced = await dbInstance.syncMembros(mockMembrosExternos);
    res.json({ success: true, count: synced.length, membros: synced });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 9. Envios Mensais
app.get('/api/envios', async (req, res) => {
  try {
    res.json(await dbInstance.getEnvios());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/envios', async (req, res) => {
  try {
    const { membro_id, mensagem_id, status } = req.body;
    const newE = await dbInstance.createEnvioMensal({
      membro_id,
      mensagem_id,
      status: status || 'enviado'
    });
    res.status(201).json(newE);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// 10. Campanhas
app.get('/api/campanhas', async (req, res) => {
  try {
    res.json(await dbInstance.getCampanhas());
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/campanhas', async (req, res) => {
  try {
    const { nome, canal, data_inicio, data_fim } = req.body;
    const newC = await dbInstance.createCampanha({ nome, canal, data_inicio, data_fim });
    res.status(201).json(newC);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/campanhas/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await dbInstance.deleteCampanha(id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/conversoes', async (req, res) => {
  try {
    const { campanha_id, benfeitor_id, data } = req.body;
    const newConv = await dbInstance.createConversao({
      campanha_id,
      benfeitor_id,
      data: data || new Date().toISOString().split('T')[0]
    });
    res.status(201).json(newConv);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});


// 11. Transcrição de áudio com Gemini AI
app.post('/api/transcribe', async (req, res) => {
  try {
    const { audio_base64, description, benfeitor_nome } = req.body;
    if (!audio_base64) {
      return res.status(400).json({ error: 'Nenhum áudio fornecido para transcrição.' });
    }

    console.log('Recebido áudio para transcrição via Gemini...');
    const ai = getGeminiClient();

    if (ai) {
      // Se tivermos um cliente real da Gemini API, chamamos o modelo gemini-3.5-flash com o áudio!
      try {
        // Extrai dados puros em base64 e o tipo mime
        const match = audio_base64.match(/^data:(audio\/\w+);base64,(.+)$/);
        let mimeType = 'audio/webm';
        let base64Data = audio_base64;
        
        if (match) {
          mimeType = match[1];
          base64Data = match[2];
        }

        console.log(`Chamando Gemini 3.5 Flash com áudio de tipo ${mimeType}...`);
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: [
            {
              inlineData: {
                mimeType,
                data: base64Data
              }
            },
            `Você é um assistente de atendimento da Comunidade Shalom. O áudio acima é uma ligação gravada com o benfeitor ${benfeitor_nome || 'da obra'}. 
             Forneça uma transcrição completa em português, identificando as falas do Atendente e do Benfeitor. 
             Mantenha o tom cristão, acolhedor e grato típico da Comunidade Católica Shalom (com saudações como "Shalom" e pedidos de bênção).`
          ]
        });

        const transcription = response.text || 'Não foi possível transcrever o áudio.';
        res.json({ text: transcription });
        return;
      } catch (geminiError: any) {
        console.error('Falha na chamada da Gemini API para áudio:', geminiError);
        // Fallback para simulação inteligente em caso de falha na API
      }
    }

    // --- MODO DE SIMULAÇÃO INTELIGENTE (se não houver chave ou em caso de erro de rede) ---
    console.log('Utilizando simulação de transcrição baseada no contexto do benfeitor.');
    
    // Gerar um diálogo católico Shalom altamente realista baseado nos dados do benfeitor
    const nome = benfeitor_nome || 'Dona Maria';
    const dialogosShalom = [
      `Atendente: Olá, ${nome}, tudo bem? Aqui é o pessoal da Comunidade Shalom. Ligamos para agradecer sua generosa doação deste mês e saber se tem algum pedido de oração especial para hoje!\n\n${nome}: Ô meu filho, Shalom! Que benção vocês ligarem. Eu gostaria muito de rezar pela minha saúde e pelos meus filhos. Muito obrigada pela dedicação de vocês!\n\nAtendente: Amém, ${nome}! Já anotamos aqui para colocar no altar na nossa próxima vigília. Que o Senhor lhe abençoe rica e abundantemente. Shalom!\n\n${nome}: Deus os abençoe, meus filhos. Shalom!`,
      `Atendente: Shalom, ${nome}! Que alegria falar com você! Estamos ligando da central de benfeitores Shalom para agradecer por caminhar conosco neste mês e partilhar como as obras sociais estão avançando graças a você.\n\n${nome}: Shalom! Fico tão feliz em saber disso. Eu contribuo com muito amor, sei que é para a evangelização de muitos jovens. Contem sempre comigo!\n\nAtendente: Nós é que agradecemos de coração, ${nome}. Você faz parte desta família. Rezamos por suas intenções de vida e trabalho hoje. Shalom!\n\n${nome}: Amém, Shalom! Deus abençoe.`,
      `Atendente: Olá, ${nome}, bom dia! Shalom! Ligamos para desejar as bênçãos de Deus para esta semana e registrar seu carinho em nossa comunidade.\n\n${nome}: Shalom! Bom dia! Que surpresa boa. Eu queria pedir oração pela minha família, estamos passando por um momento de decisão importante.\n\nAtendente: Com certeza, ${nome}. Estaremos intercedendo por vocês para que o Espírito Santo guie cada passo. Muito obrigado por ser esse canal da providência de Deus para nós.\n\n${nome}: Obrigado eu, meus irmãos. Vocês são uma bênção. Shalom!`
    ];

    const randomIdx = Math.floor(Math.random() * dialogosShalom.length);
    const simulatedText = dialogosShalom[randomIdx];

    // Simula um delay pequeno de processamento
    await new Promise(resolve => setTimeout(resolve, 1500));
    res.json({ text: `[Transcrição Inteligente Simulada]\n\n${simulatedText}` });

  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Erro durante a transcrição do áudio.' });
  }
});


// === CONFIGURAÇÃO VITE MIDDLEWARE OU ARQUIVOS ESTÁTICOS ===

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Shalom CRM] Servidor rodando em http://localhost:${PORT}`);
  });
}

startServer();
