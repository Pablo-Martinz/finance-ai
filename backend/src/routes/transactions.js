const express = require('express');
const { z } = require('zod');
const db = require('../config/db');
const { authenticate } = require('../middlewares/auth');
const { AppError, notFound } = require('../utils/errors');
const { validate } = require('../utils/validation');
const asyncHandler = require('../middlewares/asyncHandler');

const router = express.Router();
router.use(authenticate);
const uuid = z.string().uuid();
const bodySchema = z.object({
  conta_id: uuid,
  categoria_id: uuid.nullable().optional(),
  tipo: z.enum(['receita', 'despesa', 'transferencia']),
  descricao: z.string().min(1).max(255),
  valor: z.coerce.number().positive(),
  data_transacao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  data_vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  data_pagamento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  status: z.enum(['pago', 'pendente', 'atrasado', 'cancelado']).optional(),
  conta_destino_id: uuid.nullable().optional(),
  metodo_pagamento: z.string().max(30).nullable().optional(),
  observacao: z.string().nullable().optional(),
  recorrente: z.boolean().optional(),
  origem: z.string().max(30).optional()
});
const idParams = validate(z.object({ id: uuid }), 'params');
const idempotencyCache = new Map();
const transactionFields = [
  'conta_id', 'categoria_id', 'tipo', 'descricao', 'valor', 'data_transacao', 'data_vencimento',
  'data_pagamento', 'status', 'conta_destino_id', 'metodo_pagamento', 'observacao', 'recorrente', 'origem'
];

async function assertReferences(client, values, userId) {
  const accountIds = [values.conta_id, values.conta_destino_id].filter(Boolean);
  if (accountIds.length) {
    const result = await client.query(
      'SELECT id FROM contas WHERE usuario_id = $1 AND id = ANY($2::uuid[])', [userId, accountIds]
    );
    if (result.rowCount !== new Set(accountIds).size) {
      throw new AppError(400, 'Uma ou mais contas não pertencem ao usuário.', 'INVALID_REFERENCE');
    }
  }
  if (values.categoria_id) {
    const result = await client.query(
      'SELECT id FROM categorias WHERE id = $1 AND (usuario_id = $2 OR usuario_id IS NULL)',
      [values.categoria_id, userId]
    );
    if (!result.rowCount) throw new AppError(400, 'Categoria não pertence ao usuário.', 'INVALID_REFERENCE');
  }
  if (values.tipo === 'transferencia' && (!values.conta_destino_id || values.conta_destino_id === values.conta_id)) {
    throw new AppError(400, 'Transferência exige duas contas diferentes.', 'VALIDATION_ERROR');
  }
  if (values.tipo !== 'transferencia' && values.conta_destino_id) {
    throw new AppError(400, 'conta_destino_id só pode ser informado em transferências.', 'VALIDATION_ERROR');
  }
}

function filterQuery(query) {
  const clauses = ['usuario_id = $1'];
  const values = [query.userId];
  const filters = {
    data_inicio: ['data_transacao >=', 'date'],
    data_fim: ['data_transacao <=', 'date'],
    conta_id: ['conta_id =', 'uuid'],
    categoria_id: ['categoria_id =', 'uuid'],
    tipo: ['tipo =', 'enum'],
    status: ['status =', 'enum']
  };
  for (const [key, [operator]] of Object.entries(filters)) {
    if (query[key] !== undefined) {
      values.push(query[key]);
      clauses.push(`${operator} $${values.length}`);
    }
  }
  return { clauses, values };
}

router.get('/', asyncHandler(async (req, res) => {
  const { clauses, values } = filterQuery({ ...req.query, userId: req.user.id });
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  values.push(limit, offset);
  const result = await db.query(
    `SELECT * FROM transacoes WHERE ${clauses.join(' AND ')}
     ORDER BY data_transacao DESC, criado_em DESC LIMIT $${values.length - 1} OFFSET $${values.length}`, values
  );
  res.json({ success: true, data: result.rows, pagination: { limit, offset } });
}));

router.get('/resumo', asyncHandler(async (req, res) => {
  const { clauses, values } = filterQuery({ ...req.query, userId: req.user.id });
  const result = await db.query(
    `SELECT
       COALESCE(SUM(valor) FILTER (WHERE tipo = 'receita' AND status = 'pago'), 0) AS receitas,
       COALESCE(SUM(valor) FILTER (WHERE tipo = 'despesa' AND status = 'pago'), 0) AS despesas,
       COALESCE(SUM(CASE WHEN tipo = 'receita' THEN valor WHEN tipo = 'despesa' THEN -valor ELSE 0 END)
         FILTER (WHERE status = 'pago'), 0) AS saldo_periodo,
       COUNT(*) AS quantidade
     FROM transacoes WHERE ${clauses.join(' AND ')}`, values
  );
  res.json({ success: true, data: result.rows[0] });
}));

