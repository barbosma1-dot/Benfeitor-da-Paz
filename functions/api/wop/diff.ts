// GET /api/wop/diff — compara participantes e grupos do Benfeitor com a cópia que está no Wop.
// Só leitura. A chave do Wop fica no servidor (Cloudflare Pages), nunca no navegador.
// Rota própria: tem prioridade sobre o functions/api/[[path]].ts, então faz a própria autenticação.

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  WOP_SUPABASE_URL?: string;
  WOP_SUPABASE_ANON_KEY?: string;
  WOP_INTEGRATION_KEY?: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

const enc = encodeURIComponent;
const clean = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};
const dateOnly = (v: unknown) => {
  const s = clean(v);
  return s ? s.slice(0, 10) : null;
};

export async function wopDiff(
  authHeader: string | null,
  env: Env,
  fetchImpl: typeof fetch = fetch
): Promise<{ status: number; body: any }> {
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return { status: 401, body: { error: 'Não autorizado.' } };
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { status: 500, body: { error: 'Supabase não está configurado no servidor.' } };
  }
  if (!env.WOP_SUPABASE_URL?.startsWith('https://') || !env.WOP_SUPABASE_ANON_KEY || !env.WOP_INTEGRATION_KEY) {
    return { status: 503, body: { error: 'Integração com o Wop não configurada.', configured: false } };
  }

  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  const sh = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const rest = async (path: string): Promise<any[]> => {
    const r = await fetchImpl(`${base}/rest/v1/${path}`, { headers: sh });
    if (!r.ok) throw new Error(`rest ${r.status}`);
    return r.json();
  };

  try {
    // 1) Quem é o usuário
    const u = await fetchImpl(`${base}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` }
    });
    if (!u.ok) return { status: 401, body: { error: 'Sessão inválida ou expirada.' } };
    const email = String((await u.json())?.email ?? '').toLowerCase();
    if (!email) return { status: 401, body: { error: 'E-mail indisponível na sessão.' } };

    // 2) Acesso e missões permitidas (mesma regra do restante do Benfeitor)
    const admin = (await rest(`usuarios_admin?select=nivel_acesso&email=eq.${enc(email)}`))[0];
    if (!admin) return { status: 403, body: { error: 'Acesso negado.' } };
    let allowed: string[] | null = null; // null = todas
    if (admin.nivel_acesso === 'coord_regional') {
      const regs = (await rest(`usuario_regionais?select=regional_id&usuario_email=eq.${enc(email)}`)).map((x) => x.regional_id);
      allowed = regs.length
        ? (await rest(`missoes?select=id&regional_id=in.(${regs.map(enc).join(',')})`)).map((x) => x.id)
        : [];
    } else if (admin.nivel_acesso !== 'super_admin') {
      allowed = (await rest(`usuario_missoes?select=missao_id&usuario_email=eq.${enc(email)}`)).map((x) => x.missao_id);
    }
    if (allowed && allowed.length === 0) return { status: 200, body: { differences: [], pending: 0 } };
    const scope = allowed ? `&missao_id=in.(${allowed.map(enc).join(',')})` : '';

    // 3) Cópia que o Wop guarda (RPC protegida por chave)
    const w = await fetchImpl(`${env.WOP_SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/wop_integration_roster`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.WOP_SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.WOP_SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify({ p_key: env.WOP_INTEGRATION_KEY })
    });
    if (!w.ok) {
      const denied = w.status === 400 || w.status === 401 || w.status === 403;
      return { status: 502, body: { error: denied ? 'O Wop recusou a chave de integração.' : 'O Wop não respondeu como esperado.' } };
    }
    const wop = await w.json();
    const wopGroups = new Map<string, any>((wop?.groups ?? []).map((g: any) => [String(g.ext_id), g]));
    const wopMembers = new Map<string, any>((wop?.members ?? []).map((m: any) => [String(m.ext_id), m]));

    // 4) Benfeitor
    const groups = await rest(`grupos?select=id,nome,missao_id&order=nome${scope}`);
    const members = await rest(`membros_obra?select=*${scope}`);
    const groupName = new Map<string, string>(groups.map((g) => [String(g.id), String(g.nome ?? '')]));

    const differences: any[] = [];
    const add = (kind: string, id: string, name: string, field: string, label: string, benfeitor: string | null, wopV: string | null) =>
      differences.push({ kind, id, name, field, label, benfeitor_value: benfeitor, wop_value: wopV });

    for (const g of groups) {
      const c = wopGroups.get(String(g.id));
      if (!c) continue;
      if ((clean(g.nome) ?? '') !== (clean(c.name) ?? '')) add('group', g.id, g.nome, 'name', 'Nome do grupo', clean(g.nome), clean(c.name));
    }
    let pending = 0;
    for (const m of members) {
      if (String(m.situacao ?? 'ativo') !== 'ativo') continue;
      const c = wopMembers.get(String(m.id));
      if (!c) { pending++; continue; } // ainda não sincronizado para o Wop
      const nm = String(m.nome ?? '');
      if ((clean(m.nome) ?? '') !== (clean(c.name) ?? '')) add('member', m.id, nm, 'name', 'Nome', clean(m.nome), clean(c.name));
      if (clean(m.telefone) !== clean(c.phone)) add('member', m.id, nm, 'phone', 'Telefone', clean(m.telefone), clean(c.phone));
      if (dateOnly(m.data_nascimento) !== dateOnly(c.birth_date)) add('member', m.id, nm, 'birth_date', 'Nascimento', dateOnly(m.data_nascimento), dateOnly(c.birth_date));
      const bg = clean(m.grupo_id);
      const cg = clean(c.group_ext_id);
      if (bg !== cg) {
        add('member', m.id, nm, 'group', 'Grupo',
          bg ? groupName.get(bg) ?? null : null,
          cg ? (wopGroups.get(cg)?.name ?? null) : null);
      }
    }
    return { status: 200, body: { differences, pending, generated_at: new Date().toISOString() } };
  } catch {
    return { status: 502, body: { error: 'Não foi possível consultar o servidor.' } };
  }
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const out = await wopDiff(context.request.headers.get('Authorization'), context.env);
  return json(out.body, out.status);
};
