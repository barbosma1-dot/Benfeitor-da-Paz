-- ==========================================
-- SCHEMA SQL PARA O CRM DE BENFEITORES (COMUNIDADE SHALOM)
-- VERSÃO MULTI-TENANT (REGIONAIS -> MISSÕES -> DADOS)
-- ==========================================
-- Banco de dados: Supabase (Postgres)
-- RLS (Row-Level Security) habilitado em todas as tabelas
-- Policies baseadas no e-mail do usuário logado (JWT) e nível de acesso

-- Habilitar extensões necessárias
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==========================================
-- 1. TABELAS DE TENANCY & ACESSO
-- ==========================================

-- Tabela de Regionais (Agrupamento de Missões)
CREATE TABLE public.regionais (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome TEXT NOT NULL,
    descricao TEXT,
    criado_em TIMESTAMPTZ DEFAULT now()
);

-- Tabela de Missões (Cada cidade/missão Shalom é um Tenant isolado)
CREATE TABLE public.missoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    regional_id UUID REFERENCES public.regionais(id) ON DELETE RESTRICT,
    nome TEXT NOT NULL,              -- ex: "Fortaleza", "Guarulhos"
    cidade TEXT,
    estado TEXT,
    ativo BOOLEAN DEFAULT true,
    criado_em TIMESTAMPTZ DEFAULT now()
);

-- Tabela de Controle de Administradores
CREATE TABLE public.usuarios_admin (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    nivel_acesso TEXT NOT NULL CHECK (nivel_acesso IN ('super_admin', 'admin')),
    criado_por TEXT,               -- email de quem concedeu o acesso
    criado_em TIMESTAMPTZ DEFAULT now()
);

-- Vinculação de Usuários Administradores Comuns às Missões Permitidas
CREATE TABLE public.usuario_missoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_email TEXT NOT NULL REFERENCES public.usuarios_admin(email) ON DELETE CASCADE,
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    UNIQUE(usuario_email, missao_id)
);

-- ==========================================
-- 2. TABELAS GLOBAIS DE APOIO
-- ==========================================

-- Catálogo global de tipos de benfeitoria (Dinheiro, Alimentos, etc.)
CREATE TABLE public.tipos_benfeitoria (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ==========================================
-- 3. TABELAS DE DADOS (ESCOPADAS POR MISSÃO)
-- ==========================================

-- Benfeitores
CREATE TYPE status_benfeitor AS ENUM ('ativo', 'inativo');

CREATE TABLE public.benfeitores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    foto_url TEXT,
    telefone TEXT,
    email TEXT,
    endereco TEXT,
    data_nascimento DATE,
    data_cadastro TIMESTAMPTZ NOT NULL DEFAULT now(),
    status status_benfeitor NOT NULL DEFAULT 'ativo',
    origem TEXT
);

-- Benfeitorias (Doações)
CREATE TABLE public.benfeitorias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    benfeitor_id UUID NOT NULL REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    tipo_id UUID NOT NULL REFERENCES public.tipos_benfeitoria(id) ON DELETE RESTRICT,
    valor NUMERIC(12, 2) CHECK (valor >= 0),
    descricao TEXT,
    data DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Interações
CREATE TYPE canal_interacao AS ENUM ('ligacao', 'presencial', 'whatsapp', 'outro');

CREATE TABLE public.interacoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    benfeitor_id UUID NOT NULL REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    data TIMESTAMPTZ NOT NULL DEFAULT now(),
    canal canal_interacao NOT NULL DEFAULT 'ligacao',
    resumo TEXT NOT NULL,
    transcricao_completa TEXT,
    audio_url TEXT
);

-- Orações
CREATE TABLE public.oracoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    benfeitor_id UUID NOT NULL REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    conteudo TEXT NOT NULL,
    data DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Templates de Mensagens Padrão
CREATE TYPE tipo_mensagem AS ENUM ('aniversario', 'oracao', 'mensal_membro');

CREATE TABLE public.mensagens_padrao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    tipo tipo_mensagem NOT NULL,
    titulo TEXT NOT NULL,
    corpo TEXT NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT true
);

-- Membros da Obra
CREATE TABLE public.membros_obra (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    ref_externo_id TEXT,
    telefone TEXT,
    email TEXT,
    data_sincronizacao TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(missao_id, ref_externo_id)
);

