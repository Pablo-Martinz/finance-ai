const express = require('express');
const { z } = require('zod');
const db = require('../config/db');
const { authenticate } = require('../middlewares/auth');
const asyncHandler = require('../middlewares/asyncHandler');

const router = express.Router();
router.use(authenticate);
const periodSchema = z.object({
  ano: z.coerce.number().int().min(2000).max(2200).optional(),
  mes: z.coerce.number().int().min(1).max(12).optional()
});

router.get('/resumo', asyncHandler(async (req, res) => {
  const { ano, mes } = periodSchema.parse(req.query);
  const now = new Date();
  const year = ano || now.getFullYear();
  const month = mes || now.getMonth() + 1;
  const [accounts, summary] = await Promise.all([
    db.query('SELECT COALESCE(SUM(saldo_atual), 0) AS saldo_total FROM vw_saldo_contas WHERE usuario_id = $1',
      [req.user.id]),
    db.query(
      `SELECT COALESCE(SUM(valor) FILTER (WHERE tipo = 'receita'), 0) AS receitas,
         COALESCE(SUM(valor) FILTER (WHERE tipo = 'despesa'), 0) AS despesas
       FROM transacoes
       WHERE usuario_id = $1 AND status = 'pago'
         AND EXTRACT(YEAR FROM data_transacao) = $2 AND EXTRACT(MONTH FROM data_transacao) = $3`,
      [req.user.id, year, month]
    )
  ]);
  const income = Number(summary.rows[0].receitas);
  const expense = Number(summary.rows[0].despesas);
  res.json({ success: true, data: {
    ano: year, mes: month, saldo_total: accounts.rows[0].saldo_total,
    receitas: summary.rows[0].receitas, despesas: summary.rows[0].despesas,
    economia: (income - expense).toFixed(2)
  } });
}));

router.get('/evolucao', asyncHandler(async (req, res) => {
  const months = Math.min(Math.max(Number(req.query.meses) || 12, 1), 60);
  const result = await db.query(
    `SELECT ano, mes, total_receitas AS receitas, total_despesas AS despesas, saldo_periodo AS saldo
     FROM vw_resumo_mensal
     WHERE usuario_id = $1
       AND (ano, mes) >= (EXTRACT(YEAR FROM CURRENT_DATE - ($2::text || ' months')::interval)::int,
                          EXTRACT(MONTH FROM CURRENT_DATE - ($2::text || ' months')::interval)::int)
     ORDER BY ano, mes`, [req.user.id, months]
  );
  res.json({ success: true, data: result.rows });
}));

router.get('/categorias', asyncHandler(async (req, res) => {
  const year = Number(req.query.ano) || new Date().getFullYear();
  const month = Number(req.query.mes) || new Date().getMonth() + 1;
  const result = await db.query(
    `SELECT c.id AS categoria_id, c.nome AS categoria, COALESCE(SUM(t.valor), 0) AS total_gasto,
       COUNT(t.id)::int AS quantidade_transacoes
     FROM categorias c
     LEFT JOIN transacoes t ON t.categoria_id = c.id AND t.usuario_id = $1
       AND t.tipo = 'despesa' AND t.status = 'pago'
       AND EXTRACT(YEAR FROM t.data_transacao) = $2 AND EXTRACT(MONTH FROM t.data_transacao) = $3
     WHERE (c.usuario_id = $1 OR c.usuario_id IS NULL) AND c.tipo = 'despesa'
     GROUP BY c.id, c.nome ORDER BY total_gasto DESC`,
    [req.user.id, year, month]
  );
  res.json({ success: true, data: result.rows });
}));

router.get('/ultimas-transacoes', asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
  const result = await db.query(
    `SELECT t.*, c.nome AS conta, cat.nome AS categoria
     FROM transacoes t JOIN contas c ON c.id = t.conta_id
     LEFT JOIN categorias cat ON cat.id = t.categoria_id
     WHERE t.usuario_id = $1 ORDER BY t.data_transacao DESC, t.criado_em DESC LIMIT $2`,
    [req.user.id, limit]
  );
  res.json({ success: true, data: result.rows });
}));

router.get('/comparativo', asyncHandler(async (req, res) => {
  const result = await db.query(
    `WITH periodos AS (
       SELECT date_trunc('month', CURRENT_DATE)::date AS atual,
              (date_trunc('month', CURRENT_DATE) - interval '1 month')::date AS anterior
     ), dados AS (
       SELECT CASE WHEN t.data_transacao >= p.atual THEN 'atual' ELSE 'anterior' END AS periodo,
         COALESCE(SUM(t.valor) FILTER (WHERE t.tipo = 'receita' AND t.status = 'pago'), 0) AS receitas,
         COALESCE(SUM(t.valor) FILTER (WHERE t.tipo = 'despesa' AND t.status = 'pago'), 0) AS despesas
       FROM transacoes t CROSS JOIN periodos p
       WHERE t.usuario_id = $1 AND t.data_transacao >= p.anterior AND t.data_transacao < p.atual + interval '1 month'
       GROUP BY 1
     )
     SELECT * FROM dados ORDER BY periodo`, [req.user.id]
  );
  res.json({ success: true, data: result.rows });
}));

module.exports = router;
