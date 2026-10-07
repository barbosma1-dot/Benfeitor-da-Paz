# Benfeitor da Paz ← PO Shalom: sincronização contínua (Tarefa 11d)

Direção **PO → Benfeitor**: identidade, nível, área e catálogo (regional, missão). O envio do realizado agregado **Benfeitor → PO** continua em `/api/po/sync` (sem mudança).

## Como funciona
- Modelo puxar: o Benfeitor consulta o feed do PO **no login** (gancho em `src/main.tsx`) e pelo botão **Sync PO** (só super_admin). O banco limita a 1 sincronização por minuto; `force`/`full` só super_admin.
- Endpoint: `POST /api/po/feed[?force=1|?full=1]` (Bearer da sessão do Benfeitor; sem CORS). A chave do PO fica só no servidor.
- Feed do PO: `po_benfeitor_changes(p_key, p_since, p_limit)` e `po_benfeitor_snapshot_full(p_key)` (chave `benfeitor/outbound/sync:read`). Se o PO pedir `full_resync_required`, o Benfeitor faz o snapshot.
- Aplicação no banco: RPCs `bp_po_apply_events`, `bp_po_apply_snapshot`, `bp_po_sync_claim`, `bp_po_sync_finish` (somente `service_role`). Cursor só avança sem erro e nunca volta; tudo é idempotente.
- Estado e mapa: `bp_po_sync_state`, `bp_po_entity_map`, `bp_po_sync_log` (sem e-mails, 30 dias). Status para o super_admin: `bp_po_sync_status()`.

## Mapeamento de nível (conservador)
| PO | Benfeitor |
|---|---|
| regional_coordinator (regional aprovada) | `coord_regional` + `usuario_regionais` |
| mission_coordinator (missão aprovada) | `admin` + `usuario_missoes` |
| sector_coordinator | `admin` na missão **só se** o setor aprovado for "Providência" |
| user, escopo não mapeado que reduz o nível, usuário desativado | **sem acesso** |

"Sem acesso" = linha mantida em `usuarios_admin` como `admin` sem missão/regional (o CRM responde 403; nada é apagado e a volta é só um novo upsert). A área (financeiro|apostólico|formativo) é gravada em `usuarios_admin.area`; ainda não há filtro por área no Benfeitor (tarefa própria).

## Regras
- `super_admin` nunca é alterado pelo feed; nenhum nível externo gera `super_admin`; o feed **não cria usuários** (o usuário precisa existir em `usuarios_admin`; vínculo por id e, na falta, por e-mail em minúsculas).
- Renomear no PO renomeia `regionais.nome` e `missoes.nome` (sem espaços sobrando). Dados financeiros ficam ligados por `missao_id`, então nada financeiro é renomeado ou movido. Mudança de regional da missão no PO atualiza `missoes.regional_id`.
- Missão removida no PO: `missoes.ativo = false` (lançamentos e histórico permanecem); volta a `true` se o PO a reativar. Regional removida: só inativa no mapa.
- Setores não existem no Benfeitor: ficam só no mapa (nome, área, missão) para decidir o acesso de "Providência".
- Rebaixar/remover no PO derruba o acesso na mesma sincronização; se o próprio usuário mudou, a página recarrega uma única vez.
- Snapshot sem usuários é recusado quando já houve usuários sincronizados.

## Para ativar (ação do dono)
1. No PO (admin): `select po_issue_integration_key('benfeitor','outbound',array['sync:read'],'Benfeitor sync feed');` e guardar a chave só no servidor.
2. Cloudflare Pages do Benfeitor (Secrets): `PO_SUPABASE_URL`, `PO_SUPABASE_ANON_KEY`, `PO_SYNC_KEY` (já existem `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`). Redeploy.
3. SQL Editor do Benfeitor: rodar `migration_task11d_po_sync_consumer.sql`, depois `tests/bp_task11d_tests.sql` (esperado: erro `TESTES_OK 9 grupos`, que desfaz tudo).
4. No PO: aprovar os vínculos de regionais/missões do app `benfeitor` e dos usuários (`po_link_external_user` pelo botão de vínculo existente em `/api/po/sync`, ação `link`). Sem vínculos aprovados o feed não altera nada.
5. Entrar no Benfeitor como super_admin e usar **Sync PO → Ressincronizar tudo** uma vez.

## Limites conhecidos
- Sem agendamento (Cloudflare Pages): sincroniza no login e pelo botão.
- Um único conjunto de missões por usuário (cada evento define o escopo inteiro do usuário).
- O PO só envia usuários com vínculo `linked` e e-mail confirmado; quem não estiver no snapshot perde o acesso na ressincronização total.
