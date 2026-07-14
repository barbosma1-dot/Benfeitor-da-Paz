import React, { useState } from 'react';
import { Database, Clipboard, Check, HelpCircle, Shield, KeyRound, Server } from 'lucide-react';

export default function SchemaView() {
  const [copied, setCopied] = useState(false);

  const sqlSchema = `-- ==========================================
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
CREATE POLICY "Acesso completo para usuários autenticados" ON public.campanha_conversoes FOR ALL TO authenticated USING (true) WITH CHECK (true);`;

  const handleCopy = () => {
    navigator.clipboard.writeText(sqlSchema);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 animate-fade-in text-left max-w-4xl mx-auto pb-10 font-sans">
      
      {/* Cabeçalho */}
      <div className="border-b border-gray-100 pb-5">
        <h1 className="text-2xl font-semibold text-gray-900 tracking-tight flex items-center gap-2">
          <Database className="w-6 h-6 text-yellow-500" /> Esquema SQL do Supabase
        </h1>
        <p className="text-sm text-gray-500 mt-1">Criação das tabelas relacionais com Row-Level Security (RLS) habilitado para equipe interna.</p>
      </div>

      {/* Cartões de Orientações */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-xl space-y-1.5">
          <h3 className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
            <Shield className="w-4 h-4" /> Segurança RLS Ativa
          </h3>
          <p className="text-[11px] text-emerald-700 leading-relaxed">
            Todas as tabelas possuem Row-Level Security (RLS) ativado. Apenas usuários autenticados via Supabase Auth (admin/staff) possuem direitos de CRUD.
          </p>
        </div>
        <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl space-y-1.5">
          <h3 className="text-xs font-bold text-blue-800 uppercase tracking-wider flex items-center gap-1.5">
            <KeyRound className="w-4 h-4" /> Supabase Auth
          </h3>
          <p className="text-[11px] text-blue-700 leading-relaxed">
            A autenticação está vinculada ao fluxo do Supabase Auth. Usuários não autorizados são bloqueados no nível de queries do Postgres pelo gateway.
          </p>
        </div>
        <div className="bg-yellow-50 border border-yellow-100 p-4 rounded-xl space-y-1.5">
          <h3 className="text-xs font-bold text-yellow-800 uppercase tracking-wider flex items-center gap-1.5">
            <Server className="w-4 h-4" /> Storage Buckets
          </h3>
          <p className="text-[11px] text-yellow-700 leading-relaxed">
            Recomenda-se criar os buckets <code>fotos-benfeitores</code> (leitura pública) e <code>audios-ligacoes</code> (acesso restrito) no Supabase Storage.
          </p>
        </div>
      </div>

      {/* Painel do Código */}
      <div className="bg-gray-900 rounded-2xl overflow-hidden border border-gray-800 shadow-lg space-y-4">
        
        {/* Barra de Ações do Código */}
        <div className="bg-gray-800/80 px-4 py-2.5 flex items-center justify-between border-b border-gray-700/50">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-rose-500"></div>
            <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
            <div className="w-3 h-3 rounded-full bg-emerald-500"></div>
            <span className="text-[10px] text-gray-400 font-mono font-bold pl-2">supabase_schema.sql</span>
          </div>
          
          <button
            onClick={handleCopy}
            className="bg-gray-700 hover:bg-gray-600 text-white font-bold text-xs py-1.5 px-3 rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Copiado!
              </>
            ) : (
              <>
                <Clipboard className="w-3.5 h-3.5" /> Copiar SQL
              </>
            )}
          </button>
        </div>

        {/* Text Area ou Div pré-formatado */}
        <div className="p-5 overflow-x-auto max-h-[480px]">
          <pre className="text-xs text-gray-300 font-mono leading-relaxed whitespace-pre font-medium selection:bg-yellow-500 selection:text-black">
            {sqlSchema}
          </pre>
        </div>

      </div>

      {/* Como Executar */}
      <div className="bg-gray-50 border border-gray-100 p-4 rounded-xl space-y-2">
        <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1">
          <HelpCircle className="w-4 h-4 text-gray-400" /> Como implantar no seu Supabase?
        </h4>
        <ol className="list-decimal list-inside text-xs text-gray-600 space-y-1 pl-1 leading-relaxed">
          <li>Crie ou acesse seu projeto na dashboard do <a href="https://supabase.com" target="_blank" rel="noreferrer" className="text-yellow-600 hover:underline font-bold">Supabase</a>.</li>
          <li>Acesse a seção de <strong>SQL Editor</strong> no menu lateral esquerdo.</li>
          <li>Clique em <strong>New Query</strong>, cole o script copiado acima e clique em <strong>Run</strong>.</li>
          <li>Pronto! Todas as tabelas, índices, inserções iniciais e políticas de segurança estarão criados.</li>
        </ol>
      </div>

    </div>
  );
}
