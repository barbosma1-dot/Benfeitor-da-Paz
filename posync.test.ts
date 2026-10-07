// Testes do núcleo da sincronização (sem rede e sem banco): npx tsx scripts/posync.test.ts
import { poSync, sameScope, type PoSyncDb, type CallerScope } from '../functions/api/po/_posync';
import { shouldReloadAfterSync } from '../src/lib/poSyncReload';

let n = 0;
const ok = (c: unknown, m: string) => { if (!c) { console.error('FALHOU:', m); process.exit(1); } };
const env = { PO_SUPABASE_URL: 'https://po.example.co', PO_SUPABASE_ANON_KEY: 'anon', PO_SYNC_KEY: 'k'.repeat(40) };

function fakeDb(opts: { scope?: CallerScope | null; scopeAfter?: CallerScope | null; claim?: any; apply?: any } = {}) {
  const calls: Array<[string, any]> = [];
  let scopeCalls = 0;
  const base: CallerScope = { nivel_acesso: 'admin', regionais: [], missoes: ['m1'] };
  const db: PoSyncDb = {
    async rpc(fn, args) {
      calls.push([fn, args]);
      if (fn === 'bp_po_sync_claim') return { data: opts.claim ?? { run: true, cursor: 5, has_snapshot: true }, error: null };
      if (fn === 'bp_po_apply_events' || fn === 'bp_po_apply_snapshot')
        return { data: opts.apply ?? { catalog_changed: 1, users_changed: 2, errors: 0 }, error: null };
      return { data: null, error: null };
    },
    async callerScope() {
      scopeCalls++;
      if (scopeCalls === 1) return opts.scope === undefined ? base : opts.scope;
      return opts.scopeAfter === undefined ? (opts.scope === undefined ? base : opts.scope) : opts.scopeAfter;
    }
  };
  return { db, calls };
}
const feed = (pages: any[], fnLog: string[] = []): typeof fetch => {
  let i = 0;
  return (async (url: any) => {
    fnLog.push(String(url).split('/rpc/')[1]);
    const body = String(url).includes('snapshot') ? { cursor: 40, users: [], catalog: {} } : pages[Math.min(i++, pages.length - 1)];
    return new Response(JSON.stringify(body), { status: 200 });
  }) as any;
};

(async () => {
  // 1 não configurado
  let r = await poSync({ email: 'a@b.c' }, {}, {}, fakeDb().db);
  ok(r.status === 503 && r.body.configured === false, 'g1'); n++;

  // 2 sem cadastro em usuarios_admin: 403; force por quem não é super_admin: 403
  r = await poSync({ email: 'a@b.c' }, env, {}, fakeDb({ scope: null }).db);
  ok(r.status === 403, 'g2a');
  r = await poSync({ email: 'a@b.c' }, env, { force: true }, fakeDb().db);
  ok(r.status === 403, 'g2b');
  r = await poSync({ email: 'a@b.c' }, env, { full: true }, fakeDb().db);
  ok(r.status === 403, 'g2c'); n++;

  // 3 claim recusado (recent/running) não chama o PO
  const log3: string[] = [];
  r = await poSync({ email: 'a@b.c' }, env, {}, fakeDb({ claim: { run: false, reason: 'recent' } }).db, feed([], log3));
  ok(r.status === 200 && r.body.skipped === 'recent' && log3.length === 0, 'g3'); n++;

  // 4 modo changes: pagina, aplica e avança o cursor; chama po_benfeitor_changes
  const log4: string[] = [];
  const f4 = fakeDb();
  r = await poSync({ email: 'a@b.c' }, env, {}, f4.db, feed([
    { events: [{ cursor: 6 }], next_cursor: 6, has_more: true },
    { events: [{ cursor: 7 }], next_cursor: 7, has_more: false }], log4));
  ok(r.status === 200 && r.body.mode === 'changes' && r.body.cursor === 7 && r.body.pages === 2, 'g4a');
  ok(log4.every((x) => x === 'po_benfeitor_changes'), 'g4b');
  ok(f4.calls.filter((c) => c[0] === 'bp_po_apply_events').length === 2, 'g4c');
  ok(f4.calls[f4.calls.length - 1][0] === 'bp_po_sync_finish' && f4.calls[f4.calls.length - 1][1].p_status === 'ok', 'g4d'); n++;

  // 5 primeira vez (sem snapshot) e full (super_admin) usam snapshot
  const log5: string[] = [];
  r = await poSync({ email: 'a@b.c' }, env, {}, fakeDb({ claim: { run: true, cursor: 0, has_snapshot: false } }).db, feed([], log5));
  ok(r.body.mode === 'snapshot' && r.body.cursor === 40 && log5[0] === 'po_benfeitor_snapshot_full', 'g5a');
  r = await poSync({ email: 's@b.c' }, env, { full: true }, fakeDb({ scope: { nivel_acesso: 'super_admin', regionais: [], missoes: [] } }).db, feed([]));
  ok(r.status === 200 && r.body.mode === 'snapshot', 'g5b'); n++;

  // 6 full_resync_required cai para snapshot
  const log6: string[] = [];
  r = await poSync({ email: 'a@b.c' }, env, {}, fakeDb().db, feed([{ full_resync_required: true }], log6));
  ok(r.body.mode === 'snapshot' && log6.includes('po_benfeitor_snapshot_full'), 'g6'); n++;

  // 7 erro na aplicação: para, não avança o cursor, status parcial
  r = await poSync({ email: 'a@b.c' }, env, {}, fakeDb({ apply: { catalog_changed: 0, users_changed: 0, errors: 1 } }).db, feed([
    { events: [{ cursor: 6 }], next_cursor: 6, has_more: true }]));
  ok(r.status === 200 && r.body.status === 'parcial' && r.body.cursor === 5 && r.body.pages === 1, 'g7'); n++;

  // 8 falha do PO: 502, finish com 'erro', sem vazar o corpo
  const f8 = fakeDb();
  r = await poSync({ email: 'a@b.c' }, env, {}, f8.db, (async () => new Response('segredo-do-po', { status: 500 })) as any);
  ok(r.status === 502 && !JSON.stringify(r.body).includes('segredo'), 'g8a');
  ok(f8.calls[f8.calls.length - 1][1].p_status === 'erro', 'g8b'); n++;

  // 9 me_changed e recarga única
  r = await poSync({ email: 'a@b.c' }, env, {}, fakeDb({ scopeAfter: { nivel_acesso: 'admin', regionais: [], missoes: [] } }).db, feed([{ events: [], next_cursor: 5, has_more: false }]));
  ok(r.body.me_changed === true, 'g9a');
  ok(sameScope({ nivel_acesso: 'admin', regionais: ['a'], missoes: [] }, { nivel_acesso: 'admin', regionais: ['a'], missoes: [] }), 'g9b');
  const store: Record<string, string> = {};
  const st = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
  ok(shouldReloadAfterSync({ me_changed: true }, st, 500000) === true, 'g9c');
  ok(shouldReloadAfterSync({ me_changed: true }, st, 501000) === false, 'g9d');
  ok(shouldReloadAfterSync({ me_changed: false }, st, 9999999) === false, 'g9e'); n++;

  console.log(`TESTES_OK ${n} grupos`);
})();
