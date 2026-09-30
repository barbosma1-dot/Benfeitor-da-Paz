import { SupabaseDB, normalizeRefId, toUuid } from '../../src/db/supabase_db';
import { ColetorAvisos } from '../../src/utils/avisosImportacao';
import {
  ImportGrupoRowSchema, ImportMembroRowSchema, ImportLancamentoRowSchema,
  ImportBenfeitorRowSchema, ImportBenfeitoriaRowSchema, validarLote
} from '../../src/schemas/schemas_providencia';
import {
  COMPROVANTES_BUCKET, sha256Hex, validarComprovante,
  comprovantePublico, extensaoComprovante
} from '../../src/storage/comprovantes';

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  GEMINI_API_KEY: string;
}

const COMPROVANTE_COLUMNS = [
  'id', 'missao_id', 'lancamento_id', 'nome_original', 'mime_type',
  'tamanho_bytes', 'sha256', 'storage_path', 'anexado_por', 'created_at', 'updated_at'
].join(', ');

function jsonResponse(body: unknown, headers: Record<string, string>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers });
}

function missaoPermitida(
  missaoId: string,
  alvo: string | string[]
): boolean {
  if (alvo === 'all') return true;
  if (Array.isArray(alvo)) return alvo.map(toUuid).includes(missaoId);
  return toUuid(alvo) === missaoId;
}

// Sites autorizados a chamar esta API a partir de outro endereço (CORS).
// O app chama a API no mesmo endereço em que está hospedado (não precisa de CORS);
// a lista existe só para o portal e o próprio app. A permissão de abrir o app em
// iframe fica em public/_headers (frame-ancestors).
const ORIGENS_PERMITIDAS = [
  'https://benfeitor-da-paz.pages.dev',
  'https://portal-shalom.pages.dev'
];