-- Lançamentos da planilha da Providência (CB = contribuição/partilha).
-- IF NOT EXISTS mantém este schema seguro para instalações que já receberam
-- esta tabela por uma migration anterior.
CREATE TABLE IF NOT EXISTS public.lancamentos_cb (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    membro_id UUID REFERENCES public.membros_obra(id) ON DELETE SET NULL,
    membro_nome_bruto TEXT,
    data_recebimento DATE,
    disponivel TEXT,
    valor_10 NUMERIC(12, 2) NOT NULL DEFAULT 0,
    valor_5 NUMERIC(12, 2) NOT NULL DEFAULT 0,
    observacao TEXT,
    mensagem_enviada BOOLEAN NOT NULL DEFAULT false,
    data_ultimo_envio TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lancamentos_cb_missao
    ON public.lancamentos_cb(missao_id);
CREATE INDEX IF NOT EXISTS idx_lancamentos_cb_membro
    ON public.lancamentos_cb(membro_id);
CREATE INDEX IF NOT EXISTS idx_lancamentos_cb_data
    ON public.lancamentos_cb(data_recebimento);

-- Metadados dos comprovantes; o conteúdo fica no bucket privado abaixo.
CREATE TABLE IF NOT EXISTS public.comprovantes_cb (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    lancamento_id UUID NOT NULL REFERENCES public.lancamentos_cb(id) ON DELETE CASCADE,
    nome_original TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    tamanho_bytes BIGINT NOT NULL CHECK (tamanho_bytes > 0 AND tamanho_bytes <= 10485760),
    sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    storage_path TEXT NOT NULL UNIQUE,
    anexado_por TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comprovantes_cb_missao
    ON public.comprovantes_cb(missao_id);
CREATE INDEX IF NOT EXISTS idx_comprovantes_cb_lancamento
    ON public.comprovantes_cb(lancamento_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_comprovantes_cb_arquivo_lancamento
    ON public.comprovantes_cb(lancamento_id, sha256);

-- Notificações Pendentes
CREATE TYPE status_notificacao AS ENUM ('pendente', 'enviada', 'ignorada');

CREATE TABLE public.notificacoes_pendentes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    benfeitor_id UUID REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    membro_id UUID REFERENCES public.membros_obra(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    data_gatilho DATE NOT NULL DEFAULT CURRENT_DATE,
    status status_notificacao NOT NULL DEFAULT 'pendente',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Envios Mensais
CREATE TYPE status_envio AS ENUM ('enviado', 'falhou', 'pendente');

CREATE TABLE public.envios_mensais (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    membro_id UUID NOT NULL REFERENCES public.membros_obra(id) ON DELETE CASCADE,
    mensagem_id UUID NOT NULL REFERENCES public.mensagens_padrao(id) ON DELETE RESTRICT,
    data_envio TIMESTAMPTZ NOT NULL DEFAULT now(),
    status status_envio NOT NULL DEFAULT 'enviado'
);

-- Campanhas de Promoção
CREATE TABLE public.campanhas_promocao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    canal TEXT,
    data_inicio DATE,
    data_fim DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Conversões de Campanhas
CREATE TABLE public.campanha_conversoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    missao_id UUID NOT NULL REFERENCES public.missoes(id) ON DELETE CASCADE,
    campanha_id UUID NOT NULL REFERENCES public.campanhas_promocao(id) ON DELETE CASCADE,
    benfeitor_id UUID NOT NULL REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    data DATE NOT NULL DEFAULT CURRENT_DATE
);

-- Configurações específicas por missão
CREATE TABLE public.configuracoes (
    missao_id UUID PRIMARY KEY REFERENCES public.missoes(id) ON DELETE CASCADE,
    wopsh_api_url TEXT,
    wopsh_api_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ==========================================
-- 4. ÍNDICES DE PERFORMANCE E PESQUISA
-- ==========================================
CREATE INDEX idx_benfeitores_missao ON public.benfeitores(missao_id);
CREATE INDEX idx_benfeitores_status ON public.benfeitores(status);
CREATE INDEX idx_benfeitores_data_nascimento ON public.benfeitores(data_nascimento);

CREATE INDEX idx_benfeitorias_missao ON public.benfeitorias(missao_id);
CREATE INDEX idx_benfeitorias_benfeitor ON public.benfeitorias(benfeitor_id);
CREATE INDEX idx_benfeitorias_data ON public.benfeitorias(data);

CREATE INDEX idx_interacoes_missao ON public.interacoes(missao_id);
CREATE INDEX idx_interacoes_benfeitor ON public.interacoes(benfeitor_id);
CREATE INDEX idx_interacoes_data ON public.interacoes(data);

CREATE INDEX idx_oracoes_missao ON public.oracoes(missao_id);
CREATE INDEX idx_oracoes_benfeitor ON public.oracoes(benfeitor_id);

CREATE INDEX idx_mensagens_padrao_missao ON public.mensagens_padrao(missao_id);

CREATE INDEX idx_membros_obra_missao ON public.membros_obra(missao_id);

CREATE INDEX idx_notificacoes_missao ON public.notificacoes_pendentes(missao_id);
CREATE INDEX idx_notificacoes_status ON public.notificacoes_pendentes(status);
CREATE INDEX idx_notificacoes_data_gatilho ON public.notificacoes_pendentes(data_gatilho);

CREATE INDEX idx_envios_mensais_missao ON public.envios_mensais(missao_id);
CREATE INDEX idx_envios_mensais_membro ON public.envios_mensais(membro_id);

CREATE INDEX idx_campanhas_promocao_missao ON public.campanhas_promocao(missao_id);

CREATE INDEX idx_campanha_conversoes_missao ON public.campanha_conversoes(missao_id);

-- ==========================================
-- 5. SEED INICIAL DE DADOS
-- ==========================================

-- Inserir os tipos padrão de benfeitoria recomendados
INSERT INTO public.tipos_benfeitoria (nome) VALUES 
('Dinheiro'),
('Alimentos'),
('Materiais'),
('Serviços'),
('Oração')
ON CONFLICT (nome) DO NOTHING;

-- Inserir Regionais Iniciais
INSERT INTO public.regionais (id, nome, descricao) VALUES
('1a1a1a1a-1a1a-1a1a-1a1a-1a1a1a1a1a1a', 'Regional Nordeste', 'Regionais dos estados do Ceará, Rio Grande do Norte, Pernambuco, etc.'),
('2b2b2b2b-2b2b-2b2b-2b2b-2b2b2b2b2b2b', 'Regional Sudeste', 'Regionais de São Paulo, Rio de Janeiro, Minas Gerais, etc.')
ON CONFLICT (id) DO NOTHING;

-- Inserir Missões Iniciais vinculadas às Regionais
INSERT INTO public.missoes (id, regional_id, nome, cidade, estado, ativo) VALUES
('7f7f7f7f-7f7f-7f7f-7f7f-7f7f7f7f7f7f', '1a1a1a1a-1a1a-1a1a-1a1a-1a1a1a1a1a1a', 'Fortaleza', 'Fortaleza', 'CE', true),
('8e8e8e8e-8e8e-8e8e-8e8e-8e8e8e8e8e8e', '2b2b2b2b-2b2b-2b2b-2b2b-2b2b2b2b2b2b', 'Guarulhos', 'Guarulhos', 'SP', true)
ON CONFLICT (id) DO NOTHING;

-- Semente do Super Administrador Principal (barbosma1@gmail.com)
INSERT INTO public.usuarios_admin (email, nivel_acesso, criado_por) VALUES
('barbosma1@gmail.com', 'super_admin', 'Semente de Sistema')
ON CONFLICT (email) DO NOTHING;

-- ==========================================
-- 6. ROW LEVEL SECURITY (RLS) & POLICIES
-- ==========================================

-- Habilitar RLS em todas as tabelas
ALTER TABLE public.regionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.missoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios_admin ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuario_missoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tipos_benfeitoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.benfeitores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.benfeitorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oracoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mensagens_padrao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membros_obra ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lancamentos_cb ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comprovantes_cb ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso por missão ou super_admin aos lançamentos CB" ON public.lancamentos_cb;
DROP POLICY IF EXISTS "Acesso por missão ou super_admin aos comprovantes CB" ON public.comprovantes_cb;
ALTER TABLE public.notificacoes_pendentes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.envios_mensais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campanhas_promocao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campanha_conversoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracoes ENABLE ROW LEVEL SECURITY;

-- 1. Políticas de Acesso para Regionais
CREATE POLICY "Leitura livre para admins" ON public.regionais FOR SELECT TO authenticated USING (true);
CREATE POLICY "Super admin total" ON public.regionais FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
);

-- 2. Políticas de Acesso para Missões
CREATE POLICY "Leitura livre de missões para admins" ON public.missoes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Super admin total para missões" ON public.missoes FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
);

-- 3. Políticas de Acesso para Usuarios_admin
CREATE POLICY "Leitura de admins para todos autenticados" ON public.usuarios_admin FOR SELECT TO authenticated USING (true);
CREATE POLICY "Super admin total para usuarios_admin" ON public.usuarios_admin FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
);

-- 4. Políticas de Acesso para Usuario_missoes
CREATE POLICY "Leitura de vinculos para todos autenticados" ON public.usuario_missoes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Super admin total para usuario_missoes" ON public.usuario_missoes FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
);

