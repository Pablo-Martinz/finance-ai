
-- =====================================================
-- SISTEMA DE GESTAO FINANCEIRA COM INTELIGENCIA ARTIFICIAL
-- BANCO DE DADOS: PostgreSQL
-- =====================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =====================================================
-- 1. USUARIOS
-- =====================================================

CREATE TABLE usuarios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    senha_hash TEXT NOT NULL,
    telefone VARCHAR(20),
    foto_perfil TEXT,
    moeda VARCHAR(3) DEFAULT 'BRL',
    ativo BOOLEAN DEFAULT TRUE,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE revoked_tokens (
    token_hash CHAR(64) PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_revoked_tokens_expiry ON revoked_tokens(expires_at);

CREATE TABLE password_reset_tokens (
    token_hash CHAR(64) PRIMARY KEY,
    usuario_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_password_reset_tokens_user ON password_reset_tokens(usuario_id);
CREATE INDEX idx_password_reset_tokens_expiry ON password_reset_tokens(expires_at);

-- =====================================================
-- 2. CONTAS FINANCEIRAS
-- =====================================================

CREATE TABLE contas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    nome VARCHAR(100) NOT NULL,
    banco VARCHAR(100),
    tipo VARCHAR(30) NOT NULL CHECK (
        tipo IN ('corrente', 'poupanca', 'carteira', 'dinheiro', 'investimento')
    ),
    saldo_inicial NUMERIC(15,2) DEFAULT 0,
    cor VARCHAR(20),
    ativa BOOLEAN DEFAULT TRUE,
    criada_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 3. CATEGORIAS
-- =====================================================

CREATE TABLE categorias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID REFERENCES usuarios(id),
    nome VARCHAR(100) NOT NULL,
    tipo VARCHAR(20) NOT NULL CHECK (
        tipo IN ('receita', 'despesa')
    ),
    icone VARCHAR(50),
    cor VARCHAR(20),
    categoria_padrao BOOLEAN DEFAULT FALSE,
    criada_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 4. TRANSACOES FINANCEIRAS
-- =====================================================

CREATE TABLE transacoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    conta_id UUID NOT NULL REFERENCES contas(id),
    categoria_id UUID REFERENCES categorias(id),

    tipo VARCHAR(20) NOT NULL CHECK (
        tipo IN ('receita', 'despesa', 'transferencia')
    ),

    descricao VARCHAR(255) NOT NULL,
    valor NUMERIC(15,2) NOT NULL CHECK (valor > 0),

    data_transacao DATE NOT NULL,
    data_vencimento DATE,
    data_pagamento DATE,

    status VARCHAR(20) DEFAULT 'pago' CHECK (
        status IN ('pago', 'pendente', 'atrasado', 'cancelado')
    ),

    conta_destino_id UUID REFERENCES contas(id),
    metodo_pagamento VARCHAR(30),
    observacao TEXT,
    recorrente BOOLEAN DEFAULT FALSE,
    origem VARCHAR(30) DEFAULT 'manual',

    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CHECK (
        (tipo = 'transferencia' AND conta_destino_id IS NOT NULL
            AND conta_destino_id <> conta_id)
        OR
        (tipo <> 'transferencia' AND conta_destino_id IS NULL)
    )
);

-- =====================================================
-- 5. CARTOES DE CREDITO
-- =====================================================

CREATE TABLE cartoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    conta_id UUID REFERENCES contas(id),
    nome VARCHAR(100) NOT NULL,
    bandeira VARCHAR(30),
    ultimos_digitos VARCHAR(4),
    limite_total NUMERIC(15,2) NOT NULL DEFAULT 0,
    dia_fechamento INTEGER CHECK (dia_fechamento BETWEEN 1 AND 31),
    dia_vencimento INTEGER CHECK (dia_vencimento BETWEEN 1 AND 31),
    ativo BOOLEAN DEFAULT TRUE,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 6. FATURAS
-- =====================================================

CREATE TABLE faturas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cartao_id UUID NOT NULL REFERENCES cartoes(id),
    mes_referencia INTEGER NOT NULL CHECK (mes_referencia BETWEEN 1 AND 12),
    ano_referencia INTEGER NOT NULL,
    valor_total NUMERIC(15,2) DEFAULT 0,
    data_fechamento DATE,
    data_vencimento DATE,
    status VARCHAR(20) DEFAULT 'aberta' CHECK (
        status IN ('aberta', 'fechada', 'paga', 'atrasada')
    ),
    data_pagamento DATE,
    transacao_pagamento_id UUID UNIQUE REFERENCES transacoes(id),
    UNIQUE (cartao_id, mes_referencia, ano_referencia)
);

