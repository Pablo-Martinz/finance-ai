const express = require('express');
const { z } = require('zod');
const db = require('../config/db');
const { authenticate } = require('../middlewares/auth');
const { AppError } = require('../utils/errors');
const { validate } = require('../utils/validation');
const asyncHandler = require('../middlewares/asyncHandler');

const router = express.Router();
router.use(authenticate);
const aiInput = z.object({
  pergunta: z.string().max(2000).optional(),
  periodo_inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  periodo_fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  objetivo: z.string().max(500).optional(),
  parametros: z.record(z.string(), z.unknown()).optional()
});

async function financialContext(userId, input) {
  const start = input.periodo_inicio || new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const end = input.periodo_fim || new Date().toISOString().slice(0, 10);
  const transactions = await db.query(
    `SELECT t.tipo, t.descricao, t.valor, t.data_transacao, t.status, c.nome AS categoria
     FROM transacoes t LEFT JOIN categorias c ON c.id = t.categoria_id
     WHERE t.usuario_id = $1 AND t.data_transacao BETWEEN $2 AND $3
     ORDER BY t.data_transacao DESC LIMIT 2000`, [userId, start, end]
  );
  return {
    periodo: { inicio: start, fim: end },
    transacoes: transactions.rows
  };
}

async function requestAi(path, payload) {
  const baseUrl = process.env.AI_SERVICE_URL;
  if (!baseUrl) throw new AppError(503, 'Serviço de IA não configurado.', 'AI_SERVICE_UNAVAILABLE');
  const url = `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  const serviceToken = process.env.INTERNAL_SERVICE_TOKEN || process.env.AI_SERVICE_TOKEN;
  if (!serviceToken) {
    throw new AppError(503, 'Token interno do serviço de IA não configurado.', 'AI_SERVICE_UNAVAILABLE');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.AI_SERVICE_TIMEOUT_MS || 15000));
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  headers['X-Internal-Service-Token'] = serviceToken;
  try {
    const response = await fetch(url, {
      method: 'POST', headers, body: JSON.stringify(payload), signal: controller.signal
    });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = { message: raw.slice(0, 2000) }; }
    if (!response.ok) {
      throw new AppError(response.status >= 500 ? 502 : 400,
        data && data.detail ? String(data.detail) : 'Serviço de IA recusou a solicitação.',
        'AI_SERVICE_ERROR');
    }
    return data;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error.name === 'AbortError') {
      throw new AppError(504, 'Tempo limite excedido ao consultar o serviço de IA.', 'AI_SERVICE_TIMEOUT');
    }
    throw new AppError(502, 'Não foi possível comunicar com o serviço de IA.', 'AI_SERVICE_UNAVAILABLE');
  } finally {
    clearTimeout(timeout);
  }
}

const endpoints = {
  '/analisar-gastos': 'ai/analisar-gastos',
  '/prever-financas': 'ai/prever-financas',
  '/recomendar-economia': 'ai/recomendar-economia',
  '/detectar-anomalias': 'ai/detectar-anomalias',
  '/resumo-mensal': 'ai/resumo-mensal',
  '/chat': 'ai/chat'
};

Object.entries(endpoints).forEach(([path, upstream]) => {
  router.post(path, validate(aiInput), asyncHandler(async (req, res) => {
    const context = await financialContext(req.user.id, req.body);
    const result = await requestAi(upstream, {
      pergunta: req.body.pergunta,
      question: req.body.pergunta,
      objetivo: req.body.objetivo,
      parametros: req.body.parametros,
      transactions: context.transacoes.map((transaction) => ({
        amount: transaction.valor,
        type: transaction.tipo,
        category: transaction.categoria,
        description: transaction.descricao,
        transaction_date: transaction.data_transacao,
        status: transaction.status
      })),
      month: Number(context.periodo.fim.slice(5, 7)),
      year: Number(context.periodo.fim.slice(0, 4))
    });
    res.json({ success: true, data: result });
  }));
});

router.get('/health', asyncHandler(async (req, res) => {
  const baseUrl = process.env.AI_SERVICE_URL;
  if (!baseUrl) throw new AppError(503, 'Serviço de IA não configurado.', 'AI_SERVICE_UNAVAILABLE');
  const serviceToken = process.env.INTERNAL_SERVICE_TOKEN || process.env.AI_SERVICE_TOKEN;
  if (!serviceToken) throw new AppError(503, 'Token interno do serviço de IA não configurado.', 'AI_SERVICE_UNAVAILABLE');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.AI_SERVICE_TIMEOUT_MS || 15000));
  const headers = { 'X-Internal-Service-Token': serviceToken };
  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/health`, { headers, signal: controller.signal });
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : null; } catch { data = { message: text.slice(0, 2000) }; }
    if (!response.ok) throw new AppError(502, 'Serviço de IA indisponível.', 'AI_SERVICE_ERROR');
    res.json({ success: true, data });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(error.name === 'AbortError' ? 504 : 502,
      error.name === 'AbortError' ? 'Tempo limite excedido ao verificar serviço de IA.' : 'Não foi possível verificar serviço de IA.',
      error.name === 'AbortError' ? 'AI_SERVICE_TIMEOUT' : 'AI_SERVICE_UNAVAILABLE');
  } finally {
    clearTimeout(timeout);
  }
}));

module.exports = router;
