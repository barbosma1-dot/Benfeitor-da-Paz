import express from 'express';
import path from 'path';
import fs from 'fs';
import { createHash } from 'crypto';
import Busboy from 'busboy';
import { GoogleGenAI } from '@google/genai';
import { dbInstance } from './src/db/local_db.js';
import { createServer as createViteServer } from 'vite';
import {
  MAX_COMPROVANTE_BYTES,
  validarComprovante,
} from './src/storage/comprovantes.js';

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

type MultipartFile = {
  nome_original: string;
  mime_type: string;
  dados: Uint8Array;
};

function lerMultipart(req: express.Request): Promise<{
  campos: Record<string, string>;
  arquivo: MultipartFile;
}> {
  return new Promise((resolve, reject) => {
    const bb = Busboy({
      headers: req.headers,
      limits: { files: 1, fileSize: MAX_COMPROVANTE_BYTES },
    });
    const campos: Record<string, string> = {};
    let arquivo: MultipartFile | null = null;
    let truncado = false;
    let falhou = false;

    bb.on('field', (nome, valor) => { campos[nome] = valor; });
    bb.on('file', (_nome, stream, info) => {
      const partes: Buffer[] = [];
      stream.on('data', (parte: Buffer) => partes.push(parte));
      stream.on('limit', () => { truncado = true; });
      stream.on('end', () => {
        arquivo = {
          nome_original: info.filename,
          mime_type: info.mimeType || '',
          dados: Buffer.concat(partes),
        };
      });
    });
    bb.on('error', (err) => { falhou = true; reject(err); });
    bb.on('finish', () => {
      if (falhou) return;
      if (truncado) return reject(new Error('O comprovante deve ter no máximo 10 MB.'));
      if (!arquivo) return reject(new Error('Nenhum arquivo foi enviado.'));
      resolve({ campos, arquivo });
    });
    req.pipe(bb);
  });
}

function sha256(dados: Uint8Array): string {
  return createHash('sha256').update(Buffer.from(dados)).digest('hex');
}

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
      foto_url = await dbInstance.uploadFoto(foto_base64);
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
      updates.foto_url = await dbInstance.uploadFoto(foto_base64);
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
      audio_url = await dbInstance.uploadAudio(audio_base64);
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
app.get('/api/settings', async (req, res) => {
  try {
    const settings = await dbInstance.getSettings();
    res.json(settings);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/settings', async (req, res) => {
  try {
    const { wopsh_api_url, wopsh_api_key } = req.body;
    await dbInstance.setSettings(wopsh_api_url, wopsh_api_key);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// Sincronizar membros do wopsh.pages.dev
app.post('/api/membros/sync', async (req, res) => {
  try {
    const settings = await dbInstance.getSettings();
    console.log(`Iniciando sincronização com ${settings.wopsh_api_url}...`);
    
    let membrosExternos = [];
    const isMock = !settings.wopsh_api_url || settings.wopsh_api_url.includes('example');

    if (isMock) {
      console.log('Utilizando lista simulada de sincronização (modo exemplo)...');
      membrosExternos = [
        { nome: 'Felipe Ribeiro Cruz', ref_externo_id: 'wop-01', telefone: '(85) 99777-1122', email: 'felipe.cruz@wopsh.pages.dev' },
        { nome: 'Gabriela Vasconcelos', ref_externo_id: 'wop-02', telefone: '(85) 98888-2233', email: 'gabriela.v@wopsh.pages.dev' },
        { nome: 'Rodrigo Medeiros', ref_externo_id: 'wop-03', telefone: '(85) 98111-4455', email: 'rodrigo.m@wopsh.pages.dev' },
        { nome: 'Manoel de Sousa Lima', ref_externo_id: 'wop-04', telefone: '(85) 98765-4321', email: 'manoel.sousa@wopsh.pages.dev' },
        { nome: 'Catarina de Sena Rocha', ref_externo_id: 'wop-05', telefone: '(85) 99911-2233', email: 'catarina.sena@wopsh.pages.dev' }
      ];
    } else {
      try {
        const response = await fetch(settings.wopsh_api_url, {
          headers: {
            'Authorization': `Bearer ${settings.wopsh_api_key}`,
            'x-api-key': settings.wopsh_api_key,
            'Accept': 'application/json'
          }
        });
        if (!response.ok) {
          throw new Error(`A API externa retornou status ${response.status}`);
        }
        membrosExternos = await response.json();
        console.log(`Sincronizados ${membrosExternos.length} membros reais da Wopsh API.`);
      } catch (fetchError: any) {
        console.error('Erro na sincronização real:', fetchError);
        throw new Error(`Falha na sincronização real: ${fetchError.message}`);
      }
    }

    const synced = await dbInstance.syncMembros(membrosExternos);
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
            `Você é um transcritor de áudio profissional de extrema precisão e fidedignidade.
             Sua única tarefa é transcrever o áudio fornecido em português exatamente como ele foi falado, palavra por palavra, de forma literal.
             
             INSTRUÇÕES CRÍTICAS PARA EVITAR ALUCINAÇÕES:
             1. NÃO invente, adicione, altere ou infira absolutamente nenhuma informação que não esteja dita explicitamente no áudio.
             2. NÃO adicione saudações, termos religiosos ("Shalom", bênçãos, orações) ou nomes de pessoas se eles não estiverem explicitamente expressos no áudio.
             3. Identifique as falas dos interlocutores de forma neutra (ex: "Voz 1", "Voz 2") ou como "Atendente" e "Benfeitor" somente se o contexto sonoro do diálogo deixar isso 100% indiscutível.
             4. Se o áudio estiver em silêncio, ruído ou for impossível de compreender, retorne estritamente: "Não foi possível transcrever o áudio (áudio sem falas identificáveis)." - NUNCA simule ou crie um diálogo fictício.`
          ]
        });

        const transcription = response.text || 'Não foi possível transcrever o áudio.';
        res.json({ text: transcription });
        return;
      } catch (geminiError: any) {
        console.error('Falha na chamada da Gemini API para áudio:', geminiError);
        return res.status(500).json({ error: `A chamada da Gemini API falhou: ${geminiError.message || geminiError}` });
      }
    }

    // Se não houver cliente configurado, retornamos erro informativo em vez de simulação inventada
    res.status(500).json({ 
      error: 'A transcrição via IA não está disponível porque a chave GEMINI_API_KEY não foi configurada. Diálogos fictícios não foram criados para evitar falsas informações.' 
    });

  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Erro durante a transcrição do áudio.' });
  }
});