export async function onRequest(context: { request: Request; env: Env; params: { path?: string[] }; waitUntil?: (promise: Promise<any>) => void }): Promise<Response> {
  const origemRequisicao = context.request.headers.get('Origin') || '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Missao-Id'
  };
  if (ORIGENS_PERMITIDAS.includes(origemRequisicao)) {
    headers['Access-Control-Allow-Origin'] = origemRequisicao;
  }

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

  // Gera as notificações de aniversário do mês em SEGUNDO PLANO, sem atrasar a
  // resposta. No Cloudflare Pages Functions, waitUntil() deixa a promise
  // continuar rodando depois da resposta já ter sido enviada ao navegador; se
  // não estiver disponível (ex: ambiente local), cai para "await" normal.
  const dispararNotificacoesAniversario = (missao: string | string[]) => {
    const p = db.gerarNotificacoesAniversario(missao).catch((e) => {
      console.error('Erro ao gerar notificações de aniversário:', e);
    });
    if (typeof context.waitUntil === 'function') {
      context.waitUntil(p);
      return Promise.resolve();
    }
    return p;
  };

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
  const isCoordRegional = admin.nivel_acesso === 'coord_regional';
  let allowedMissaoIds: string[] = [];
  let allowedRegionalIds: string[] = [];

  if (isCoordRegional) {
    // Coordenador Regional: enxerga automaticamente todas as missões das regionais vinculadas a ele
    // As duas consultas não dependem uma da outra, então são feitas em paralelo.
    const [userRegionais, todasMissoes] = await Promise.all([
      db.getUsuarioRegionais(),
      db.getMissoes(),
    ]);
    allowedRegionalIds = userRegionais
      .filter(ur => ur.usuario_email.toLowerCase() === email.toLowerCase())
      .map(ur => ur.regional_id);

    allowedMissaoIds = todasMissoes
      .filter(m => allowedRegionalIds.includes(m.regional_id))
      .map(m => m.id);
  } else if (!isSuperAdmin) {
    // Responsável de Missão: enxerga apenas as missões explicitamente vinculadas a ele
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
        JSON.stringify({
          error: isCoordRegional
            ? 'Você não tem regional associada ao seu e-mail, ou sua regional ainda não possui missões cadastradas. Solicite acesso ao super admin.'
            : 'Você não tem missões associadas ao seu e-mail. Solicite acesso ao super admin.'
        }),
        { status: 403, headers }
      );
    }

    if (requestedMissaoId) {
      if (requestedMissaoId === 'all') {
        if (!isCoordRegional) {
          return new Response(
            JSON.stringify({ error: 'Apenas super administradores e coordenadores regionais podem acessar a visão consolidada de missões.' }),
            { status: 403, headers }
          );
        }
        // Coordenador Regional pode consolidar a visão, mas restrita às missões da(s) sua(s) regional(is)
        targetMissaoId = 'all';
      } else {
        if (!allowedMissaoIds.includes(requestedMissaoId)) {
          return new Response(
            JSON.stringify({ error: 'Você não possui permissão para acessar esta missão.' }),
            { status: 403, headers }
          );
        }
        targetMissaoId = requestedMissaoId;
      }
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

  // Filtro efetivo passado aos getters de dados:
  // - super_admin com 'all' -> string 'all' (sem filtro, acesso irrestrito ao banco inteiro)
  // - coord_regional com 'all' -> array das missões da(s) sua(s) regional(is) (nunca o banco todo)
  // - qualquer outro caso -> uma única missão específica (string)
  const missaoFilter: string | string[] =
    targetMissaoId === 'all' && isCoordRegional ? allowedMissaoIds : targetMissaoId;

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

    // === COMPROVANTES DE LANÇAMENTOS CB ===
    // Arquivos ficam sempre no bucket privado; o navegador só recebe os bytes
    // depois que a autorização por missão já foi validada nesta função.
    if (entity === 'comprovantes') {
      if (method === 'GET' && id && pathSegments[2] === 'arquivo') {
        const { data: comprovanteRaw, error } = await db.client
          .from('comprovantes_cb')
          .select(COMPROVANTE_COLUMNS)
          .eq('id', id)
          .maybeSingle();
        if (error) throw error;
        const comprovante: any = comprovanteRaw;
        if (!comprovante || !missaoPermitida(comprovante.missao_id, missaoFilter)) {
          return jsonResponse({ error: 'Comprovante não encontrado.' }, headers, 404);
        }

        const { data: arquivo, error: downloadError } = await db.client.storage
          .from(COMPROVANTES_BUCKET)
          .download(comprovante.storage_path);
        if (downloadError || !arquivo) {
          throw downloadError || new Error('Arquivo do comprovante não encontrado no Storage.');
        }
        const arquivoHeaders = {
          'Content-Type': comprovante.mime_type,
          'Content-Disposition': `inline; filename="${String(comprovante.nome_original).replace(/["\\\r\n]/g, '_')}"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Vary': 'Origin',
          ...(headers['Access-Control-Allow-Origin']
            ? { 'Access-Control-Allow-Origin': headers['Access-Control-Allow-Origin'] }
            : {})
        };
        return new Response(await arquivo.arrayBuffer(), { headers: arquivoHeaders });
      }

      if (method === 'GET' && !id) {
        const lancamentoId = url.searchParams.get('lancamento_id');
        let query = db.client.from('comprovantes_cb').select(COMPROVANTE_COLUMNS);
        if (missaoFilter !== 'all') {
          query = Array.isArray(missaoFilter)
            ? query.in('missao_id', missaoFilter.map(toUuid))
            : query.eq('missao_id', toUuid(missaoFilter));
        }
        if (lancamentoId) query = query.eq('lancamento_id', lancamentoId);
        const { data, error } = await query.order('created_at', { ascending: false });
        if (error) throw error;
        return jsonResponse((data || []).map(comprovantePublico), headers);
      }

      if (method === 'POST' && !id) {
        const form = await context.request.formData();
        const lancamentoId = String(form.get('lancamento_id') || '');
        const file = form.get('file');
        if (!lancamentoId || !(file instanceof File)) {
          return jsonResponse({ error: 'Envie lancamento_id e um arquivo no campo file.' }, headers, 400);
        }
        const validationError = validarComprovante(file);
        if (validationError) return jsonResponse({ error: validationError }, headers, 400);

        const { data: lancamento, error: lancamentoError } = await db.client
          .from('lancamentos_cb')
          .select('id, missao_id')
          .eq('id', lancamentoId)
          .maybeSingle();
        if (lancamentoError) throw lancamentoError;
        if (!lancamento || !missaoPermitida(lancamento.missao_id, missaoFilter)) {
          return jsonResponse({ error: 'Lançamento não encontrado ou sem acesso.' }, headers, 404);
        }

        const bytes = new Uint8Array(await file.arrayBuffer());
        const sha256 = await sha256Hex(bytes);
        const { data: existente, error: existenteError } = await db.client
          .from('comprovantes_cb')
          .select(COMPROVANTE_COLUMNS)
          .eq('lancamento_id', lancamentoId)
          .eq('sha256', sha256)
          .maybeSingle();
        if (existenteError) throw existenteError;
        if (existente) return jsonResponse({ ...comprovantePublico(existente), duplicado: true }, headers);

        const storagePath = `${lancamento.missao_id}/${lancamento.id}/${crypto.randomUUID()}.${extensaoComprovante(file.name)}`;
        const { error: uploadError } = await db.client.storage
          .from(COMPROVANTES_BUCKET)
          .upload(storagePath, bytes, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;

        const { data: criado, error: insertError } = await db.client
          .from('comprovantes_cb')
          .insert({
            missao_id: lancamento.missao_id,
            lancamento_id: lancamento.id,
            nome_original: file.name,
            mime_type: file.type,
            tamanho_bytes: file.size,
            sha256,
            storage_path: storagePath,
            anexado_por: email
          })
          .select(COMPROVANTE_COLUMNS)
          .single();
        if (insertError) {
          await db.client.storage.from(COMPROVANTES_BUCKET).remove([storagePath]);
          throw insertError;
        }
        return jsonResponse(comprovantePublico(criado), headers, 201);
      }

      if (id && (method === 'PUT' || method === 'DELETE')) {
        const { data: atualRaw, error: atualError } = await db.client
          .from('comprovantes_cb')
          .select(COMPROVANTE_COLUMNS)
          .eq('id', id)
          .maybeSingle();
        if (atualError) throw atualError;
        const atual: any = atualRaw;
        if (!atual || !missaoPermitida(atual.missao_id, missaoFilter)) {
          return jsonResponse({ error: 'Comprovante não encontrado.' }, headers, 404);
        }

        if (method === 'DELETE') {
          const { error: removeRowError } = await db.client.from('comprovantes_cb').delete().eq('id', id);
          if (removeRowError) throw removeRowError;
          await db.client.storage.from(COMPROVANTES_BUCKET).remove([atual.storage_path]);
          return jsonResponse({ success: true }, headers);
        }

        const form = await context.request.formData();
        const file = form.get('file');
        if (!(file instanceof File)) return jsonResponse({ error: 'Envie um arquivo no campo file.' }, headers, 400);
        const validationError = validarComprovante(file);
        if (validationError) return jsonResponse({ error: validationError }, headers, 400);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const sha256 = await sha256Hex(bytes);
        const { data: duplicado, error: duplicadoError } = await db.client
          .from('comprovantes_cb')
          .select('id')
          .eq('lancamento_id', atual.lancamento_id)
          .eq('sha256', sha256)
          .neq('id', id)
          .maybeSingle();
        if (duplicadoError) throw duplicadoError;
        if (duplicado) return jsonResponse({ error: 'Este arquivo já está anexado a este lançamento.' }, headers, 409);

        const novoPath = `${atual.missao_id}/${atual.lancamento_id}/${crypto.randomUUID()}.${extensaoComprovante(file.name)}`;
        const { error: uploadError } = await db.client.storage
          .from(COMPROVANTES_BUCKET)
          .upload(novoPath, bytes, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        const { data: atualizado, error: updateError } = await db.client
          .from('comprovantes_cb')
          .update({
            nome_original: file.name,
            mime_type: file.type,
            tamanho_bytes: file.size,
            sha256,
            storage_path: novoPath,
            anexado_por: email,
            updated_at: new Date().toISOString()
          })
          .eq('id', id)
          .select(COMPROVANTE_COLUMNS)
          .single();
        if (updateError) {
          await db.client.storage.from(COMPROVANTES_BUCKET).remove([novoPath]);
          throw updateError;
        }
        await db.client.storage.from(COMPROVANTES_BUCKET).remove([atual.storage_path]);
        return jsonResponse(comprovantePublico(atualizado), headers);
      }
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
        const created = await db.createRegional(body.nome, body.descricao);
        return new Response(JSON.stringify(created), { status: 201, headers });
      }
      if (id && method === 'PUT') {
        if (!isSuperAdmin) return new Response(JSON.stringify({ error: 'Acesso restrito ao super administrador.' }), { status: 403, headers });
        const body: any = await context.request.json();
        const updated = await db.updateRegional(id, { nome: body.nome, descricao: body.descricao });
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
        const created = await db.createMissao(body.regional_id, body.nome, body.cidade, body.estado);
        // Criar configuração em branco padrão para a missão
        await db.setSettings(created.id, 'https://wopsh.pages.dev/api/membros', '');
        return new Response(JSON.stringify(created), { status: 201, headers });
      }
      if (id && method === 'PUT') {
        if (!isSuperAdmin) return new Response(JSON.stringify({ error: 'Acesso restrito ao super administrador.' }), { status: 403, headers });
        const body: any = await context.request.json();
        const updated = await db.updateMissao(id, {
          nome: body.nome,
          cidade: body.cidade,
          estado: body.estado,
          ativo: body.ativo
        });
        return new Response(JSON.stringify(updated), { headers });
      }
    }

    // GESTÃO DE ACESSO (ADMINS)
    if (entity === 'admins') {
      if (!isSuperAdmin) return new Response(JSON.stringify({ error: 'Acesso restrito a super administradores.' }), { status: 403, headers });

      if (method === 'GET') {
        const list = await db.getUsuariosAdmin();
        const userMissoes = await db.getUsuarioMissoes();
        const userRegionais = await db.getUsuarioRegionais();

        const formatted = list.map(adm => {
          const mIds = userMissoes
            .filter(um => um.usuario_email.toLowerCase() === adm.email.toLowerCase())
            .map(um => um.missao_id);
          const rIds = userRegionais
            .filter(ur => ur.usuario_email.toLowerCase() === adm.email.toLowerCase())
            .map(ur => ur.regional_id);
          return {
            ...adm,
            missaoIds: mIds,
            regionalIds: rIds
          };
        });
        return new Response(JSON.stringify(formatted), { headers });
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        const created = await db.createUsuarioAdmin(body.email, body.nivel_acesso, email);
        if (body.missaoIds) {
          await db.setUsuarioMissoes(body.email, body.missaoIds);
        }
        if (body.regionalIds) {
          await db.setUsuarioRegionais(body.email, body.regionalIds);
        }
        return new Response(JSON.stringify({ ...created, missaoIds: body.missaoIds || [], regionalIds: body.regionalIds || [] }), { status: 201, headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        const updated = await db.updateUsuarioAdminRole(id, body.nivel_acesso);
        if (body.email && body.missaoIds) {
          await db.setUsuarioMissoes(body.email, body.missaoIds);
        }
        if (body.email && body.regionalIds) {
          await db.setUsuarioRegionais(body.email, body.regionalIds);
        }
        return new Response(JSON.stringify(updated), { headers });
      }

      if (id && method === 'DELETE') {
        const list = await db.getUsuariosAdmin();
        const targetAdm = list.find(adm => adm.id === id);
        if (targetAdm) {
          await db.setUsuarioMissoes(targetAdm.email, []);
          await db.setUsuarioRegionais(targetAdm.email, []);
        }
        await db.deleteUsuarioAdmin(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // === 4. DADOS DO CRM FILTRADOS POR MISSÃO ===

    // BOOTSTRAP: carrega TUDO que o app precisa para abrir em UMA ÚNICA requisição.
    // Antes, o front-end fazia 11 chamadas separadas (/api/auth + 9 tabelas + /api/stats),
    // e CADA UMA delas repetia toda a verificação de login/permissão (getUser, checkAdminAccess,
    // consultas de regional/missão) do zero. Isso multiplicava por 11 o número de idas e vindas
    // ao Supabase só para abrir a tela. Aqui a autenticação já foi feita uma vez (acima), e as
    // 11 tabelas são buscadas em paralelo com Promise.all em vez de em série.
    if (entity === 'bootstrap' && method === 'GET') {
      await dispararNotificacoesAniversario(missaoFilter);

      const allMissoes = await db.getMissoes();
      const permittedMissoes = isSuperAdmin ? allMissoes : allMissoes.filter(m => allowedMissaoIds.includes(m.id));

      const [
        benfeitores,
        tipos,
        benfeitorias,
        interacoes,
        oracoes,
        mensagens,
        membros,
        notificacoes,
        envios,
        conversoes,
        campanhas
      ] = await Promise.all([
        db.getBenfeitores(missaoFilter),
        db.getTipos(),
        db.getBenfeitorias(missaoFilter),
        db.getInteracoes(missaoFilter),
        db.getOracoes(missaoFilter),
        db.getMensagens(missaoFilter),
        db.getMembros(missaoFilter),
        db.getNotificacoes(missaoFilter),
        db.getEnvios(missaoFilter),
        db.getConversoes(missaoFilter),
        db.getCampanhas(missaoFilter),
      ]);

      const stats = db.buildDashboardStats(benfeitores, benfeitorias, tipos, conversoes, campanhas);

      return new Response(JSON.stringify({
        email,
        nivel_acesso: admin.nivel_acesso,
        missoes: permittedMissoes,
        missaoIdAtiva: targetMissaoId,
        benfeitores,
        tipos,
        benfeitorias,
        interacoes,
        oracoes,
        mensagens,
        membros,
        notificacoes,
        envios,
        stats
      }), { headers });
    }

    // STATS DO DASHBOARD
    if (entity === 'stats' && method === 'GET') {
      await dispararNotificacoesAniversario(missaoFilter);
      const stats = await db.getDashboardStats(missaoFilter);
      return new Response(JSON.stringify(stats), { headers });
    }

    // BENFEITORES CRUD
    if (entity === 'benfeitores') {
      if (!id && method === 'GET') {
        const list = await db.getBenfeitores(missaoFilter);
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
          data_entrada: body.data_entrada,
          data_saida: body.data_saida,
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
          origem: body.origem,
          data_entrada: body.data_entrada,
          data_saida: body.data_saida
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
        const list = await db.getBenfeitorias(missaoFilter);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newD = await db.createBenfeitoria(targetMissaoId, {
          benfeitor_id: body.benfeitor_id,
          tipo_id: body.tipo_id,
          valor: body.valor ? Number(body.valor) : undefined,
          descricao: body.descricao,
          data: body.data || new Date().toISOString().split('T')[0],
          confirmado_10: body.confirmado_10 ?? false
        });
        return new Response(JSON.stringify(newD), { status: 201, headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        const updates: any = {};
        if (body.valor !== undefined) updates.valor = body.valor !== null ? Number(body.valor) : null;
        if (body.descricao !== undefined) updates.descricao = body.descricao;
        if (body.data !== undefined) updates.data = body.data;
        if (body.tipo_id !== undefined) updates.tipo_id = body.tipo_id;
        if (body.confirmado_10 !== undefined) updates.confirmado_10 = body.confirmado_10;
        const updated = await db.updateBenfeitoria(id, updates);
        return new Response(JSON.stringify(updated), { headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteBenfeitoria(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // GRUPOS CRUD (Planilha da Providência)
    if (entity === 'grupos') {
      if (!id && method === 'GET') {
        const list = await db.getGrupos(missaoFilter);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        // Ano do grupo (a tabela é por ano). Sem ano válido, o banco assume o ano atual.
        const anoGrupo = Number.isInteger(Number(body.ano)) && Number(body.ano) >= 2000 && Number(body.ano) <= 2100
          ? Number(body.ano)
          : undefined;
        const newG = await db.createGrupo(targetMissaoId, {
          nome: body.nome,
          tipo: body.tipo,
          cev_irradiacao: body.cev_irradiacao,
          formador_pastor_nome: body.formador_pastor_nome,
          data_inicio: body.data_inicio,
          data_encerramento: body.data_encerramento,
          grupo_difusao: body.grupo_difusao ?? false,
          ...(anoGrupo !== undefined ? { ano: anoGrupo } : {})
        } as any);
        return new Response(JSON.stringify(newG), { status: 201, headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        // O ano de um grupo existente não muda por aqui (evita conflito com a chave única missão+nome+ano).
        const { ano: _anoIgnorado, ...bodySemAno } = body;
        const updated = await db.updateGrupo(id, bodySemAno);
        return new Response(JSON.stringify(updated), { headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteGrupo(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // MEMBROS CRUD (campos completos da Planilha da Providência)
    // Rotas próprias para não colidir com o fluxo /membros existente de sincronização WOPSH.
    if (entity === 'membros-providencia') {
      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newM = await db.createMembroProvidencia(targetMissaoId, body);
        return new Response(JSON.stringify(newM), { status: 201, headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        const updated = await db.updateMembroProvidencia(id, body);
        return new Response(JSON.stringify(updated), { headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteMembro(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // LANÇAMENTOS CB CRUD (Planilha da Providência)
    if (entity === 'lancamentos-cb') {
      if (!id && method === 'GET') {
        const list = await db.getLancamentosCB(missaoFilter);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        const newL = await db.createLancamentoCB(targetMissaoId, {
          membro_id: body.membro_id,
          membro_nome_bruto: body.membro_nome_bruto,
          data_recebimento: body.data_recebimento,
          disponivel: body.disponivel,
          valor_10: body.valor_10 ? Number(body.valor_10) : 0,
          valor_5: body.valor_5 ? Number(body.valor_5) : 0,
          observacao: body.observacao,
          mensagem_enviada: body.mensagem_enviada ?? false,
          data_ultimo_envio: body.data_ultimo_envio
        });
        return new Response(JSON.stringify(newL), { status: 201, headers });
      }

      if (id && method === 'PUT') {
        const body: any = await context.request.json();
        const updated = await db.updateLancamentoCB(id, body);
        return new Response(JSON.stringify(updated), { headers });
      }

      if (id && method === 'DELETE') {
        await db.deleteLancamentoCB(id);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // CADASTRO DE MEMBROS POR ANO (somente leitura) — base do Resumo da Providência de cada ano
    if (entity === 'membros-ano' && !id && method === 'GET') {
      const ano = Number(url.searchParams.get('ano')) || new Date().getFullYear();
      const list = await db.getMembrosAno(missaoFilter, ano);
      return new Response(JSON.stringify(list), { headers });
    }

    // METAS PROVIDÊNCIA (VALOR PREVISTO mensal — só existe para CAL-10%, CAL-5%, OBRA-10%
    // e Benfeitor da Paz na planilha original; aqui é digitado manualmente por mês/ano,
    // não importado do Excel)
    if (entity === 'metas-providencia') {
      if (!id && method === 'GET') {
        const ano = Number(url.searchParams.get('ano')) || new Date().getFullYear();
        const list = await db.getMetasProvidencia(missaoFilter, ano);
        return new Response(JSON.stringify(list), { headers });
      }

      if (!id && method === 'POST') {
        const body: any = await context.request.json();
        if (!['CAL_10', 'CAL_5', 'OBRA_10', 'BENFEITOR'].includes(body.secao)) {
          return new Response(JSON.stringify({ erro: 'secao inválida: use CAL_10, CAL_5, OBRA_10 ou BENFEITOR.' }), { status: 400, headers });
        }
        const saved = await db.upsertMetaProvidencia(targetMissaoId, {
          ano: Number(body.ano),
          mes: Number(body.mes),
          secao: body.secao,
          valor_previsto: Number(body.valor_previsto) || 0
        });
        return new Response(JSON.stringify(saved), { status: 201, headers });
      }
    }

    // IMPORTAÇÃO EM LOTE — Planilha da Providência
    // Recebe { grupos: [...], membros: [...], lancamentos: [...] } já parseados
    // no navegador (src/utils/excel/providencia.ts) e grava em ordem: grupos -> membros -> lançamentos CB
    // -> benfeitores -> benfeitorias. `benfeitores` e `benfeitorias` são opcionais (navegador antigo).
    if (entity === 'importar-providencia' && method === 'POST') {
      const body: any = await context.request.json();
      const relatorio: any = {
        grupos: 0, membros: 0, lancamentos: 0,
        benfeitores: 0, benfeitorias: 0, benfeitorias_confirmadas: 0,
        avisos: [] as string[]
      };
      // Avisos repetidos (ex.: ~160 membros com grupo fora do cadastro) são agrupados por tipo e por grupo/nome.
      const coletor = new ColetorAvisos();
      const avisosOutros: string[] = [];

      if (!Array.isArray(body?.grupos) || !Array.isArray(body?.membros) || !Array.isArray(body?.lancamentos)) {
        return new Response(JSON.stringify({
          erro: 'Payload inválido: esperava { grupos: [], membros: [], lancamentos: [] }.'
        }), { status: 400, headers });
      }

      // Validação Zod dos dados vindos do Excel (garante que o payload bate
      // com as interfaces ImportGrupoRow/ImportMembroRow/ImportLancamentoRow
      // mesmo que o navegador de quem importou rode um bundle desatualizado
      // do parser). Um campo secundário malformado vira aviso, não bloqueia
      // a importação — mesmo espírito dos avisos de "grupo não encontrado"
      // logo abaixo.
      const gruposValidados = validarLote(ImportGrupoRowSchema, body.grupos);
      const membrosValidados = validarLote(ImportMembroRowSchema, body.membros);
      const lancamentosValidados = validarLote(ImportLancamentoRowSchema, body.lancamentos);
      for (const i of gruposValidados.issues) coletor.add('dado_grupo', 'Grupos com dado fora do esperado', i.mensagem, `item ${i.linha + 1}`);
      for (const i of membrosValidados.issues) coletor.add('dado_membro', 'Membros com dado fora do esperado', i.mensagem, `item ${i.linha + 1}`);
      for (const i of lancamentosValidados.issues) coletor.add('dado_lancamento', 'Lançamentos com dado fora do esperado', i.mensagem, `item ${i.linha + 1}`);

      // Ano do cadastro deste arquivo (a tela envia; sem ele, assume o ano atual).
      const anoCadastro = Number.isInteger(Number(body.ano_cadastro)) && Number(body.ano_cadastro) >= 2000 && Number(body.ano_cadastro) <= 2100
        ? Number(body.ano_cadastro)
        : new Date().getFullYear();

      // Proteção: esta importação regrava o cadastro ATUAL de membros (membros_obra). Um arquivo de
      // ano anterior ao mais recente já cadastrado (ex.: 2024 ou 2025) sobrescreveria o cadastro de 2026.
      const anoMaisRecente = await db.getAnoMaisRecenteMembros(targetMissaoId);
      if (anoMaisRecente !== null && anoCadastro < anoMaisRecente) {
        return new Response(JSON.stringify({
          erro: `Este arquivo é de ${anoCadastro}, mas o cadastro mais recente é ${anoMaisRecente}. ` +
                `Importar por aqui sobrescreveria o cadastro atual. Nada foi gravado. ` +
                `Para anos anteriores, o cadastro por ano é preenchido à parte.`
        }), { status: 400, headers });
      }

      // 1. Grupos (por ano)
      const mapaGrupos = await db.upsertGruposBatch(targetMissaoId, gruposValidados.validos, anoCadastro);
      relatorio.grupos = mapaGrupos.size;

      // 2. Membros (resolvendo grupo_id por fuzzy match simples contra os grupos importados)
      const membrosComGrupo = membrosValidados.validos.map((m: any) => {
        let grupo_id: string | undefined = undefined;
        if (m.grupo_nome) {
          const chave = String(m.grupo_nome).trim().toLowerCase();
          grupo_id = mapaGrupos.get(chave);
          if (!grupo_id) {
            // fuzzy: procura o grupo cujo nome contém ou é contido pela chave
            for (const [nomeGrupo, gid] of mapaGrupos.entries()) {
              if (nomeGrupo.includes(chave) || chave.includes(nomeGrupo)) { grupo_id = gid; break; }
            }
          }
          if (!grupo_id) coletor.add('grupo_nao_encontrado', 'Membros cujo grupo não está no "Cadastro de Grupos"', String(m.grupo_nome), m.nome);
        }
        const { grupo_nome, ...resto } = m;
        return { ...resto, grupo_id };
      });
      const membrosResultado = await db.upsertMembrosBatch(targetMissaoId, membrosComGrupo);
      relatorio.membros = membrosResultado.length;

      // 2b. Nome original do grupo (texto da planilha) -> membros_ano.grupo_nome do ano informado.
      // Não altera grupo_id: é só para não perder a informação de quem está em grupo não cadastrado.
      if (Number.isInteger(anoCadastro)) {
        const grupoPorRef = new Map<string, string>();
        const grupoPorNome = new Map<string, string>();
        for (const m of membrosValidados.validos as any[]) {
          const g = m.grupo_nome ? String(m.grupo_nome).trim() : '';
          if (!g) continue;
          const rk = normalizeRefId(m.ref_externo_id);
          if (rk) grupoPorRef.set(rk, g);
          else grupoPorNome.set(String(m.nome).trim().toLowerCase(), g);
        }
        const itens: { membro_id: string; grupo_nome: string }[] = [];
        for (const r of membrosResultado) {
          const rk = normalizeRefId(r.refExternoId);
          const g = (rk && grupoPorRef.get(rk)) || grupoPorNome.get(r.nome.trim().toLowerCase());
          if (g) itens.push({ membro_id: r.id, grupo_nome: g });
        }
        const g = await db.gravarGrupoNomeAno(targetMissaoId, anoCadastro, itens);
        relatorio.grupo_nome_ano = { ano: anoCadastro, atualizados: g.atualizados, sem_cadastro_no_ano: g.semCadastroNoAno };
      }

      // 3. Lançamentos CB (resolvendo membro_id por ref_externo_id/nome; fallback membro_nome_bruto)
      // Normaliza o ID igual ao Cadastro de Membros: "03" (como aparece em
      // "Lançamento CB") e "3" (como aparece em "Cadastro de Membros") têm
      // que casar com o mesmo membro — ver normalizeRefId em supabase_db.ts.
      // Além dos membros que vieram no arquivo, considera todos os membros já
      // gravados na missão (1 consulta). Assim, um arquivo que traga só alguns
      // membros (ou só lançamentos) continua ligando cada lançamento ao membro
      // certo pelo ID, sem gravar o lançamento como texto bruto.
      const membrosDoBanco = await db.listarMembrosRefs(targetMissaoId);
      const porRef = new Map<string, string>();
      for (const m of membrosDoBanco) {
        const rk = normalizeRefId(m.refExternoId);
        if (rk) porRef.set(rk, m.id);
      }
      for (const m of membrosResultado) {
        const rk = normalizeRefId(m.refExternoId);
        if (rk) porRef.set(rk, m.id);
      }
      // Nome não é chave única (há homônimos reais no cadastro) — mantém o
      // primeiro em caso de colisão, em vez de sobrescrever com o último.
      const porNome = new Map<string, string>();
      for (const m of [...membrosResultado, ...membrosDoBanco]) {
        const k = m.nome.trim().toLowerCase();
        if (!porNome.has(k)) porNome.set(k, m.id);
      }
      const lancamentosResolvidos = lancamentosValidados.validos.map((l: any) => {
        let membro_id: string | undefined = undefined;
        const refKey = normalizeRefId(l.membro_ref_externo_id);
        if (refKey && porRef.has(refKey)) {
          membro_id = porRef.get(refKey);
        } else if (l.membro_nome_bruto && porNome.has(String(l.membro_nome_bruto).trim().toLowerCase())) {
          membro_id = porNome.get(String(l.membro_nome_bruto).trim().toLowerCase());
        }
        if (!membro_id) coletor.add('lancamento_sem_membro', 'Lançamentos sem membro correspondente (gravados como texto bruto)', String(l.membro_nome_bruto || l.membro_ref_externo_id || '(sem identificação)'), l.data_recebimento || undefined);
        return {
          membro_id,
          membro_nome_bruto: membro_id ? undefined : (l.membro_nome_bruto || l.membro_ref_externo_id),
          data_recebimento: l.data_recebimento,
          disponivel: l.disponivel,
          valor_10: Number(l.valor_10 || 0),
          valor_5: Number(l.valor_5 || 0),
          observacao: l.observacao,
          mensagem_enviada: !!l.mensagem_enviada,
          data_ultimo_envio: l.data_ultimo_envio
        };
      });
      relatorio.lancamentos = await db.insertLancamentosBatch(targetMissaoId, lancamentosResolvidos);

      // 4. Benfeitores + 5. Benfeitorias (Lançamento Benfeitor -> tipo "Dinheiro").
      // Tudo em memória + poucas chamadas ao banco (ver importarBenfeitoresProvidencia).
      const listaBenfeitores: any[] = Array.isArray(body.benfeitores) ? body.benfeitores : [];
      const listaBenfeitorias: any[] = Array.isArray(body.benfeitorias) ? body.benfeitorias : [];
      if (listaBenfeitores.length > 0 || listaBenfeitorias.length > 0) {
        const benfeitoresValidados = validarLote(ImportBenfeitorRowSchema, listaBenfeitores);
        const benfeitoriasValidadas = validarLote(ImportBenfeitoriaRowSchema, listaBenfeitorias);
        // Avisos agrupados (uma linha por tipo), não um por item.
        if (benfeitoresValidados.issues.length > 0) {
          const i = benfeitoresValidados.issues[0];
          avisosOutros.push(`Benfeitores: ${benfeitoresValidados.issues.length} item(ns) fora do esperado (ex.: item ${i.linha + 1}: ${i.mensagem}).`);
        }
        if (benfeitoriasValidadas.issues.length > 0) {
          const i = benfeitoriasValidadas.issues[0];
          avisosOutros.push(`Lançamentos de benfeitores: ${benfeitoriasValidadas.issues.length} item(ns) fora do esperado (ex.: item ${i.linha + 1}: ${i.mensagem}).`);
        }

        const relBenf = await db.importarBenfeitoresProvidencia(
          targetMissaoId, benfeitoresValidados.validos, benfeitoriasValidadas.validos
        );
        relatorio.benfeitores = relBenf.benfeitores;
        relatorio.benfeitorias = relBenf.benfeitorias;
        relatorio.benfeitorias_confirmadas = relBenf.benfeitorias_confirmadas;
        avisosOutros.push(...relBenf.avisos);
      }

      // Monta os avisos: estruturados/agrupados (telas novas) + texto compacto (clientes antigos).
      relatorio.avisos_agrupados = coletor.agrupados();
      relatorio.avisos_outros = avisosOutros;
      relatorio.avisos = [...coletor.linhas(), ...avisosOutros];

      return new Response(JSON.stringify(relatorio), { status: 201, headers });
    }

    // TIPOS DE BENFEITORIA (Catálogo Global)
    if (entity === 'tipos' && method === 'GET') {
      const list = await db.getTipos();
      return new Response(JSON.stringify(list), { headers });
    }

    // INTERAÇÕES CRUD
    if (entity === 'interacoes') {
      if (method === 'GET') {
        const list = await db.getInteracoes(missaoFilter);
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
        const list = await db.getOracoes(missaoFilter);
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
        const list = await db.getMensagens(missaoFilter);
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
        const list = await db.getNotificacoes(missaoFilter);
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
      // Busca por trecho (typeahead): GET /api/membros/busca?q=maria
      if (id === 'busca' && method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim();
        // Valida o termo: mínimo 2, máximo 60 caracteres (letras, números, espaço, . ' -)
        if (q.length < 2 || q.length > 60 || !/^[\p{L}\p{N} .'\-]+$/u.test(q)) {
          return new Response(JSON.stringify([]), { headers });
        }
        const resultados = await db.buscarMembros(missaoFilter, q, 50);
        return new Response(JSON.stringify(resultados), { headers });
      }

      if (!id && method === 'GET') {
        const list = await db.getMembros(missaoFilter);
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
          if (!settings.wopsh_api_key || !settings.wopsh_api_key.trim()) {
            return new Response(
              JSON.stringify({ error: 'Chave do wopsh não cadastrada. Cadastre em Membros → Configurações → Conexão wopsh.' }),
              { status: 400, headers }
            );
          }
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
        // A chave nunca volta para o navegador: só informamos se já existe uma cadastrada.
        return new Response(
          JSON.stringify({
            wopsh_api_url: settings.wopsh_api_url,
            wopsh_api_key: '',
            wopsh_api_key_definida: !!(settings.wopsh_api_key && settings.wopsh_api_key.trim())
          }),
          { headers }
        );
      }

      if (method === 'POST') {
        const body: any = await context.request.json();
        const atual = await db.getSettings(targetMissaoId);
        const novaChave = typeof body.wopsh_api_key === 'string' ? body.wopsh_api_key.trim() : '';
        // Campo vazio = manter a chave já cadastrada.
        await db.setSettings(targetMissaoId, body.wopsh_api_url, novaChave || atual.wopsh_api_key);
        return new Response(JSON.stringify({ success: true }), { headers });
      }
    }

    // ENVIOS MENSAIS
    if (entity === 'envios') {
      if (method === 'GET') {
        const list = await db.getEnvios(missaoFilter);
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
        const list = await db.getCampanhas(missaoFilter);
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

      const { GoogleGenAI } = await import('@google/genai');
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