router.get('/historico', asyncHandler(async (req, res) => {
  const { clauses, values } = filterQuery({ ...req.query, userId: req.user.id });
  const result = await db.query(
    `SELECT date_trunc('month', data_transacao)::date AS periodo,
       COALESCE(SUM(valor) FILTER (WHERE tipo = 'receita' AND status = 'pago'), 0) AS receitas,
       COALESCE(SUM(valor) FILTER (WHERE tipo = 'despesa' AND status = 'pago'), 0) AS despesas
     FROM transacoes WHERE ${clauses.join(' AND ')}
     GROUP BY 1 ORDER BY 1`, values
  );
  res.json({ success: true, data: result.rows });
}));

router.get('/:id', idParams, asyncHandler(async (req, res) => {
  const result = await db.query('SELECT * FROM transacoes WHERE id = $1 AND usuario_id = $2',
    [req.params.id, req.user.id]);
  if (!result.rowCount) throw notFound();
  res.json({ success: true, data: result.rows[0] });
}));

router.post('/', validate(bodySchema), asyncHandler(async (req, res) => {
  const key = req.get('Idempotency-Key');
  const cacheKey = key && `${req.user.id}:${key}`;
  if (cacheKey && idempotencyCache.has(cacheKey)) {
    const previous = await idempotencyCache.get(cacheKey);
    return res.status(200).json({ success: true, data: previous, idempotentReplay: true });
  }
  await assertReferences(db, req.body, req.user.id);
  const entries = Object.entries(req.body).filter(([field]) => transactionFields.includes(field));
  const columns = ['usuario_id', ...entries.map(([field]) => field)];
  const values = [req.user.id, ...entries.map(([, value]) => value)];
  const placeholders = values.map((_, index) => `$${index + 1}`).join(', ');
  const operation = db.withTransaction((client) => client.query(
    `INSERT INTO transacoes (${columns.join(', ')}) VALUES (${placeholders}) RETURNING *`, values
  ));
  if (cacheKey) idempotencyCache.set(cacheKey, operation.then((result) => result.rows[0]));
  let result;
  try {
    result = await operation;
    if (cacheKey) idempotencyCache.set(cacheKey, result.rows[0]);
  } catch (error) {
    if (cacheKey) idempotencyCache.delete(cacheKey);
    throw error;
  }
  res.status(201).json({ success: true, data: result.rows[0] });
}));

router.put('/:id', idParams, validate(bodySchema.partial()), asyncHandler(async (req, res) => {
  if (!Object.keys(req.body).length) throw new AppError(400, 'Informe ao menos um campo.', 'VALIDATION_ERROR');
  const current = await db.query('SELECT * FROM transacoes WHERE id = $1 AND usuario_id = $2',
    [req.params.id, req.user.id]);
  if (!current.rowCount) throw notFound();
  const valuesToCheck = { ...current.rows[0], ...req.body };
  if (valuesToCheck.tipo !== 'transferencia') {
    if (req.body.conta_destino_id) {
      throw new AppError(400, 'conta_destino_id só pode ser informado em transferências.', 'VALIDATION_ERROR');
    }
    valuesToCheck.conta_destino_id = null;
  }
  await assertReferences(db, valuesToCheck, req.user.id);
  const updatedBody = { ...req.body };
  if (updatedBody.tipo && updatedBody.tipo !== 'transferencia' &&
      current.rows[0].tipo === 'transferencia' && updatedBody.conta_destino_id === undefined) {
    updatedBody.conta_destino_id = null;
  }
  const entries = Object.entries(updatedBody).filter(([field]) => transactionFields.includes(field));
  const values = [req.params.id, req.user.id, ...entries.map(([, value]) => value)];
  const updates = entries.map(([field], index) => `${field} = $${index + 3}`).join(', ');
  const result = await db.query(
    `UPDATE transacoes SET ${updates} WHERE id = $1 AND usuario_id = $2 RETURNING *`, values
  );
  if (!result.rowCount) throw notFound();
  res.json({ success: true, data: result.rows[0] });
}));

router.delete('/:id', idParams, asyncHandler(async (req, res) => {
  const result = await db.query(
    "UPDATE transacoes SET status = 'cancelado' WHERE id = $1 AND usuario_id = $2 RETURNING id, status",
    [req.params.id, req.user.id]
  );
  if (!result.rowCount) throw notFound();
  res.json({ success: true, data: result.rows[0] });
}));

module.exports = router;
