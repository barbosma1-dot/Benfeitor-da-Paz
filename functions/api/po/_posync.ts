// Integração Benfeitor <- PO, Tarefa 11d: consome o feed contínuo do PO (identidade, nível, área, escopo, catálogo).
// Só servidor: a chave do PO (PO_SYNC_KEY) nunca vai ao navegador. Sem supabase-js: fetch direto (como o /api/po/sync).
// A aplicação no banco é feita por RPCs service_role (bp_po_*). O banco é injetado (PoSyncDb) para poder testar sem rede.

export interface PoSyncEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  PO_SUPABASE_URL?: string;
  PO_SUPABASE_ANON_KEY?: string;
  PO_SYNC_KEY?: string;
}
export interface PoSyncOptions {
  force?: boolean; // ignora o limite de 60 s (só super_admin)
  full?: boolean;  // ressincronização total pelo snapshot (só super_admin)
}
export interface CallerScope { nivel_acesso: string; regionais: string[]; missoes: string[] }
export interface PoSyncDb {
  rpc(fn: string, args: Record<string, unknown>): Promise<{ data: any; error: { message: string } | null }>;
  callerScope(email: string): Promise<CallerScope | null>;
}

const PAGE_LIMIT = 200;
const MAX_PAGES = 10;

export function poSyncConfigured(env: PoSyncEnv): boolean {
  return !!(env.PO_SUPABASE_URL?.startsWith('https://') && env.PO_SUPABASE_ANON_KEY && env.PO_SYNC_KEY);
}

async function poRpc(env: PoSyncEnv, fn: string, args: Record<string, unknown>, fetchImpl: typeof fetch): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const base = (env.PO_SUPABASE_URL as string).replace(/\/+$/, '');
    const res = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.PO_SUPABASE_ANON_KEY as string,
        Authorization: `Bearer ${env.PO_SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify({ p_key: env.PO_SYNC_KEY, ...args }),
      signal: ctrl.signal
    });
    if (!res.ok) throw new Error(`po_${res.status}`); // nunca repassar o corpo do PO ao navegador
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Banco real do Benfeitor via REST com a service role (só aqui, no servidor).
export function restDb(env: PoSyncEnv, fetchImpl: typeof fetch = fetch): PoSyncDb {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const h = { apikey: String(env.SUPABASE_SERVICE_ROLE_KEY), Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const enc = encodeURIComponent;
  const get = async (path: string): Promise<any[]> => {
    const r = await fetchImpl(`${base}/rest/v1/${path}`, { headers: h });
    return r.ok ? await r.json() : [];
  };
  return {
    async rpc(fn, args) {
      const r = await fetchImpl(`${base}/rest/v1/rpc/${fn}`, {
        method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(args)
      });
      if (!r.ok) {
        const b: any = await r.json().catch(() => null);
        return { data: null, error: { message: String(b?.message || `http_${r.status}`) } };
      }
      const text = await r.text();
      return { data: text ? JSON.parse(text) : null, error: null };
    },
    async callerScope(email) {
      const e = enc(email.toLowerCase());
      const u = (await get(`usuarios_admin?select=nivel_acesso&email=ilike.${e}`))[0];
      if (!u) return null;
      const reg = await get(`usuario_regionais?select=regional_id&usuario_email=ilike.${e}`);
      const mis = await get(`usuario_missoes?select=missao_id&usuario_email=ilike.${e}`);
      return {
        nivel_acesso: String(u.nivel_acesso),
        regionais: reg.map((x) => String(x.regional_id)).sort(),
        missoes: mis.map((x) => String(x.missao_id)).sort()
      };
    }
  };
}

export const sameScope = (a: CallerScope | null, b: CallerScope | null) =>
  !!a && !!b && a.nivel_acesso === b.nivel_acesso &&
  a.regionais.join(',') === b.regionais.join(',') && a.missoes.join(',') === b.missoes.join(',');

export async function poSync(
  caller: { email: string },
  env: PoSyncEnv,
  opts: PoSyncOptions,
  db: PoSyncDb,
  fetchImpl: typeof fetch = fetch
): Promise<{ status: number; body: any }> {
  if (!poSyncConfigured(env)) {
    return { status: 503, body: { error: 'Sincronização com o PO não configurada.', configured: false } };
  }
  const before = await db.callerScope(caller.email);
  if (!before) return { status: 403, body: { error: 'Acesso negado.' } };
  if ((opts.force || opts.full) && before.nivel_acesso !== 'super_admin') {
    return { status: 403, body: { error: 'Apenas o super_admin pode forçar a sincronização.' } };
  }

  const claim = await db.rpc('bp_po_sync_claim', { p_force: !!(opts.force || opts.full) });
  if (claim.error || !claim.data) return { status: 500, body: { error: 'Sincronização indisponível.' } };
  if (!claim.data.run) return { status: 200, body: { ok: true, skipped: claim.data.reason } };

  let mode = 'changes';
  let cursor = Number(claim.data.cursor) || 0;
  const totals = { pages: 0, events: 0, catalog_changed: 0, users_changed: 0, errors: 0 };
  let failure: string | null = null;

  const runSnapshot = async () => {
    mode = 'snapshot';
    const snap = await poRpc(env, 'po_benfeitor_snapshot_full', {}, fetchImpl);
    const applied = await db.rpc('bp_po_apply_snapshot', { p_snap: snap });
    if (applied.error) throw new Error(`apply_snapshot:${applied.error.message}`.slice(0, 120));
    totals.catalog_changed += applied.data?.catalog_changed ?? 0;
    totals.users_changed += applied.data?.users_changed ?? 0;
    totals.errors += applied.data?.errors ?? 0;
    cursor = Number(snap?.cursor) || cursor;
  };

  try {
    if (opts.full || !claim.data.has_snapshot) {
      await runSnapshot();
    } else {
      for (let page = 0; page < MAX_PAGES; page++) {
        const d = await poRpc(env, 'po_benfeitor_changes', { p_since: cursor, p_limit: PAGE_LIMIT }, fetchImpl);
        if (d?.full_resync_required) { await runSnapshot(); break; }
        if (!Array.isArray(d?.events)) throw new Error('resposta_invalida');
        totals.pages++;
        totals.events += d.events.length;
        const applied = await db.rpc('bp_po_apply_events', { p_events: d.events, p_next_cursor: Number(d.next_cursor) });
        if (applied.error) throw new Error(`apply_events:${applied.error.message}`.slice(0, 120));
        totals.catalog_changed += applied.data?.catalog_changed ?? 0;
        totals.users_changed += applied.data?.users_changed ?? 0;
        if ((applied.data?.errors ?? 0) > 0) { totals.errors += applied.data.errors; break; } // cursor não avançou
        cursor = Number(d.next_cursor) || cursor;
        if (!d.has_more) break;
      }
    }
  } catch (e: any) {
    failure = String(e?.message || 'erro').slice(0, 120);
  }

  const status = failure ? 'erro' : totals.errors > 0 ? 'parcial' : 'ok';
  await db.rpc('bp_po_sync_finish', { p_status: status, p_error: failure, p_mode: mode });
  if (failure) return { status: 502, body: { error: 'Não foi possível sincronizar com o PO.', mode } };

  const after = await db.callerScope(caller.email);
  return {
    status: 200,
    body: { ok: status === 'ok', status, mode, cursor, ...totals, me_changed: after ? !sameScope(before, after) : true }
  };
}
