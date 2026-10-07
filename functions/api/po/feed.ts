import { poSync, restDb, type PoSyncEnv } from './_posync';

// POST /api/po/feed[?force=1|?full=1] — sincroniza o Benfeitor com o feed contínuo do PO (identidade, nível, catálogo).
// Qualquer usuário logado e cadastrado em usuarios_admin dispara a sincronização normal (1 por minuto, limitado no banco).
// force/full só para super_admin. Exige Bearer do Supabase do Benfeitor. Sem CORS. A chave do PO fica só no servidor.
// (O envio de realizado ao PO continua em /api/po/sync; este endpoint é a direção PO -> Benfeitor.)
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

export const onRequestPost = async (context: { request: Request; env: PoSyncEnv }) => {
  const { request, env } = context;
  const header = request.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return json({ error: 'Não autorizado.' }, 401);
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Supabase não está configurado no servidor.' }, 500);

  let email = '';
  try {
    const u = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` }
    });
    if (!u.ok) return json({ error: 'Sessão inválida ou expirada.' }, 401);
    email = String((await u.json())?.email ?? '').toLowerCase();
  } catch {
    return json({ error: 'Autenticação indisponível.' }, 503);
  }
  if (!email) return json({ error: 'E-mail indisponível na sessão.' }, 401);

  const q = new URL(request.url).searchParams;
  const out = await poSync({ email }, env, { force: q.get('force') === '1', full: q.get('full') === '1' }, restDb(env));
  return json(out.body, out.status);
};
