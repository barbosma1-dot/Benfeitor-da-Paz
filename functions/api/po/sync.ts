// POST /api/po/sync — envia ao PO Shalom o realizado e o previsto AGREGADOS (comunhão de bens e Benfeitoria)
// e os usuários administradores (para o vínculo por e-mail). Só super_admin.
// A chave do PO fica no servidor (Cloudflare Pages), nunca no navegador, e nunca é devolvida nem registrada.
// LGPD: só valores somados por missão, mês e tipo. Nenhum nome de benfeitor/membro, CPF ou valor individual sai daqui.
//
// Corpo (JSON): { "action": "ingest" | "link", "year": 2026 }   (year só para "ingest"; padrão = ano corrente)
// Variáveis de ambiente (Cloudflare Pages > Settings > Variables, tipo Secret):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY          (já existem no Benfeitor)
//   PO_SUPABASE_URL, PO_SUPABASE_ANON_KEY            (URL e chave anon do projeto "Project PO")
//   PO_BENFEITOR_INGEST_KEY                          (chave inbound do PO: escopos identity:link e snapshot:write)

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  PO_SUPABASE_URL?: string;
  PO_SUPABASE_ANON_KEY?: string;
  PO_BENFEITOR_INGEST_KEY?: string;
}

export interface PoRow {
  mission_id: string;
  mission_name: string;
  month: number;
  kind: 'comunhao' | 'benfeitoria';
  previsto: number;
  realizado: number;
  realizado_10?: number;
  realizado_5?: number;
  lancamentos: number;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

const enc = encodeURIComponent;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const norm = (v: unknown) =>
  String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const monthOf = (d: unknown, ano: number): number | null => {
  const s = String(d ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  if (Number(s.slice(0, 4)) !== ano) return null;
  const m = Number(s.slice(5, 7));
  return m >= 1 && m <= 12 ? m : null;
};

/**
 * Agrega por missão/mês/tipo. Regras (iguais às seções do Resumo da Providência, sem o filtro "ativo no mês"):
 *  - comunhão, previsto = metas CAL_10 + CAL_5 + OBRA_10 do mês;
 *  - comunhão, realizado_10 = valor_10 dos lançamentos de membros Aliança ou Obra (fora de grupo de difusão);
 *  - comunhão, realizado_5  = valor_5 dos lançamentos de membros Aliança (fora de grupo de difusão);
 *  - comunhão, realizado = realizado_10 + realizado_5;
 *  - Benfeitoria, previsto = meta BENFEITOR; realizado = soma de benfeitorias.valor do mês.
 * Só emite linhas com algum valor ou lançamento.
 */
export function buildPoRows(input: {
  ano: number;
  missoes: Array<{ id: string; nome: string }>;
  metas: Array<{ missao_id: string; mes: number; secao: string; valor_previsto: number }>;
  membros: Array<{ id: string; tipo_membro?: string | null; grupo_difusao?: boolean | null }>;
  lancamentos: Array<{ missao_id: string; membro_id?: string | null; data_recebimento?: string | null; valor_10?: number; valor_5?: number }>;
  benfeitorias: Array<{ missao_id: string; data?: string | null; valor?: number | null }>;
}): PoRow[] {
  const { ano } = input;
  const membro = new Map(input.membros.map((m) => [String(m.id), m]));
  type Acc = { prev: number; r10: number; r5: number; n: number };
  const com = new Map<string, Acc>();
  const ben = new Map<string, Acc>();
  const get = (map: Map<string, Acc>, k: string) => {
    let a = map.get(k);
    if (!a) { a = { prev: 0, r10: 0, r5: 0, n: 0 }; map.set(k, a); }
    return a;
  };
  const key = (missao: string, mes: number) => `${missao}|${mes}`;

  for (const t of input.metas) {
    const mes = Number(t.mes);
    if (!(mes >= 1 && mes <= 12)) continue;
    if (['CAL_10', 'CAL_5', 'OBRA_10'].includes(t.secao)) get(com, key(t.missao_id, mes)).prev += num(t.valor_previsto);
    else if (t.secao === 'BENFEITOR') get(ben, key(t.missao_id, mes)).prev += num(t.valor_previsto);
  }
  for (const l of input.lancamentos) {
    const mes = monthOf(l.data_recebimento, ano);
    if (!mes) continue;
    const m = l.membro_id ? membro.get(String(l.membro_id)) : undefined;
    if (!m || m.grupo_difusao) continue;
    const tipo = norm(m.tipo_membro);
    const a = get(com, key(l.missao_id, mes));
    let counted = false;
    if ((tipo === 'alianca' || tipo === 'obra') && num(l.valor_10) > 0) { a.r10 += num(l.valor_10); counted = true; }
    if (tipo === 'alianca' && num(l.valor_5) > 0) { a.r5 += num(l.valor_5); counted = true; }
    if (counted) a.n += 1;
  }
  for (const b of input.benfeitorias) {
    const mes = monthOf(b.data, ano);
    if (!mes || !(num(b.valor) > 0)) continue;
    const a = get(ben, key(b.missao_id, mes));
    a.r10 += num(b.valor); // acumulador de realizado da Benfeitoria
    a.n += 1;
  }

  const rows: PoRow[] = [];
  for (const mi of input.missoes) {
    for (let mes = 1; mes <= 12; mes++) {
      const c = com.get(key(mi.id, mes));
      if (c && (c.prev || c.r10 || c.r5 || c.n)) {
        rows.push({
          mission_id: mi.id, mission_name: mi.nome, month: mes, kind: 'comunhao',
          previsto: r2(c.prev), realizado: r2(c.r10 + c.r5), realizado_10: r2(c.r10), realizado_5: r2(c.r5), lancamentos: c.n
        });
      }
      const b = ben.get(key(mi.id, mes));
      if (b && (b.prev || b.r10 || b.n)) {
        rows.push({
          mission_id: mi.id, mission_name: mi.nome, month: mes, kind: 'benfeitoria',
          previsto: r2(b.prev), realizado: r2(b.r10), lancamentos: b.n
        });
      }
    }
  }
  return rows;
}

export async function poSync(
  authHeader: string | null,
  body: any,
  env: Env,
  fetchImpl: typeof fetch = fetch
): Promise<{ status: number; body: any }> {
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return { status: 401, body: { error: 'Não autorizado.' } };
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return { status: 500, body: { error: 'Supabase não está configurado no servidor.' } };
  }
  if (!env.PO_SUPABASE_URL?.startsWith('https://') || !env.PO_SUPABASE_ANON_KEY || !env.PO_BENFEITOR_INGEST_KEY) {
    return { status: 503, body: { error: 'Integração com o PO não configurada.', configured: false } };
  }
  const action = body?.action === 'link' ? 'link' : body?.action === 'ingest' ? 'ingest' : null;
  if (!action) return { status: 400, body: { error: 'action deve ser "ingest" ou "link".' } };
  const ano = Number(body?.year ?? new Date().getFullYear());
  if (action === 'ingest' && !(Number.isInteger(ano) && ano >= 2000 && ano <= 2100)) {
    return { status: 400, body: { error: 'Ano inválido.' } };
  }

  const base = env.SUPABASE_URL.replace(/\/+$/, '');
  const sh = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  const rest = async (path: string): Promise<any[]> => {
    const out: any[] = [];
    for (let page = 0; page < 20; page++) {
      const r = await fetchImpl(`${base}/rest/v1/${path}`, {
        headers: { ...sh, Range: `${page * 1000}-${page * 1000 + 999}`, 'Range-Unit': 'items' }
      });
      if (!r.ok) throw new Error(`rest ${r.status}`);
      const rows = await r.json();
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
    throw new Error('volume acima do limite de uma chamada');
  };
  const callPo = async (fn: string, args: Record<string, unknown>) =>
    fetchImpl(`${env.PO_SUPABASE_URL!.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.PO_SUPABASE_ANON_KEY!,
        Authorization: `Bearer ${env.PO_SUPABASE_ANON_KEY}`
      },
      body: JSON.stringify({ p_key: env.PO_BENFEITOR_INGEST_KEY, ...args })
    });
  const poFail = (r: Response) =>
    ({
      status: 502,
      body: {
        error: r.status === 400 || r.status === 401 || r.status === 403
          ? 'O PO recusou a chave ou os dados enviados.'
          : r.status === 429 || r.status === 503 ? 'O PO limitou as chamadas; tente em 1 minuto.'
          : 'O PO não respondeu como esperado.'
      }
    });

  try {
    // 1) Quem é o usuário: só super_admin
    const u = await fetchImpl(`${base}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` }
    });
    if (!u.ok) return { status: 401, body: { error: 'Sessão inválida ou expirada.' } };
    const email = String((await u.json())?.email ?? '').toLowerCase();
    if (!email) return { status: 401, body: { error: 'E-mail indisponível na sessão.' } };
    const adm = (await rest(`usuarios_admin?select=nivel_acesso&email=eq.${enc(email)}`))[0];
    if (!adm || adm.nivel_acesso !== 'super_admin') return { status: 403, body: { error: 'Apenas super_admin envia dados ao PO.' } };

    if (action === 'link') {
      const users = await rest('usuarios_admin?select=id,email&order=email');
      if (users.length > 40) return { status: 413, body: { error: 'Mais de 40 usuários: envie em lotes.' } };
      const res = { linked: 0, pending: 0, failed: 0 };
      for (const x of users) {
        const r = await callPo('po_link_external_user', {
          p_app: 'benfeitor', p_external_user_id: String(x.id), p_email: String(x.email), p_funcao: null
        });
        if (!r.ok) { res.failed++; continue; }
        const st = (await r.json())?.status;
        if (st === 'linked') res.linked++; else res.pending++;
      }
      return { status: 200, body: { action, total: users.length, ...res } };
    }

    // 2) Dados do Benfeitor (service role só aqui, no servidor)
    const from = `${ano}-01-01`, to = `${ano}-12-31`;
    const missoes = await rest('missoes?select=id,nome&ativo=eq.true&order=nome');
    const metas = await rest(`metas_providencia?select=missao_id,mes,secao,valor_previsto&ano=eq.${ano}`);
    const membros = await rest('membros_obra?select=id,tipo_membro,grupo_difusao');
    const lancamentos = await rest(`lancamentos_cb?select=missao_id,membro_id,data_recebimento,valor_10,valor_5&data_recebimento=gte.${from}&data_recebimento=lte.${to}`);
    const benfeitorias = await rest(`benfeitorias?select=missao_id,data,valor&data=gte.${from}&data=lte.${to}`);

    const rows = buildPoRows({ ano, missoes, metas, membros, lancamentos, benfeitorias });
    if (rows.length > 5000) return { status: 413, body: { error: 'Mais de 5000 linhas agregadas.' } };

    // 3) Envio ao PO (idempotente por ano/mês/missão/tipo; versão = data do cálculo)
    const calc = new Date().toISOString();
    const r = await callPo('po_benfeitor_ingest', {
      p_year: ano, p_version: `bp-${calc.slice(0, 10)}`, p_calculated_at: calc, p_origin: 'benfeitor', p_rows: rows
    });
    if (!r.ok) return poFail(r);
    const out = await r.json();
    return {
      status: 200,
      body: { action, year: ano, sent: rows.length, upserted: out?.upserted, stale_skipped: out?.stale_skipped, unlinked_rows: out?.unlinked_rows, version: out?.version }
    };
  } catch {
    return { status: 502, body: { error: 'Não foi possível concluir o envio.' } };
  }
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  let body: any = {};
  try { body = await context.request.json(); } catch { /* corpo vazio */ }
  const out = await poSync(context.request.headers.get('Authorization'), body, context.env);
  return json(out.body, out.status);
};
