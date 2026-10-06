// POST /api/integrations/benfeitor-sync — Tarefa 06b-fim.
// Busca o realizado/previsto AGREGADO no Benfeitor (RPC benfeitor_integration_po_snapshot) e grava no PO
// (RPC po_benfeitor_ingest, que também regenera os projetos do setor Providência).
// Quem pode chamar: administrador do PO logado (Authorization: Bearer <access_token do usuário>); mesma origem, sem CORS.
// Credenciais só em variáveis de ambiente do Cloudflare Pages (nunca no front, nunca a service role):
//   BENFEITOR_SUPABASE_URL, BENFEITOR_SUPABASE_ANON_KEY, BENFEITOR_READ_KEY (chave de leitura do Benfeitor, em hash lá),
//   PO_BENFEITOR_INGEST_KEY (chave inbound do PO: app 'benfeitor', escopo 'snapshot:write').
// Corpo opcional: { "year": 2026 }  (padrão: ano atual).

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const ALLOWED = ["mission_id", "mission_name", "month", "kind", "previsto", "realizado", "realizado_10", "realizado_5", "lancamentos"];

export const onRequest = async (context: any) => {
  const { request, env } = context;
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "forbidden_origin" }, 403);

  const poUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const poAnon = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
  const bfUrl = env.BENFEITOR_SUPABASE_URL;
  const bfAnon = env.BENFEITOR_SUPABASE_ANON_KEY;
  const bfKey = env.BENFEITOR_READ_KEY;
  const ingestKey = env.PO_BENFEITOR_INGEST_KEY;
  if (!poUrl || !poAnon || !bfUrl || !bfAnon || !bfKey || !ingestKey) return json({ error: "not_configured" }, 500);

  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return json({ error: "unauthorized" }, 401);

  let year = new Date().getFullYear();
  try {
    const body: any = await request.json().catch(() => ({}));
    if (body?.year !== undefined) {
      const y = Number(body.year);
      if (!Number.isInteger(y) || y < 2000 || y > 2100) return json({ error: "invalid_year" }, 400);
      year = y;
    }
  } catch {
    /* corpo vazio */
  }

  try {
    // 1. só administrador do PO (conferido pelo banco, com o token do próprio usuário)
    const adm = await fetch(`${poUrl}/rest/v1/rpc/po_is_admin`, {
      method: "POST",
      headers: { apikey: poAnon, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!adm.ok || (await adm.json().catch(() => false)) !== true) return json({ error: "forbidden" }, 403);

    // 2. busca no Benfeitor (só agregados)
    const src = await fetch(`${bfUrl}/rest/v1/rpc/benfeitor_integration_po_snapshot`, {
      method: "POST",
      headers: { apikey: bfAnon, Authorization: `Bearer ${bfAnon}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_key: bfKey, p_year: year }),
    });
    const snap: any = await src.json().catch(() => null);
    if (!src.ok || !snap || !Array.isArray(snap.rows)) return json({ error: "benfeitor_unavailable" }, 502);

    // 3. defesa extra (LGPD): só os campos do contrato seguem para o PO
    const rows = snap.rows.map((r: any) => Object.fromEntries(Object.entries(r).filter(([k]) => ALLOWED.includes(k))));

    // 4. grava no PO (idempotente; versão mais antiga não sobrescreve)
    const calculatedAt = snap.calculated_at || new Date().toISOString();
    const ing = await fetch(`${poUrl}/rest/v1/rpc/po_benfeitor_ingest`, {
      method: "POST",
      headers: { apikey: poAnon, Authorization: `Bearer ${poAnon}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_key: ingestKey,
        p_year: year,
        p_version: `benfeitor-${calculatedAt}`,
        p_calculated_at: calculatedAt,
        p_rows: rows,
        p_origin: "benfeitor",
      }),
    });
    const out: any = await ing.json().catch(() => null);
    if (!ing.ok) {
      if (out?.code === "42501") return json({ error: "ingest_key_invalid" }, 502);
      if (out?.code === "54000") return json({ error: "rate_limited" }, 429);
      return json({ error: "ingest_failed", detail: out?.message || null }, 502);
    }
    return json({ ok: true, year, sent: rows.length, result: out });
  } catch {
    return json({ error: "upstream_unavailable" }, 502);
  }
};
