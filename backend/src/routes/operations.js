const express = require('express');
const { z } = require('zod');
const db = require('../config/db');
const { authenticate } = require('../middlewares/auth');
const { AppError, notFound } = require('../utils/errors');
const { validate } = require('../utils/validation');
const asyncHandler = require('../middlewares/asyncHandler');

const router = express.Router();
router.use(authenticate);
const idParams = validate(z.object({ id: z.string().uuid() }), 'params');

router.post('/faturas/:id/pagar', idParams,
  validate(z.object({ conta_id: z.string().uuid().optional() })), asyncHandler(async (req, res) => {
  const result = await db.withTransaction(async (client) => {
    const invoice = await client.query(
      `SELECT f.*, c.usuario_id, c.conta_id AS conta_padrao_id
       FROM faturas f JOIN cartoes c ON c.id = f.cartao_id
       WHERE f.id = $1 AND c.usuario_id = $2 FOR UPDATE OF f`,
      [req.params.id, req.user.id]
    );
    if (!invoice.rowCount) throw notFound('Fatura não encontrada.');
    const currentInvoice = invoice.rows[0];
    if (currentInvoice.status === 'paga') return currentInvoice;
    if (!['aberta', 'fechada', 'atrasada'].includes(currentInvoice.status)) {
      throw new AppError(409, 'Fatura não pode ser paga no estado atual.', 'FINANCIAL_CONFLICT');
    }
    const accountId = req.body.conta_id || currentInvoice.conta_padrao_id;
    if (!accountId) throw new AppError(400, 'Informe a conta usada para pagar a fatura.', 'VALIDATION_ERROR');
    if (Number(currentInvoice.valor_total) <= 0) {
      throw new AppError(409, 'Fatura sem valor válido para pagamento.', 'FINANCIAL_CONFLICT');
    }
    const account = await client.query(
      'SELECT id FROM contas WHERE id = $1 AND usuario_id = $2 AND ativa = TRUE',
      [accountId, req.user.id]
    );
    if (!account.rowCount) throw new AppError(400, 'Conta não pertence ao usuário ou está inativa.', 'INVALID_REFERENCE');
    const transaction = await client.query(
      `INSERT INTO transacoes
       (usuario_id, conta_id, tipo, descricao, valor, data_transacao, data_pagamento, status, origem, observacao)
       VALUES ($1, $2, 'despesa', $3, $4, CURRENT_DATE, CURRENT_DATE, 'pago', 'pagamento_fatura', $5)
       RETURNING *`,
      [req.user.id, accountId, `Pagamento de fatura ${currentInvoice.mes_referencia}/${currentInvoice.ano_referencia}`,
        currentInvoice.valor_total, `Fatura ${currentInvoice.id}`]
    );
    const updated = await client.query(
      `UPDATE faturas SET status = 'paga', data_pagamento = CURRENT_DATE, transacao_pagamento_id = $2
       WHERE id = $1 RETURNING *`, [req.params.id, transaction.rows[0].id]
    );
    return { ...updated.rows[0], transacao_pagamento: transaction.rows[0] };
  });
  res.json({ success: true, data: result });
}));

router.get('/orcamentos/progresso', asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT * FROM vw_progresso_orcamentos WHERE usuario_id = $1
     ORDER BY percentual_utilizado DESC`, [req.user.id]
  );
  res.json({ success: true, data: result.rows });
}));

router.post('/metas/:id/adicionar-valor', idParams,
  validate(z.object({ valor: z.coerce.number().positive() })),
  asyncHandler(async (req, res) => {
    const result = await db.withTransaction(async (client) => {
      const goal = await client.query(
        'SELECT * FROM metas_financeiras WHERE id = $1 AND usuario_id = $2 FOR UPDATE',
        [req.params.id, req.user.id]
      );
      if (!goal.rowCount) throw notFound('Meta não encontrada.');
      if (goal.rows[0].status !== 'em_andamento') {
        throw new AppError(409, 'Só é possível adicionar valores a uma meta em andamento.', 'FINANCIAL_CONFLICT');
      }
      const updated = await client.query(
        `UPDATE metas_financeiras
         SET valor_atual = valor_atual + $1,
             status = CASE WHEN valor_atual + $1 >= valor_objetivo THEN 'concluida' ELSE status END
         WHERE id = $2 AND usuario_id = $3 RETURNING *`,
        [req.body.valor, req.params.id, req.user.id]
      );
      return updated.rows[0];
    });
    res.json({ success: true, data: result });
  }));

router.get('/investimentos/:id/historico', idParams, asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT h.* FROM historico_investimentos h
     JOIN investimentos i ON i.id = h.investimento_id
     WHERE i.id = $1 AND i.usuario_id = $2 ORDER BY h.data_registro DESC, h.criado_em DESC`,
    [req.params.id, req.user.id]
  );
  const exists = await db.query(
    'SELECT id FROM investimentos WHERE id = $1 AND usuario_id = $2', [req.params.id, req.user.id]
  );
  if (!exists.rowCount) throw notFound('Investimento não encontrado.');
  res.json({ success: true, data: result.rows });
}));

module.exports = router;