// === COMPROVANTES DOS LANÇAMENTOS CB ===
app.get('/api/comprovantes', async (req, res) => {
  try {
    const missaoId = String(req.header('X-Missao-Id') || 'local');
    const lancamentoId = req.query.lancamento_id ? String(req.query.lancamento_id) : undefined;
    const lista = await dbInstance.getComprovantes(missaoId, lancamentoId);
    // O caminho físico só é usado pelo servidor e nunca vai para o navegador.
    res.json(lista.map(({ storage_path: _storagePath, ...publico }: any) => publico));
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Erro ao carregar comprovantes.' });
  }
});

app.post('/api/comprovantes', async (req, res) => {
  try {
    const { campos, arquivo } = await lerMultipart(req);
    const erro = validarComprovante(arquivo.nome_original, arquivo.mime_type, arquivo.dados.byteLength);
    if (erro) return res.status(400).json({ error: erro });
    const lancamentoId = campos.lancamento_id;
    if (!lancamentoId) return res.status(400).json({ error: 'lancamento_id é obrigatório.' });

    const missaoId = String(req.header('X-Missao-Id') || 'local');
    const resultado = await dbInstance.createComprovante(missaoId, lancamentoId, arquivo.dados, {
      nome_original: arquivo.nome_original,
      mime_type: arquivo.mime_type || 'application/octet-stream',
      sha256: sha256(arquivo.dados),
      anexado_por: 'local',
    });
    const { storage_path: _storagePath, ...publico } = resultado.comprovante as any;
    res.status(resultado.duplicado ? 200 : 201).json({ ...publico, duplicado: resultado.duplicado });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Erro ao anexar comprovante.' });
  }
});

app.put('/api/comprovantes/:id', async (req, res) => {
  try {
    const { arquivo } = await lerMultipart(req);
    const erro = validarComprovante(arquivo.nome_original, arquivo.mime_type, arquivo.dados.byteLength);
    if (erro) return res.status(400).json({ error: erro });
    const atualizado = await dbInstance.updateComprovante(req.params.id, arquivo.dados, {
      nome_original: arquivo.nome_original,
      mime_type: arquivo.mime_type || 'application/octet-stream',
      sha256: sha256(arquivo.dados),
      anexado_por: 'local',
    });
    const { storage_path: _storagePath, ...publico } = atualizado as any;
    res.json(publico);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Erro ao substituir comprovante.' });
  }
});

app.get('/api/comprovantes/:id/arquivo', async (req, res) => {
  try {
    const item = await dbInstance.getComprovanteArquivo(req.params.id);
    res.setHeader('Content-Type', item.mime_type);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(item.nome_original)}`);
    res.send(item.arquivo);
  } catch (error: any) {
    res.status(404).json({ error: error.message || 'Comprovante não encontrado.' });
  }
});

app.delete('/api/comprovantes/:id', async (req, res) => {
  try {
    await dbInstance.deleteComprovante(req.params.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(404).json({ error: error.message || 'Comprovante não encontrado.' });
  }
});

// === LANÇAMENTOS CB (modo local) ===
app.get('/api/lancamentos-cb', async (req, res) => {
  try {
    const missaoId = String(req.header('X-Missao-Id') || 'local');
    res.json(await dbInstance.getLancamentosCB(missaoId));
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Erro ao carregar lançamentos CB.' });
  }
});

app.post('/api/lancamentos-cb', async (req, res) => {
  try {
    const missaoId = String(req.header('X-Missao-Id') || 'local');
    const novo = await dbInstance.createLancamentoCB(missaoId, {
      membro_id: req.body.membro_id,
      membro_nome_bruto: req.body.membro_nome_bruto,
      data_recebimento: req.body.data_recebimento,
      disponivel: req.body.disponivel,
      valor_10: Number(req.body.valor_10) || 0,
      valor_5: Number(req.body.valor_5) || 0,
      observacao: req.body.observacao,
      mensagem_enviada: req.body.mensagem_enviada ?? false,
      data_ultimo_envio: req.body.data_ultimo_envio,
    });
    res.status(201).json(novo);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Erro ao criar lançamento CB.' });
  }
});

app.put('/api/lancamentos-cb/:id', async (req, res) => {
  try {
    res.json(await dbInstance.updateLancamentoCB(req.params.id, req.body));
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Erro ao atualizar lançamento CB.' });
  }
});

app.delete('/api/lancamentos-cb/:id', async (req, res) => {
  try {
    await dbInstance.deleteLancamentoCB(req.params.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(404).json({ error: error.message || 'Lançamento CB não encontrado.' });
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
