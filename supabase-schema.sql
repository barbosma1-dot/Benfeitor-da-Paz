-- ==========================================
-- SCHEMA SQL PARA O CRM DE BENFEITORES (COMUNIDADE SHALOM)
-- ==========================================
-- Banco de dados: Supabase (Postgres)
-- RLS (Row-Level Security) habilitado em todas as tabelas
-- Policies restringindo acesso exclusivamente a usuários autenticados (admin/staff)

-- Habilitar extensão UUID se necessário
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. TIPOS DE BENFEITORIA
CREATE TABLE public.tipos_benfeitoria (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome TEXT NOT NULL UNIQUE, -- Dinheiro, Alimentos, Materiais, Serviços, Oração
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Inserir os tipos padrão recomendados
INSERT INTO public.tipos_benfeitoria (nome) VALUES 
('Dinheiro'),
('Alimentos'),
('Materiais'),
('Serviços'),
('Oração')
ON CONFLICT (nome) DO NOTHING;

-- 2. BENFEITORES
CREATE TYPE status_benfeitor AS ENUM ('ativo', 'inativo');

CREATE TABLE public.benfeitores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome TEXT NOT NULL,
    foto_url TEXT, -- Aponta para Supabase Storage bucket 'fotos-benfeitores'
    telefone TEXT,
    email TEXT,
    endereco TEXT,
    data_nascimento DATE,
    data_cadastro TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status status_benfeitor NOT NULL DEFAULT 'ativo',
    origem TEXT -- Como conheceu a comunidade ou campanha de origem
);

CREATE INDEX idx_benfeitores_status ON public.benfeitores(status);
CREATE INDEX idx_benfeitores_data_nascimento ON public.benfeitores(data_nascimento);

-- 3. BENFEITORIAS (Doações)
CREATE TABLE public.benfeitorias (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    benfeitor_id UUID NOT NULL REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    tipo_id UUID NOT NULL REFERENCES public.tipos_benfeitoria(id) ON DELETE RESTRICT,
    valor NUMERIC(12, 2) CHECK (valor >= 0), -- Nullable para doações não monetárias, ex: oração ou serviços
    descricao TEXT,
    data DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_benfeitorias_benfeitor ON public.benfeitorias(benfeitor_id);
CREATE INDEX idx_benfeitorias_data ON public.benfeitorias(data);

-- 4. INTERAÇÕES
CREATE TYPE canal_interacao AS ENUM ('ligacao', 'presencial', 'whatsapp', 'outro');

CREATE TABLE public.interacoes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    benfeitor_id UUID NOT NULL REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    data TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    canal canal_interacao NOT NULL DEFAULT 'ligacao',
    resumo TEXT NOT NULL,
    transcricao_completa TEXT,
    audio_url TEXT -- Aponta para Supabase Storage bucket 'audios-ligacoes'
);

CREATE INDEX idx_interacoes_benfeitor ON public.interacoes(benfeitor_id);
CREATE INDEX idx_interacoes_data ON public.interacoes(data);

-- 5. ORAÇÕES DO BENFEITOR
CREATE TABLE public.oracoes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    benfeitor_id UUID NOT NULL REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    conteudo TEXT NOT NULL,
    data DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_oracoes_benfeitor ON public.oracoes(benfeitor_id);

-- 6. MENSAGENS PADRÃO (Templates)
CREATE TYPE tipo_mensagem AS ENUM ('aniversario', 'oracao', 'mensal_membro');

CREATE TABLE public.mensagens_padrao (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tipo tipo_mensagem NOT NULL,
    titulo TEXT NOT NULL,
    corpo TEXT NOT NULL, -- Suporta variáveis: {{nome}}, {{data}}, {{conteudo}}
    ativo BOOLEAN NOT NULL DEFAULT true
);

-- Inserir alguns templates padrão iniciais
INSERT INTO public.mensagens_padrao (tipo, titulo, corpo, ativo) VALUES
('aniversario', 'Feliz Aniversário!', 'Olá {{nome}}! A Comunidade Shalom deseja um feliz aniversário! Rezamos hoje por suas intenções e agradecemos de coração por sua generosa benfeitoria. Que o Shalom do Pai esteja sempre em seu coração! Parabéns!', true),
('oracao', 'Mensagem de Oração', 'Querido(a) {{nome}}, hoje nossa comunidade reza especialmente por você e por suas intenções que nos enviou: "{{conteudo}}". Que Deus derrame graças abundantes em sua vida. Conte com nossa intercessão constante!', true),
('mensal_membro', 'Carta Mensal ao Membro da Obra', 'Caro(a) membro da obra, segue o conteúdo de oração e partilha deste mês de {{data}}. Rezemos juntos por nossos benfeitores nesta jornada de evangelização. Conteúdo: {{conteudo}}.', true)
ON CONFLICT DO NOTHING;

