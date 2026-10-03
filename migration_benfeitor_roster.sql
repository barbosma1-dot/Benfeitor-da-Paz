-- =====================================================================
-- BENFEITOR DA PAZ — Sincronização com o Wop: leitura de grupos e participantes
-- Rodar no SQL Editor do Supabase do BENFEITOR (projeto "BP e CB"). Idempotente, não altera dados.
--
-- [CONFIRMAR] Esta função reutiliza benfeitor_integration_check(p_key), que deve ser a mesma
-- usada por benfeitor_integration_providencia. Se no seu banco ela tiver outro nome, o bloco
-- abaixo avisa e nada é criado.
-- [CONFIRMAR] Colunas lidas de membros_obra/grupos: nome, telefone, email, data_nascimento,
-- situacao, grupo_id, missao_id (membros) e nome, missao_id (grupos). As opcionais são lidas
-- por to_jsonb(), então coluna ausente vira nulo em vez de erro.
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'benfeitor_integration_check') then
    raise exception 'benfeitor_integration_check não existe neste banco. Informe o nome da função de chave usada por benfeitor_integration_providencia.';
  end if;
end $$;

create or replace function public.benfeitor_integration_roster(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not public.benfeitor_integration_check(p_key) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  return jsonb_build_object('missions', coalesce((
    select jsonb_agg(jsonb_build_object(
      'mission_id', mi.id,
      'mission_name', mi.nome,
      'state', to_jsonb(mi) ->> 'estado',
      'groups', coalesce((
        select jsonb_agg(jsonb_build_object('ext_id', g.id, 'name', g.nome, 'tipo', to_jsonb(g) ->> 'tipo') order by g.nome)
          from public.grupos g where g.missao_id = mi.id), '[]'::jsonb),
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'ext_id', m.id,
                 'name', m.nome,
                 'phone', m.telefone,
                 'email', lower(nullif(btrim(coalesce(m.email, '')), '')),
                 'birth_date', to_jsonb(m) ->> 'data_nascimento',
                 'active', coalesce(to_jsonb(m) ->> 'situacao', 'ativo') = 'ativo',
                 'group_ext_id', to_jsonb(m) ->> 'grupo_id') order by m.nome)
          from public.membros_obra m where m.missao_id = mi.id), '[]'::jsonb)
    ) order by mi.nome)
    from public.missoes mi where coalesce((to_jsonb(mi) ->> 'ativo')::boolean, true)), '[]'::jsonb));
end $$;

revoke all on function public.benfeitor_integration_roster(text) from public;
grant execute on function public.benfeitor_integration_roster(text) to anon, authenticated, service_role;
