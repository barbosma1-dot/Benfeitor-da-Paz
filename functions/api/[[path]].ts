import { SupabaseDB } from '../../src/db/supabase_db';
import { GoogleGenAI } from '@google/genai';

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  GEMINI_API_KEY: string;
}

export async function onRequest(context: { request: Request; env: Env; params: { path?: string[] } }): Promise<Response> {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };

  if (context.request.method === 'OPTIONS') {
    return new Response(null, { headers });
  }

  const supabaseUrl = context.env.SUPABASE_URL;
  const supabaseKey = context.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey || supabaseUrl === '' || supabaseKey === '') {
    return new Response(
      JSON.stringify({
        error: 'Supabase não está configurado. Por favor, defina as variáveis de ambiente SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no painel do Cloudflare Pages.'
      }),
      { status: 500, headers }
    );
  }

  // Inicializar o banco de dados Supabase
  const db = new SupabaseDB(supabaseUrl, supabaseKey);
  const url = new URL(context.request.url);
  const pathSegments = context.params.path || [];
  const method = context.request.method;
  const entity = pathSegments[0];
  const id = pathSegments[1];

  try {
    // 1. STATS DO DASHBOARD
    if (entity === 'stats' && method === 'GET') {
      await db.gerarNotificacoesAniversario();
      const stats = await db.getDashboardStats();
      return new Response(JSON.stringify(stats), { headers });
    }

    // 2. BENFEITORES CRUD
    if (entity === 'benfeitores') {
      if (!id && method === 'GET') {
        const list = await db.getBenfeitores();
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        let foto_url = undefined;
        if (body.foto_base64) {
          foto_url = await db.uploadFoto(body.foto_base64);
        }
        const newB = await db.createBenfeitor({
          nome: body.nome,
          email: body.email,
          telefone: body.telefone,
          endereco: body.endereco,
          data_nascimento: body.data_nascimento,
          status: body.status || 'ativo',
          origem: body.origem,
          foto_url
        });
        return new Response(JSON.stringify(newB), { status: 201, headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        let updates: any = {
          nome: body.nome,
          email: body.email,
          telefone: body.telefone,
          endereco: body.endereco,
          data_nascimento: body.data_nascimento,
          status: body.status,
          origem: body.origem
        };
        if (body.foto_base64) {
          updates.foto_url = await db.uploadFoto(body.foto_base64);
        }
        const updated = await db.updateBenfeitor(id, updates);
        return new Response(JSON.stringify(updated), { headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteBenfeitor(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // 3. BENFEITORIAS CRUD
    if (entity === 'benfeitorias') {
      if (!id && method === 'GET') {
        const list = await db.getBenfeitorias();
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newD = await db.createBenfeitoria({
          benfeitor_id: body.benfeitor_id,
          tipo_id: body.tipo_id,
          valor: body.valor ? Number(body.valor) : undefined,
          descricao: body.descricao,
          data: body.data || new Date().toISOString().split('T')[0]
        });
        return new Response(JSON.stringify(newD), { status: 201, headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteBenfeitoria(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // 4. TIPOS DE BENFEITORIA
    if (entity === 'tipos' && method === 'GET') {
      const list = await db.getTipos();
      return new Response(JSON.stringify(list), { headers });
    }

    // 5. INTERACOES CRUD
    if (entity === 'interacoes') {
      if (method === 'GET') {
        const list = await db.getInteracoes();
        return new Response(JSON.stringify(list), { headers });
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        let audio_url = undefined;
        if (body.audio_base64) {
          audio_url = await db.uploadAudio(body.audio_base64);
        }
        const newI = await db.createInteracao({
          benfeitor_id: body.benfeitor_id,
          canal: body.canal,
          resumo: body.resumo,
          transcricao_completa: body.transcricao_completa,
          audio_url
        });
        return new Response(JSON.stringify(newI), { status: 201, headers });
      }
    }

    // 6. ORACOES CRUD
    if (entity === 'oracoes') {
      if (!id && method === 'GET') {
        const list = await db.getOracoes();
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newO = await db.createOracao({
          benfeitor_id: body.benfeitor_id,
          conteudo: body.conteudo,
          data: body.data || new Date().toISOString().split('T')[0]
        });
        return new Response(JSON.stringify(newO), { status: 201, headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteOracao(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // 7. MENSAGENS PADRÃO CRUD
    if (entity === 'mensagens') {
      if (!id && method === 'GET') {
        const list = await db.getMensagens();
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newM = await db.createMensagem({
          tipo: body.tipo,
          titulo: body.titulo,
          corpo: body.corpo,
          ativo: body.ativo ?? true
        });
        return new Response(JSON.stringify(newM), { status: 201, headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        const updated = await db.updateMensagem(id, {
          tipo: body.tipo,
          titulo: body.titulo,
          corpo: body.corpo,
          ativo: body.ativo
        });
        return new Response(JSON.stringify(updated), { headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteMensagem(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // 8. NOTIFICAÇÕES CRUD
    if (entity === 'notificacoes') {
      if (!id && method === 'GET') {
        const list = await db.getNotificacoes();
        return new Response(JSON.stringify(list), { headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        const updated = await db.updateNotificacaoStatus(id, body.status);
        return new Response(JSON.stringify(updated), { headers });
      }
    }

    // 9. MEMBROS DA OBRA & SINCRONIZAÇÃO
    if (entity === 'membros') {
      if (!id && method === 'GET') {
        const list = await db.getMembros();
        return new Response(JSON.stringify(list), { headers });
      }

      if (id === 'sync' && method === 'POST') {
        const settings = await db.getSettings();
        console.log(`[Cloudflare Function] Sincronização com ${settings.wopsh_api_url}...`);
        
        let membrosExternos = [];
        const isMock = !settings.wopsh_api_url || settings.wopsh_api_url.includes('example');

        if (isMock) {
          console.log('[Cloudflare Function] Utilizando lista simulada de sincronização (modo exemplo)...');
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
            console.log(`[Cloudflare Function] Sincronizados ${membrosExternos.length} membros reais.`);
          } catch (fetchError: any) {
            console.error('[Cloudflare Function] Erro na sincronização real:', fetchError);
            return new Response(
              JSON.stringify({ error: `Falha na sincronização real: ${fetchError.message}` }),
              { status: 500, headers }
            );
          }
        }

        const synced = await db.syncMembros(membrosExternos);
        return new Response(
          JSON.stringify({ success: true, count: synced.length, membros: synced }),
          { headers }
        );
      }
    }

    // 10. CONFIGURAÇÕES (SETTINGS)
    if (entity === 'settings') {
      if (method === 'GET') {
        const settings = await db.getSettings();
        return new Response(
          JSON.stringify(settings),
          { headers }
        );
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        await db.setSettings(body.wopsh_api_url, body.wopsh_api_key);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // 11. ENVIOS MENSAIS
    if (entity === 'envios') {
      if (method === 'GET') {
        const list = await db.getEnvios();
        return new Response(JSON.stringify(list), { headers });
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        const newE = await db.createEnvioMensal({
          membro_id: body.membro_id,
          mensagem_id: body.mensagem_id,
          status: body.status || 'enviado'
        });
        return new Response(JSON.stringify(newE), { status: 201, headers });
      }
    }

    // 12. CAMPANHAS
    if (entity === 'campanhas') {
      if (!id && method === 'GET') {
        const list = await db.getCampanhas();
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newC = await db.createCampanha({
          nome: body.nome,
          canal: body.canal,
          data_inicio: body.data_inicio,
          data_fim: body.data_fim
        });
        return new Response(JSON.stringify(newC), { status: 201, headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteCampanha(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // 13. CONVERSÕES
    if (entity === 'conversoes' && method === 'POST') {
      const body: any = await context.request.json();
      const newConv = await db.createConversao({
        campanha_id: body.campanha_id,
        benfeitor_id: body.benfeitor_id,
        data: body.data || new Date().toISOString().split('T')[0]
      });
      return new Response(JSON.stringify(newConv), { status: 201, headers });
    }

    // 14. TRANSCRIÇÃO DE ÁUDIO COM GEMINI AI
    if (entity === 'transcribe' && method === 'POST') {
      const body: any = await context.request.json();
      const { audio_base64, benfeitor_nome } = body;

      if (!audio_base64) {
        return new Response(
          JSON.stringify({ error: 'Nenhum áudio fornecido para transcrição.' }),
          { status: 400, headers }
        );
      }

      const geminiApiKey = context.env.GEMINI_API_KEY;
      if (!geminiApiKey || geminiApiKey === 'MY_GEMINI_API_KEY') {
        return new Response(
          JSON.stringify({
            error: 'A transcrição via IA falhou: GEMINI_API_KEY não foi configurada como segredo no painel do Cloudflare Pages.'
          }),
          { status: 500, headers }
        );
      }

      const ai = new GoogleGenAI({ apiKey: geminiApiKey });

      // Extrai dados puros em base64 e o tipo mime
      const match = audio_base64.match(/^data:(audio\/\w+);base64,(.+)$/);
      let mimeType = 'audio/webm';
      let base64Data = audio_base64;

      if (match) {
        mimeType = match[1];
        base64Data = match[2];
      }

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
      return new Response(JSON.stringify({ text: transcription }), { headers });
    }

    // ROTA NÃO ENCONTRADA
    return new Response(JSON.stringify({ error: 'Rota de API não encontrada' }), { status: 404, headers });

  } catch (error: any) {
    console.error('Erro na execução do Worker:', error);
    return new Response(
      JSON.stringify({ error: error.message || 'Erro interno no processamento' }),
      { status: 500, headers }
    );
  }
};