-- 7. MEMBROS DA OBRA (Sincronizados de wopsh.pages.dev)
CREATE TABLE public.membros_obra (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome TEXT NOT NULL,
    ref_externo_id TEXT UNIQUE, -- ID correspondente no banco do app wopsh
    telefone TEXT,
    email TEXT,
    data_sincronizacao TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. NOTIFICAÇÕES PENDENTES (Aniversários e Alertas)
CREATE TYPE status_notificacao AS ENUM ('pendente', 'enviada', 'ignorada');

CREATE TABLE public.notificacoes_pendentes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    benfeitor_id UUID REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    membro_id UUID REFERENCES public.membros_obra(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL, -- ex: 'aniversario', 'reengajamento'
    data_gatilho DATE NOT NULL DEFAULT CURRENT_DATE,
    status status_notificacao NOT NULL DEFAULT 'pendente',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notificacoes_status ON public.notificacoes_pendentes(status);
CREATE INDEX idx_notificacoes_data_gatilho ON public.notificacoes_pendentes(data_gatilho);

-- 9. ENVIOS MENSAIS PARA MEMBROS
CREATE TYPE status_envio AS ENUM ('enviado', 'falhou', 'pendente');

CREATE TABLE public.envios_mensais (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    membro_id UUID NOT NULL REFERENCES public.membros_obra(id) ON DELETE CASCADE,
    mensagem_id UUID NOT NULL REFERENCES public.mensagens_padrao(id) ON DELETE RESTRICT,
    data_envio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status status_envio NOT NULL DEFAULT 'enviado'
);

CREATE INDEX idx_envios_mensais_membro ON public.envios_mensais(membro_id);

-- 10. CAMPANHAS DE PROMOÇÃO
CREATE TABLE public.campanhas_promocao (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome TEXT NOT NULL,
    canal TEXT, -- ex: Rádio, Redes Sociais, Panfletagem, Evento
    data_inicio DATE,
    data_fim DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. CONVERSÕES DE CAMPANHAS
CREATE TABLE public.campanha_conversoes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campanha_id UUID NOT NULL REFERENCES public.campanhas_promocao(id) ON DELETE CASCADE,
    benfeitor_id UUID NOT NULL REFERENCES public.benfeitores(id) ON DELETE CASCADE,
    data DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE UNIQUE INDEX idx_campanha_conversoes_unique ON public.campanha_conversoes(campanha_id, benfeitor_id);

-- 12. CONFIGURAÇÕES
CREATE TABLE public.configuracoes (
    chave TEXT PRIMARY KEY,
    wopsh_api_url TEXT,
    wopsh_api_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==========================================
-- ROW LEVEL SECURITY (RLS) & POLICIES
-- ==========================================
ALTER TABLE public.tipos_benfeitoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.benfeitores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.benfeitorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oracoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mensagens_padrao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membros_obra ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes_pendentes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.envios_mensais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campanhas_promocao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campanha_conversoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Acesso completo para usuários autenticados" ON public.tipos_benfeitoria FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.benfeitores FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.benfeitorias FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.interacoes FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.oracoes FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.mensagens_padrao FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.membros_obra FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.notificacoes_pendentes FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.envios_mensais FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.campanhas_promocao FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.campanha_conversoes FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Acesso completo para usuários autenticados" ON public.configuracoes FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ==========================================
-- SUPABASE STORAGE BUCKETS & POLICIES
-- ==========================================

-- Criar buckets se não existirem
INSERT INTO storage.buckets (id, name, public)
VALUES ('fotos-benfeitores', 'fotos-benfeitores', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('audios-ligacoes', 'audios-ligacoes', true)
ON CONFLICT (id) DO NOTHING;

-- Remover políticas se já existirem para evitar conflitos de nomes
DROP POLICY IF EXISTS "Leitura pública de fotos" ON storage.objects;
DROP POLICY IF EXISTS "Escrita de fotos para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Deleção de fotos para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Leitura pública de áudios" ON storage.objects;
DROP POLICY IF EXISTS "Escrita de áudios para autenticados" ON storage.objects;
DROP POLICY IF EXISTS "Deleção de áudios para autenticados" ON storage.objects;

-- Políticas para fotos-benfeitores
CREATE POLICY "Leitura pública de fotos" 
ON storage.objects FOR SELECT 
TO public 
USING (bucket_id = 'fotos-benfeitores');

CREATE POLICY "Escrita de fotos para autenticados" 
ON storage.objects FOR INSERT 
TO authenticated 
WITH CHECK (bucket_id = 'fotos-benfeitores');

CREATE POLICY "Deleção de fotos para autenticados" 
ON storage.objects FOR DELETE 
TO authenticated 
USING (bucket_id = 'fotos-benfeitores');

-- Políticas para audios-ligacoes
CREATE POLICY "Leitura pública de áudios" 
ON storage.objects FOR SELECT 
TO public 
USING (bucket_id = 'audios-ligacoes');

CREATE POLICY "Escrita de áudios para autenticados" 
ON storage.objects FOR INSERT 
TO authenticated 
WITH CHECK (bucket_id = 'audios-ligacoes');

CREATE POLICY "Deleção de áudios para autenticados" 
ON storage.objects FOR DELETE 
TO authenticated 
USING (bucket_id = 'audios-ligacoes');
