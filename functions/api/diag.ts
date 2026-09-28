import { SupabaseDB } from '../../src/db/supabase_db';

// DIAGNÓSTICO TEMPORÁRIO: mede o tempo de cada etapa do /api/bootstrap.
// Não devolve dados do CRM, só tempos e tamanhos. Apague depois do teste.
export const onRequest = async (context: { request: Request; env: any }) => {
  const H = { 'Content-Type': 'application/json' };
  const auth = context.request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return new Response(JSON.stringify({ error: 'sem token' }), { status: 401, headers: H });
  const token = auth.split(' ')[1];
  const db: any = new SupabaseDB(context.env.SUPABASE_URL, context.env.SUPABASE_SERVICE_ROLE_KEY);
  const out: any = {};
  const step = async (nome: string, fn: () => Promise<any>) => {
    const t = Date.now();
    try {
      const r: any = await Promise.race([fn(), new Promise((res) => setTimeout(() => res('__TIMEOUT_15s__'), 15000))]);
      if (r === '__TIMEOUT_15s__') { out[nome] = 'TIMEOUT 15s'; return null; }
      let kb: any = undefined;
      try { kb = Math.round(JSON.stringify(r).length / 1024); } catch {}
      out[nome] = `${Date.now() - t}ms` + (kb !== undefined ? `, ${kb}KB` : '') + (Array.isArray(r) ? `, ${r.length} linhas` : '');
      return r;
    } catch (e: any) {
      out[nome] = `ERRO ${Date.now() - t}ms: ${String(e?.message || e)}`;
      return null;
    }
  };
  const u: any = await step('1_getUser', () => db.client.auth.getUser(token));
  const email = u?.data?.user?.email;
  if (!email) return new Response(JSON.stringify(out, null, 2), { headers: H });
  const admin: any = await step('2_checkAdmin', () => db.checkAdminAccess(email));
  out.nivel = admin?.nivel_acesso;
  if (!admin || admin.nivel_acesso !== 'super_admin') return new Response(JSON.stringify(out, null, 2), { headers: H });
  await step('3_missoes', () => db.getMissoes());
  await step('4_benfeitores', () => db.getBenfeitores('all'));
  await step('5_tipos', () => db.getTipos());
  await step('6_benfeitorias', () => db.getBenfeitorias('all'));
  await step('7_interacoes', () => db.getInteracoes('all'));
  await step('8_oracoes', () => db.getOracoes('all'));
  await step('9_mensagens', () => db.getMensagens('all'));
  await step('10_membros', () => db.getMembros('all'));
  await step('11_notificacoes', () => db.getNotificacoes('all'));
  await step('12_envios', () => db.getEnvios('all'));
  await step('13_conversoes', () => db.getConversoes('all'));
  await step('14_campanhas', () => db.getCampanhas('all'));
  return new Response(JSON.stringify(out, null, 2), { headers: H });
};