-- 5. Catálogo Global
CREATE POLICY "Leitura livre de tipos" ON public.tipos_benfeitoria FOR SELECT TO authenticated USING (true);
CREATE POLICY "Edição de tipos para super_admin" ON public.tipos_benfeitoria FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
);

-- Helper genérico para verificar se o usuário autenticado é super_admin ou tem acesso à missão específica
-- Nota: RLS Políticas de Dados para Benfeitores, Benfeitorias, etc.
CREATE POLICY "Acesso por missão ou super_admin" ON public.benfeitores FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = benfeitores.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = benfeitores.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.benfeitorias FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = benfeitorias.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = benfeitorias.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.interacoes FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = interacoes.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = interacoes.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.oracoes FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = oracoes.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = oracoes.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.mensagens_padrao FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = mensagens_padrao.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = mensagens_padrao.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.membros_obra FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = membros_obra.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = membros_obra.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin aos lançamentos CB"
ON public.lancamentos_cb FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin
      WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR EXISTS (SELECT 1 FROM public.usuario_missoes um
      WHERE um.usuario_email = auth.jwt() ->> 'email'
        AND um.missao_id = lancamentos_cb.missao_id)
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin
      WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR EXISTS (SELECT 1 FROM public.usuario_missoes um
      WHERE um.usuario_email = auth.jwt() ->> 'email'
        AND um.missao_id = lancamentos_cb.missao_id)
);