-- =====================================================
-- 7. PARCELAMENTOS
-- =====================================================

CREATE TABLE parcelamentos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    cartao_id UUID REFERENCES cartoes(id),
    categoria_id UUID REFERENCES categorias(id),
    descricao VARCHAR(255) NOT NULL,
    valor_total NUMERIC(15,2) NOT NULL,
    quantidade_parcelas INTEGER NOT NULL CHECK (quantidade_parcelas > 0),
    valor_parcela NUMERIC(15,2) NOT NULL,
    data_compra DATE NOT NULL,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 8. PARCELAS
-- =====================================================

CREATE TABLE parcelas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parcelamento_id UUID NOT NULL REFERENCES parcelamentos(id),
    fatura_id UUID REFERENCES faturas(id),
    transacao_id UUID REFERENCES transacoes(id),
    numero_parcela INTEGER NOT NULL,
    valor NUMERIC(15,2) NOT NULL,
    data_vencimento DATE NOT NULL,
    status VARCHAR(20) DEFAULT 'pendente' CHECK (
        status IN ('pendente', 'paga', 'atrasada')
    ),
    UNIQUE (parcelamento_id, numero_parcela)
);

-- =====================================================
-- 9. ORCAMENTOS
-- =====================================================

CREATE TABLE orcamentos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    categoria_id UUID NOT NULL REFERENCES categorias(id),
    valor_limite NUMERIC(15,2) NOT NULL CHECK (valor_limite > 0),
    mes INTEGER NOT NULL CHECK (mes BETWEEN 1 AND 12),
    ano INTEGER NOT NULL,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (usuario_id, categoria_id, mes, ano)
);

-- =====================================================
-- 10. METAS FINANCEIRAS
-- =====================================================

