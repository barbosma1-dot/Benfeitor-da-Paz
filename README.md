# Shalom CRM — Portal de Benfeitores

CRM multi-tenant (multi-missão) para gestão de benfeitores, doações, partilhas e comunicação,
usado pela Comunidade Católica Shalom. Frontend em React + Vite, backend em Cloudflare Pages
Functions, banco de dados Supabase (Postgres + Auth), login via Google OAuth.

## Arquitetura

- **Frontend**: React 19 + Vite + Tailwind — `src/`
- **Backend (produção)**: Cloudflare Pages Functions — `functions/api/[[path]].ts` (rota única que
  atende toda a API, usando a Service Role Key do Supabase, nunca exposta ao navegador)
- **Backend (desenvolvimento local)**: `server.ts` (Express) usando um banco local em JSON
  (`src/db/local_db.ts`) ou Supabase, se configurado
- **Banco de dados**: Supabase (schema em `supabase-schema.sql`)
- **Autenticação**: Supabase Auth com provedor Google

## 1. Configurar o Supabase

1. Crie um projeto em https://supabase.com.
2. Vá em **SQL Editor** e execute todo o conteúdo de `supabase-schema.sql`. Isso cria as tabelas,
   políticas de RLS e insere as Regionais/Missões de exemplo.
3. **Importante — cadastre seu e-mail como super administrador**: o script já cria um super admin
   de exemplo. Edite a linha abaixo no `supabase-schema.sql` (ou rode manualmente no SQL Editor)
   trocando pelo e-mail Google que você vai usar para logar:
   ```sql
   insert into public.usuarios_admin (email, nivel_acesso, criado_por)
   values ('SEU_EMAIL@gmail.com', 'super_admin', 'Cadastro manual')
   on conflict (email) do nothing;
   ```
4. Em **Authentication → Sign In / Providers**, habilite o provedor **Google** e configure o
   Client ID/Secret do Google Cloud Console.
5. Em **Authentication → URL Configuration**, adicione a URL final do seu site (ex:
   `https://seu-projeto.pages.dev`) tanto em *Site URL* quanto em *Redirect URLs*.
6. Anote:
   - `Project URL` → usado como `SUPABASE_URL` e `VITE_SUPABASE_URL`
   - `anon public key` → usado como `VITE_SUPABASE_ANON_KEY`
   - `service_role key` → usado como `SUPABASE_SERVICE_ROLE_KEY` (⚠️ nunca coloque no frontend)

## 2. Variáveis de ambiente

### Build do frontend (Cloudflare Pages → Settings → Environment variables)
| Variável | Descrição |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Chave anônima (pública) do Supabase |

### Funções de backend (Cloudflare Pages → Settings → Functions → Secrets)
| Variável | Descrição |
|---|---|
| `SUPABASE_URL` | URL do projeto Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave de serviço (secreta) do Supabase |
| `GEMINI_API_KEY` | Chave da API Gemini, usada na transcrição de áudio |
| `OWNER_EMAIL` | E-mail do proprietário do sistema, protegido contra remoção/rebaixamento acidental |
| `ALLOWED_ORIGIN` | *(recomendado)* URL exata do site publicado, ex: `https://seu-projeto.pages.dev`, para restringir o CORS |
| `FRAME_ANCESTORS` | *(opcional)* domínio autorizado a incorporar o app em um `<iframe>`, se necessário |

Nunca coloque `SUPABASE_SERVICE_ROLE_KEY` ou `GEMINI_API_KEY` em variáveis que começam com
`VITE_`, pois essas são incluídas no código enviado ao navegador.

## 3. Publicar no Cloudflare Pages

1. Suba este repositório para o GitHub.
2. Em Cloudflare Pages, clique em **Create a project → Connect to Git** e selecione o repositório.
3. Configurações de build:
   - Build command: `npm run build`
   - Build output directory: `dist`
4. Configure as variáveis de ambiente da seção acima (tanto para *Production* quanto *Preview*, se
   for usar).
5. Publique. O Cloudflare detecta automaticamente a pasta `functions/` e publica a API em
   `/api/*`.

## 4. Rodando localmente

```bash
npm install
cp .env.example .env
# preencha GEMINI_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
npm run dev
```

Sem Supabase configurado, o servidor local usa um banco de dados de exemplo em arquivo JSON
(`src/db/db.json`), o que é útil para testar a interface sem afetar dados reais.

## 5. Painel de Administração

Usuários com `nivel_acesso = 'super_admin'` (tabela `usuarios_admin`) têm acesso completo à aba
**Painel de Administração**, incluindo:
- Criar, editar e ativar/inativar **Missões** (cidades onde a comunidade atua)
- Criar e editar **Regionais** (agrupamento de missões)
- Conceder, editar e revogar acessos de outros administradores, vinculando-os a missões
  específicas

Usuários com `nivel_acesso = 'admin'` têm acesso somente leitura a esse painel e só enxergam
dados das missões às quais foram explicitamente vinculados (tabela `usuario_missoes`).

## 6. Segurança

- A chave `service_role` do Supabase só é usada no backend (`functions/api/[[path]].ts`), nunca no
  navegador.
- Todas as rotas de API exigem um token válido do Supabase Auth e checam a tabela
  `usuarios_admin` antes de liberar qualquer dado.
- O e-mail definido em `OWNER_EMAIL` não pode ser removido nem rebaixado, mesmo por outro super
  administrador, evitando bloqueio acidental do sistema.
- Configure `ALLOWED_ORIGIN` em produção para restringir quem pode chamar a API.