CREATE POLICY "Acesso por missão ou super_admin aos comprovantes CB"
ON public.comprovantes_cb FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin
      WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR EXISTS (SELECT 1 FROM public.usuario_missoes um
      WHERE um.usuario_email = auth.jwt() ->> 'email'
        AND um.missao_id = comprovantes_cb.missao_id)
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin
      WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR EXISTS (SELECT 1 FROM public.usuario_missoes um
      WHERE um.usuario_email = auth.jwt() ->> 'email'
        AND um.missao_id = comprovantes_cb.missao_id)
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.notificacoes_pendentes FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = notificacoes_pendentes.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = notificacoes_pendentes.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.envios_mensais FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = envios_mensais.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = envios_mensais.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.campanhas_promocao FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = campanhas_promocao.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = campanhas_promocao.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.campanha_conversoes FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = campanha_conversoes.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = campanha_conversoes.missao_id
    )
);

CREATE POLICY "Acesso por missão ou super_admin" ON public.configuracoes FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = configuracoes.missao_id
    )
) WITH CHECK (
    EXISTS (SELECT 1 FROM public.usuarios_admin WHERE email = auth.jwt() ->> 'email' AND nivel_acesso = 'super_admin')
    OR
    EXISTS (
        SELECT 1 FROM public.usuario_missoes um 
        WHERE um.usuario_email = auth.jwt() ->> 'email' 
        AND um.missao_id = configuracoes.missao_id
    )
);

-- ==========================================
-- 7. SUPABASE STORAGE BUCKETS & POLICIES
-- ==========================================

INSERT INTO storage.buckets (id, name, public)
VALUES ('fotos-benfeitores', 'fotos-benfeitores', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('audios-ligacoes', 'audios-ligacoes', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'comprovantes-cb', 'comprovantes-cb', false, 10485760,
  ARRAY[
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'image/heic', 'image/heif', 'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Leitura pública de fotos" ON storage.objects;
DROP POLICY IF EXISTS "Escrita de fotos para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Deleção de fotos para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Leitura pública de áudios" ON storage.objects;
DROP POLICY IF EXISTS "Escrita de áudios para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Deleção de áudios para autenticados" ON storage.objects;

-- Políticas para fotos-benfeitores
CREATE POLICY "Leitura pública de fotos" ON storage.objects FOR SELECT TO public USING (bucket_id = 'fotos-benfeitores');
CREATE POLICY "Escrita de fotos para autenticados" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'fotos-benfeitores');
CREATE POLICY "Deleção de fotos para autenticados" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'fotos-benfeitores');

-- Políticas para audios-ligacoes
CREATE POLICY "Leitura pública de áudios" ON storage.objects FOR SELECT TO public USING (bucket_id = 'audios-ligacoes');
CREATE POLICY "Escrita de áudios para autenticados" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'audios-ligacoes');
CREATE POLICY "Deleção de áudios para autenticados" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'audios-ligacoes');

DROP POLICY IF EXISTS "Leitura de comprovantes CB para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Escrita de comprovantes CB para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Alteração de comprovantes CB para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Deleção de comprovantes CB para autenticados" ON storage.objects;
CREATE POLICY "Leitura de comprovantes CB para autenticados"
  ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'comprovantes-cb');
CREATE POLICY "Escrita de comprovantes CB para autenticados"
  ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'comprovantes-cb');
CREATE POLICY "Alteração de comprovantes CB para autenticados"
  ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'comprovantes-cb');
CREATE POLICY "Deleção de comprovantes CB para autenticados"
  ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'comprovantes-cb');