CREATE TABLE metas_financeiras (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    nome VARCHAR(150) NOT NULL,
    descricao TEXT,
    valor_objetivo NUMERIC(15,2) NOT NULL CHECK (valor_objetivo > 0),
    valor_atual NUMERIC(15,2) DEFAULT 0,
    data_inicio DATE NOT NULL,
    data_limite DATE,
    status VARCHAR(20) DEFAULT 'em_andamento' CHECK (
        status IN ('em_andamento', 'concluida', 'cancelada')
    ),
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 11. INVESTIMENTOS
-- =====================================================

CREATE TABLE investimentos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    conta_id UUID REFERENCES contas(id),
    nome VARCHAR(150) NOT NULL,
    tipo VARCHAR(40) NOT NULL CHECK (
        tipo IN (
            'acao', 'fii', 'renda_fixa',
            'tesouro_direto', 'criptoativo', 'fundo', 'outro'
        )
    ),
    valor_investido NUMERIC(15,2) NOT NULL,
    valor_atual NUMERIC(15,2) NOT NULL,
    quantidade NUMERIC(20,8),
    data_aplicacao DATE NOT NULL,
    ativo BOOLEAN DEFAULT TRUE,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 12. HISTORICO DE INVESTIMENTOS
-- =====================================================

CREATE TABLE historico_investimentos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    investimento_id UUID NOT NULL REFERENCES investimentos(id),
    valor_atual NUMERIC(15,2) NOT NULL,
    data_registro DATE DEFAULT CURRENT_DATE,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 13. CONFIGURACOES DA IA
-- =====================================================

CREATE TABLE configuracoes_ia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL UNIQUE REFERENCES usuarios(id),
    ia_ativa BOOLEAN DEFAULT TRUE,
    analisar_gastos BOOLEAN DEFAULT TRUE,
    gerar_previsoes BOOLEAN DEFAULT TRUE,
    enviar_recomendacoes BOOLEAN DEFAULT TRUE,
    nivel_detalhamento VARCHAR(20) DEFAULT 'completo' CHECK (
        nivel_detalhamento IN ('basico', 'completo')
    ),
    atualizado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 14. ANALISES DA IA
-- =====================================================

CREATE TABLE analises_ia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    titulo VARCHAR(200) NOT NULL,
    tipo VARCHAR(50) NOT NULL CHECK (
        tipo IN (
            'analise_gastos',
            'previsao_financeira',
            'economia',
            'comportamento',
            'alerta',
            'resumo_mensal'
        )
    ),
    resultado TEXT NOT NULL,
    dados_entrada JSONB,
    nivel_confianca NUMERIC(5,2),
    periodo_inicio DATE,
    periodo_fim DATE,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 15. RECOMENDACOES DA IA
-- =====================================================

CREATE TABLE recomendacoes_ia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    titulo VARCHAR(200) NOT NULL,
    descricao TEXT NOT NULL,
    tipo VARCHAR(50) NOT NULL CHECK (
        tipo IN (
            'economia', 'investimento',
            'reducao_gastos', 'planejamento', 'alerta'
        )
    ),
    prioridade VARCHAR(20) DEFAULT 'media' CHECK (
        prioridade IN ('baixa', 'media', 'alta')
    ),
    economia_estimada NUMERIC(15,2),
    status VARCHAR(20) DEFAULT 'pendente' CHECK (
        status IN ('pendente', 'aceita', 'recusada', 'concluida')
    ),
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 16. CONVERSAS COM A IA
-- =====================================================

CREATE TABLE conversas_ia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    titulo VARCHAR(200),
    criada_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 17. MENSAGENS DA IA
-- =====================================================

CREATE TABLE mensagens_ia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversa_id UUID NOT NULL REFERENCES conversas_ia(id) ON DELETE CASCADE,
    remetente VARCHAR(20) NOT NULL CHECK (
        remetente IN ('usuario', 'ia')
    ),
    mensagem TEXT NOT NULL,
    dados_contexto JSONB,
    criada_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 18. PREVISOES FINANCEIRAS DA IA
-- =====================================================

CREATE TABLE previsoes_ia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    periodo DATE NOT NULL,
    receita_prevista NUMERIC(15,2) DEFAULT 0,
    despesa_prevista NUMERIC(15,2) DEFAULT 0,
    saldo_previsto NUMERIC(15,2) DEFAULT 0,
    explicacao TEXT,
    dados_modelo JSONB,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 19. LOGS DA IA
-- =====================================================

CREATE TABLE logs_ia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID REFERENCES usuarios(id),
    provedor VARCHAR(50),
    modelo VARCHAR(100),
    tipo_operacao VARCHAR(80),
    tokens_entrada INTEGER DEFAULT 0,
    tokens_saida INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'sucesso',
    tempo_resposta_ms INTEGER,
    erro TEXT,
    criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 20. NOTIFICACOES
-- =====================================================

CREATE TABLE notificacoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID NOT NULL REFERENCES usuarios(id),
    titulo VARCHAR(200) NOT NULL,
    mensagem TEXT NOT NULL,
    tipo VARCHAR(30) CHECK (
        tipo IN ('info', 'sucesso', 'alerta', 'erro', 'ia')
    ),
    lida BOOLEAN DEFAULT FALSE,
    criada_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================
-- 21. FUNCAO DE ATUALIZACAO DE DATA
-- =====================================================

CREATE OR REPLACE FUNCTION atualizar_data_modificacao()
RETURNS TRIGGER AS $$
BEGIN
    NEW.atualizado_em = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- TRIGGERS

CREATE TRIGGER trigger_atualizar_usuario
BEFORE UPDATE ON usuarios
FOR EACH ROW
EXECUTE FUNCTION atualizar_data_modificacao();

CREATE TRIGGER trigger_atualizar_transacao
BEFORE UPDATE ON transacoes
FOR EACH ROW
EXECUTE FUNCTION atualizar_data_modificacao();

-- =====================================================
-- 22. INDICES
-- =====================================================

CREATE INDEX idx_transacoes_usuario ON transacoes(usuario_id);
CREATE INDEX idx_transacoes_data ON transacoes(data_transacao);
CREATE INDEX idx_transacoes_categoria ON transacoes(categoria_id);
CREATE INDEX idx_transacoes_status ON transacoes(status);
CREATE INDEX idx_transacoes_conta ON transacoes(conta_id);

CREATE INDEX idx_faturas_cartao ON faturas(cartao_id);
CREATE INDEX idx_orcamentos_usuario ON orcamentos(usuario_id);
CREATE INDEX idx_metas_usuario ON metas_financeiras(usuario_id);
CREATE INDEX idx_analises_usuario ON analises_ia(usuario_id);
CREATE INDEX idx_recomendacoes_usuario ON recomendacoes_ia(usuario_id);
CREATE INDEX idx_notificacoes_usuario ON notificacoes(usuario_id);
CREATE INDEX idx_mensagens_conversa ON mensagens_ia(conversa_id);

-- =====================================================
-- 23. VIEW - SALDO DAS CONTAS
-- =====================================================

CREATE VIEW vw_saldo_contas AS
SELECT
    c.id AS conta_id,
    c.usuario_id,
    c.nome AS conta,
    c.saldo_inicial +
    COALESCE(SUM(m.valor_movimento), 0) AS saldo_atual

FROM contas c

LEFT JOIN (
    SELECT
        conta_id,
        CASE
            WHEN tipo = 'receita' THEN valor
            WHEN tipo IN ('despesa', 'transferencia') THEN -valor
        END AS valor_movimento
    FROM transacoes
    WHERE status = 'pago'

    UNION ALL

    SELECT
        conta_destino_id AS conta_id,
        valor AS valor_movimento
    FROM transacoes
    WHERE tipo = 'transferencia'
      AND status = 'pago'
) m ON m.conta_id = c.id

GROUP BY c.id, c.usuario_id, c.nome, c.saldo_inicial;

-- =====================================================
-- 24. VIEW - RESUMO FINANCEIRO MENSAL
-- =====================================================

CREATE VIEW vw_resumo_mensal AS
SELECT
    usuario_id,
    EXTRACT(YEAR FROM data_transacao)::INTEGER AS ano,
    EXTRACT(MONTH FROM data_transacao)::INTEGER AS mes,

    SUM(
        CASE WHEN tipo = 'receita' THEN valor ELSE 0 END
    ) AS total_receitas,

    SUM(
        CASE WHEN tipo = 'despesa' THEN valor ELSE 0 END
    ) AS total_despesas,

    SUM(
        CASE
            WHEN tipo = 'receita' THEN valor
            WHEN tipo = 'despesa' THEN -valor
            ELSE 0
        END
    ) AS saldo_periodo

FROM transacoes

WHERE status = 'pago'

GROUP BY
    usuario_id,
    EXTRACT(YEAR FROM data_transacao),
    EXTRACT(MONTH FROM data_transacao);

-- =====================================================
-- 25. VIEW - GASTOS POR CATEGORIA
-- =====================================================

CREATE VIEW vw_gastos_categoria AS
SELECT
    t.usuario_id,
    c.nome AS categoria,
    SUM(t.valor) AS total_gasto,
    COUNT(t.id) AS quantidade_transacoes

FROM transacoes t

INNER JOIN categorias c
    ON c.id = t.categoria_id

WHERE t.tipo = 'despesa'
AND t.status = 'pago'

GROUP BY t.usuario_id, c.nome;

-- =====================================================
-- 26. VIEW - PROGRESSO DOS ORCAMENTOS
-- =====================================================

CREATE VIEW vw_progresso_orcamentos AS
SELECT
    o.id AS orcamento_id,
    o.usuario_id,
    c.nome AS categoria,
    o.valor_limite,

    COALESCE(SUM(t.valor), 0) AS valor_gasto,

    o.valor_limite - COALESCE(SUM(t.valor), 0)
        AS valor_disponivel,

    CASE
        WHEN o.valor_limite = 0 THEN 0
        ELSE ROUND(
            COALESCE(SUM(t.valor), 0) * 100 / o.valor_limite,
            2
        )
    END AS percentual_utilizado

FROM orcamentos o

INNER JOIN categorias c
    ON c.id = o.categoria_id

LEFT JOIN transacoes t
    ON t.categoria_id = o.categoria_id
    AND t.usuario_id = o.usuario_id
    AND t.tipo = 'despesa'
    AND t.status = 'pago'
    AND EXTRACT(MONTH FROM t.data_transacao) = o.mes
    AND EXTRACT(YEAR FROM t.data_transacao) = o.ano

GROUP BY
    o.id,
    o.usuario_id,
    c.nome,
    o.valor_limite;

-- =====================================================
-- FIM DO SCRIPT
-- SISTEMA DE GESTAO FINANCEIRA COM IA
-- =====================================================
