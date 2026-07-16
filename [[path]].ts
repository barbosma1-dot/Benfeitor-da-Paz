import { SupabaseDB } from '../../src/db/supabase_db';
import { GoogleGenAI } from '@google/genai';

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  GEMINI_API_KEY: string;
  ALLOWED_ORIGIN?: string; // Ex: https://seu-projeto.pages.dev — restringe o CORS em produção
  OWNER_EMAIL?: string; // E-mail do proprietário/fundador que nunca pode ser removido ou rebaixado
  FRAME_ANCESTORS?: string; // Ex: https://portal-shalom.pages.dev — habilita incorporação em iframe específico
}

// E-mail padrão do proprietário caso a variável de ambiente OWNER_EMAIL não seja definida.
// Recomenda-se sempre configurar OWNER_EMAIL nas variáveis de ambiente do Cloudflare Pages.
const DEFAULT_OWNER_EMAIL = 'barbosma1@gmail.com';

function isValidEmail(email: string): boolean {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function onRequest(context: { request: Request; env: Env; params: { path?: string[] } }): Promise<Response> {
  const requestOrigin = context.request.headers.get('Origin') || '';
  const allowedOrigin = context.env.ALLOWED_ORIGIN && context.env.ALLOWED_ORIGIN.trim() !== ''
    ? context.env.ALLOWED_ORIGIN
    : (requestOrigin || '*');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Missao-Id',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  };

  // Por padrão o app não permite ser incorporado em iframes de terceiros (proteção contra clickjacking).
  // Se precisar embutir em um portal específico, defina FRAME_ANCESTORS com o domínio permitido.
  headers['Content-Security-Policy'] = context.env.FRAME_ANCESTORS
    ? `frame-ancestors 'self' ${context.env.FRAME_ANCESTORS}`
    : "frame-ancestors 'self'";
  headers['X-Frame-Options'] = context.env.FRAME_ANCESTORS ? 'ALLOWALL' : 'SAMEORIGIN';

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

  // Inicializar o banco de dados Supabase com Service Role para controle centralizado
  const db = new SupabaseDB(supabaseUrl, supabaseKey);
  const url = new URL(context.request.url);
  const pathSegments = context.params.path || [];
  const method = context.request.method;
  const entity = pathSegments[0];
  const id = pathSegments[1];

  // === 1. AUTENTICAÇÃO E VALIDAÇÃO DE ACESSO DO ADMINISTRADOR ===
  const authHeader = context.request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return new Response(
      JSON.stringify({ error: 'Não autorizado. Faça login primeiro para acessar o CRM.' }),
      { status: 401, headers }
    );
  }

  const token = authHeader.split(' ')[1];
  let email = '';

  try {
    const { data: { user }, error: userError } = await db.client.auth.getUser(token);
    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Sessão inválida ou expirada. Reconecte-se com sua conta Google.' }),
        { status: 401, headers }
      );
    }
    email = user.email || '';
  } catch (e: any) {
    console.error('Erro na validação do token:', e);
    return new Response(
      JSON.stringify({ error: 'Erro de autenticação no servidor.' }),
      { status: 401, headers }
    );
  }

  if (!email) {
    return new Response(
      JSON.stringify({ error: 'E-mail inválido ou indisponível na sessão.' }),
      { status: 401, headers }
    );
  }

  // Verificar privilégios em usuarios_admin
  const admin = await db.checkAdminAccess(email);
  if (!admin) {
    return new Response(
      JSON.stringify({ error: `Acesso negado. O e-mail ${email} não está cadastrado como administrador no Shalom CRM.` }),
      { status: 403, headers }
    );
  }

  const isSuperAdmin = admin.nivel_acesso === 'super_admin';
  let allowedMissaoIds: string[] = [];

  if (!isSuperAdmin) {
    const userMissoes = await db.getUsuarioMissoes();
    allowedMissaoIds = userMissoes
      .filter(um => um.usuario_email.toLowerCase() === email.toLowerCase())
      .map(um => um.missao_id);
  }

  // Descobrir a missão solicitada pelo cabeçalho ou parâmetro de consulta
  const requestedMissaoId = context.request.headers.get('X-Missao-Id') || url.searchParams.get('missaoId');
  let targetMissaoId = '';

  if (isSuperAdmin) {
    targetMissaoId = requestedMissaoId || 'all';
  } else {
    if (allowedMissaoIds.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Você não tem missões associadas ao seu e-mail. Solicite acesso ao super admin.' }),
        { status: 403, headers }
      );
    }

    if (requestedMissaoId) {
      if (requestedMissaoId === 'all') {
        return new Response(
          JSON.stringify({ error: 'Apenas super administradores podem acessar a visão consolidada de todas as missões.' }),
          { status: 403, headers }
        );
      }
      if (!allowedMissaoIds.includes(requestedMissaoId)) {
        return new Response(
          JSON.stringify({ error: 'Você não possui permissão para acessar esta missão.' }),
          { status: 403, headers }
        );
      }
      targetMissaoId = requestedMissaoId;
    } else {
      targetMissaoId = allowedMissaoIds[0];
    }
  }

  // Impedir operações de escrita na visualização consolidada "Todas"
  if (['POST', 'PUT', 'DELETE'].includes(method) && targetMissaoId === 'all' && !['regionais', 'missoes', 'admins'].includes(entity)) {
    return new Response(
      JSON.stringify({ error: 'Selecione uma missão específica para cadastrar, alterar ou excluir registros.' }),
      { status: 400, headers }
    );
  }

  try {
    // === 2. ROTAS ESPECIAIS DE PERFIL E CONFIGURAÇÃO DE SEGURANÇA ===
    if (entity === 'auth' && method === 'GET') {
      const allMissoes = await db.getMissoes();
      const permittedMissoes = isSuperAdmin ? allMissoes : allMissoes.filter(m => allowedMissaoIds.includes(m.id));
      
      return new Response(JSON.stringify({
        email,
        nivel_acesso: admin.nivel_acesso,
        missoes: permittedMissoes
      }), { headers });
    }

    // === 3. TABELAS ADMINISTRATIVAS DO CRM ===

    // REGIONAIS CRUD
    if (entity === 'regionais') {
      if (method === 'GET') {
        const list = await db.getRegionais();
        return new Response(JSON.stringify(list), { headers });
      }
      if (method === 'POST') {
        if (!isSuperAdmin) return new Response(JSON.stringify({ error: 'Acesso restrito ao super administrador.' }), { status: 403, headers });
        const body: any = await context.request.json();
        if (!body.nome || typeof body.nome !== 'string' || !body.nome.trim()) {
          return new Response(JSON.stringify({ error: 'O nome da regional é obrigatório.' }), { status: 400, headers });
        }
        const created = await db.createRegional(body.nome.trim(), body.descricao?.trim());
        return new Response(JSON.stringify(created), { status: 201, headers });
      }
      if (id && method === 'PUT') {
        if (!isSuperAdmin) return new Response(JSON.stringify({ error: 'Acesso restrito ao super administrador.' }), { status: 403, headers });
        const body: any = await context.request.json();
        if (!body.nome || typeof body.nome !== 'string' || !body.nome.trim()) {
          return new Response(JSON.stringify({ error: 'O nome da regional é obrigatório.' }), { status: 400, headers });
        }
        const updated = await db.updateRegional(id, { nome: body.nome.trim(), descricao: body.descricao?.trim() });
        return new Response(JSON.stringify(updated), { headers });
      }
    }

    // MISSÕES CRUD
    if (entity === 'missoes') {
      if (method === 'GET') {
        let list = await db.getMissoes();
        if (!isSuperAdmin) {
          list = list.filter(m => allowedMissaoIds.includes(m.id));
        }
        return new Response(JSON.stringify(list), { headers });
      }
      if (method === 'POST') {
        if (!isSuperAdmin) return new Response(JSON.stringify({ error: 'Acesso restrito ao super administrador.' }), { status: 403, headers });
        const body: any = await context.request.json();
        if (!body.nome || typeof body.nome !== 'string' || !body.nome.trim()) {
          return new Response(JSON.stringify({ error: 'O nome da missão é obrigatório.' }), { status: 400, headers });
        }
        if (!body.regional_id) {
          return new Response(JSON.stringify({ error: 'Selecione a regional vinculada à missão.' }), { status: 400, headers });
        }
        const created = await db.createMissao(body.regional_id, body.nome.trim(), body.cidade?.trim(), body.estado?.trim());
        // Cria configuração em branco padrão para a missão (sem segredos embutidos no código-fonte).
        // O administrador deve configurar a URL/chave real de sincronização na aba de Configurações.
        await db.setSettings(created.id, '', '');
        return new Response(JSON.stringify(created), { status: 201, headers });
      }
      if (id && method === 'PUT') {
        if (!isSuperAdmin) return new Response(JSON.stringify({ error: 'Acesso restrito ao super administrador.' }), { status: 403, headers });
        const body: any = await context.request.json();
        if (!body.nome || typeof body.nome !== 'string' || !body.nome.trim()) {
          return new Response(JSON.stringify({ error: 'O nome da missão é obrigatório.' }), { status: 400, headers });
        }
        const updated = await db.updateMissao(id, {
          nome: body.nome.trim(),
          cidade: body.cidade?.trim(),
          estado: body.estado?.trim(),
          ativo: body.ativo
        });
        return new Response(JSON.stringify(updated), { headers });
      }
    }

    // GESTÃO DE ACESSO (ADMINS)
    if (entity === 'admins') {
      if (!isSuperAdmin) return new Response(JSON.stringify({ error: 'Acesso restrito a super administradores.' }), { status: 403, headers });

      const ownerEmail = (context.env.OWNER_EMAIL || DEFAULT_OWNER_EMAIL).toLowerCase();

      if (method === 'GET') {
        const list = await db.getUsuariosAdmin();
        const userMissoes = await db.getUsuarioMissoes();
        
        const formatted = list.map(adm => {
          const mIds = userMissoes
            .filter(um => um.usuario_email.toLowerCase() === adm.email.toLowerCase())
            .map(um => um.missao_id);
          return {
            ...adm,
            missaoIds: mIds
          };
        });
        return new Response(JSON.stringify(formatted), { headers });
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        if (!isValidEmail(body.email)) {
          return new Response(JSON.stringify({ error: 'E-mail inválido.' }), { status: 400, headers });
        }
        if (body.nivel_acesso !== 'admin' && body.nivel_acesso !== 'super_admin') {
          return new Response(JSON.stringify({ error: 'Nível de acesso inválido.' }), { status: 400, headers });
        }
        const created = await db.createUsuarioAdmin(body.email.trim().toLowerCase(), body.nivel_acesso, email);
        if (Array.isArray(body.missaoIds)) {
          await db.setUsuarioMissoes(created.email, body.missaoIds);
        }
        return new Response(JSON.stringify({ ...created, missaoIds: body.missaoIds || [] }), { status: 201, headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        const list = await db.getUsuariosAdmin();
        const targetAdm = list.find(adm => adm.id === id);
        if (targetAdm && targetAdm.email.toLowerCase() === ownerEmail && body.nivel_acesso !== 'super_admin') {
          return new Response(JSON.stringify({ error: 'O acesso do proprietário do sistema não pode ser rebaixado.' }), { status: 403, headers });
        }
        if (body.nivel_acesso !== 'admin' && body.nivel_acesso !== 'super_admin') {
          return new Response(JSON.stringify({ error: 'Nível de acesso inválido.' }), { status: 400, headers });
        }
        const updated = await db.updateUsuarioAdminRole(id, body.nivel_acesso);
        if (body.email && Array.isArray(body.missaoIds)) {
          await db.setUsuarioMissoes(body.email, body.missaoIds);
        }
        return new Response(JSON.stringify(updated), { headers });
      }

      if (id && method === 'DELETE') {
        const list = await db.getUsuariosAdmin();
        const targetAdm = list.find(adm => adm.id === id);
        if (targetAdm && targetAdm.email.toLowerCase() === ownerEmail) {
          return new Response(JSON.stringify({ error: 'O acesso do proprietário do sistema não pode ser revogado.' }), { status: 403, headers });
        }
        if (targetAdm && targetAdm.email.toLowerCase() === email.toLowerCase()) {
          return new Response(JSON.stringify({ error: 'Você não pode revogar seu próprio acesso.' }), { status: 400, headers });
        }
        if (targetAdm) {
          await db.setUsuarioMissoes(targetAdm.email, []);
        }
        await db.deleteUsuarioAdmin(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // === 4. DADOS DO CRM FILTRADOS POR MISSÃO ===

    // STATS DO DASHBOARD
    if (entity === 'stats' && method === 'GET') {
      await db.gerarNotificacoesAniversario(targetMissaoId);
      const stats = await db.getDashboardStats(targetMissaoId);
      return new Response(JSON.stringify(stats), { headers });
    }

    // BENFEITORES CRUD
    if (entity === 'benfeitores') {
      if (!id && method === 'GET') {
        const list = await db.getBenfeitores(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        let foto_url = undefined;
        if (body.foto_base64) {
          foto_url = await db.uploadFoto(body.foto_base64);
        }
        const newB = await db.createBenfeitor(targetMissaoId, {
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

    // BENFEITORIAS CRUD
    if (entity === 'benfeitorias') {
      if (!id && method === 'GET') {
        const list = await db.getBenfeitorias(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newD = await db.createBenfeitoria(targetMissaoId, {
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

    // TIPOS DE BENFEITORIA (Catálogo Global)
    if (entity === 'tipos' && method === 'GET') {
      const list = await db.getTipos();
      return new Response(JSON.stringify(list), { headers });
    }

    // INTERAÇÕES CRUD
    if (entity === 'interacoes') {
      if (method === 'GET') {
        const list = await db.getInteracoes(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        let audio_url = undefined;
        if (body.audio_base64) {
          audio_url = await db.uploadAudio(body.audio_base64);
        }
        const newI = await db.createInteracao(targetMissaoId, {
          benfeitor_id: body.benfeitor_id,
          canal: body.canal,
          resumo: body.resumo,
          transcricao_completa: body.transcricao_completa,
          audio_url
        });
        return new Response(JSON.stringify(newI), { status: 201, headers });
      }
    }

    // ORAÇÕES CRUD
    if (entity === 'oracoes') {
      if (!id && method === 'GET') {
        const list = await db.getOracoes(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newO = await db.createOracao(targetMissaoId, {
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

    // TEMPLATES DE MENSAGENS CRUD
    if (entity === 'mensagens') {
      if (!id && method === 'GET') {
        const list = await db.getMensagens(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newM = await db.createMensagem(targetMissaoId, {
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

    // NOTIFICAÇÕES CRUD
    if (entity === 'notificacoes') {
      if (!id && method === 'GET') {
        const list = await db.getNotificacoes(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        const updated = await db.updateNotificacaoStatus(id, body.status);
        return new Response(JSON.stringify(updated), { headers });
      }
    }

    // MEMBROS DA OBRA
    if (entity === 'membros') {
      if (!id && method === 'GET') {
        const list = await db.getMembros(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (id === 'sync' && method === 'POST') {
        const settings = await db.getSettings(targetMissaoId);
        console.log(`[Cloudflare Function] Sincronização de membros na missão ${targetMissaoId}...`);
        
        let membrosExternos = [];
        const isMock = !settings.wopsh_api_url || settings.wopsh_api_url.trim() === '' || settings.wopsh_api_url.includes('example.com');

        if (isMock) {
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
            membrosExternos = await response.ok ? await response.json() : [];
          } catch (fetchError: any) {
            console.error('[Cloudflare Function] Erro na sincronização real:', fetchError);
            return new Response(
              JSON.stringify({ error: `Falha na sincronização real de membros: ${fetchError.message}` }),
              { status: 500, headers }
            );
          }
        }

        const synced = await db.syncMembros(targetMissaoId, membrosExternos);
        return new Response(
          JSON.stringify({ success: true, count: synced.length, membros: synced, simulado: isMock }),
          { headers }
        );
      }
    }

    // CONFIGURAÇÕES (SETTINGS)
    if (entity === 'settings') {
      if (method === 'GET') {
        const settings = await db.getSettings(targetMissaoId);
        return new Response(JSON.stringify(settings), { headers });
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        await db.setSettings(targetMissaoId, body.wopsh_api_url, body.wopsh_api_key);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // ENVIOS MENSAIS
    if (entity === 'envios') {
      if (method === 'GET') {
        const list = await db.getEnvios(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        const newE = await db.createEnvioMensal(targetMissaoId, {
          membro_id: body.membro_id,
          mensagem_id: body.mensagem_id,
          status: body.status || 'enviado'
        });
        return new Response(JSON.stringify(newE), { status: 201, headers });
      }
    }

    // CAMPANHAS
    if (entity === 'campanhas') {
      if (!id && method === 'GET') {
        const list = await db.getCampanhas(targetMissaoId);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newC = await db.createCampanha(targetMissaoId, {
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

    // CONVERSÕES
    if (entity === 'conversoes' && method === 'POST') {
      const body: any = await context.request.json();
      const newConv = await db.createConversao(targetMissaoId, {
        campanha_id: body.campanha_id,
        benfeitor_id: body.benfeitor_id,
        data: body.data || new Date().toISOString().split('T')[0]
      });
      return new Response(JSON.stringify(newConv), { status: 201, headers });
    }

    // TRANSCRIÇÃO DE ÁUDIO COM GEMINI AI
    if (entity === 'transcribe' && method === 'POST') {
      const body: any = await context.request.json();
      const { audio_base64 } = body;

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
}
