const db = require('../config/db');
const { notFound, AppError } = require('../utils/errors');
const { z, uuid, money, positiveMoney, date, validate } = require('../utils/validation');
const asyncHandler = require('../middlewares/asyncHandler');
const { authenticate } = require('../middlewares/auth');

const configs = {
  contas: {
    table: 'contas', fields: ['nome', 'banco', 'tipo', 'saldo_inicial', 'cor', 'ativa'],
    required: ['nome', 'tipo'], filters: ['tipo', 'ativa'], softDelete: 'ativa',
    schema: { nome: z.string().min(1).max(100), banco: z.string().max(100).nullable(),
      tipo: z.enum(['corrente', 'poupanca', 'carteira', 'dinheiro', 'investimento']),
      saldo_inicial: money, cor: z.string().max(20).nullable(), ativa: z.boolean() },
    relations: [{ field: 'usuario_id', table: 'contas' }]
  },
  categorias: {
    table: 'categorias', fields: ['nome', 'tipo', 'icone', 'cor'],
    required: ['nome', 'tipo'], filters: ['tipo'], sharedList: true,
    schema: { nome: z.string().min(1).max(100), tipo: z.enum(['receita', 'despesa']),
      icone: z.string().max(50).nullable(), cor: z.string().max(20).nullable() }
  },
  cartoes: {
    table: 'cartoes', orderBy: 'criado_em DESC', fields: ['conta_id', 'nome', 'bandeira', 'ultimos_digitos', 'limite_total',
      'dia_fechamento', 'dia_vencimento', 'ativo'],
    required: ['nome'], filters: ['ativo'], softDelete: 'ativo',
    schema: { conta_id: uuid.nullable(), nome: z.string().min(1).max(100),
      bandeira: z.string().max(30).nullable(), ultimos_digitos: z.string().regex(/^\d{4}$/).nullable(),
      limite_total: money, dia_fechamento: z.coerce.number().int().min(1).max(31).nullable(),
      dia_vencimento: z.coerce.number().int().min(1).max(31).nullable(), ativo: z.boolean() },
    relations: [{ field: 'conta_id', table: 'contas', nullable: true }]
  },
  faturas: {
    table: 'faturas', fields: ['cartao_id', 'mes_referencia', 'ano_referencia', 'valor_total',
      'data_fechamento', 'data_vencimento', 'status', 'data_pagamento'],
    updateRestricted: ['valor_total', 'status', 'data_pagamento'],
    required: ['cartao_id', 'mes_referencia', 'ano_referencia'],
    filters: ['cartao_id', 'mes_referencia', 'ano_referencia', 'status'],
    scope: (userId, index) => [`cartao_id IN (SELECT id FROM cartoes WHERE usuario_id = $${index})`, [userId]],
    schema: { cartao_id: uuid, mes_referencia: z.coerce.number().int().min(1).max(12),
      ano_referencia: z.coerce.number().int().min(2000).max(2200), valor_total: money,
      data_fechamento: date.nullable(), data_vencimento: date.nullable(),
      status: z.enum(['aberta', 'fechada', 'paga', 'atrasada']), data_pagamento: date.nullable() },
    relations: [{ field: 'cartao_id', table: 'cartoes' }]
  },
  parcelamentos: {
    table: 'parcelamentos', orderBy: 'criado_em DESC', fields: ['cartao_id', 'categoria_id', 'descricao', 'valor_total',
      'quantidade_parcelas', 'valor_parcela', 'data_compra'],
    required: ['descricao', 'valor_total', 'quantidade_parcelas', 'valor_parcela', 'data_compra'],
    filters: ['cartao_id', 'categoria_id'],
    schema: { cartao_id: uuid.nullable(), categoria_id: uuid.nullable(),
      descricao: z.string().min(1).max(255), valor_total: positiveMoney,
      quantidade_parcelas: z.coerce.number().int().positive().max(600),
      valor_parcela: positiveMoney, data_compra: date },
    relations: [{ field: 'cartao_id', table: 'cartoes', nullable: true },
      { field: 'categoria_id', table: 'categorias', nullable: true, shared: true }]
  },
  orcamentos: {
    table: 'orcamentos', orderBy: 'criado_em DESC', fields: ['categoria_id', 'valor_limite', 'mes', 'ano'],
    required: ['categoria_id', 'valor_limite', 'mes', 'ano'],
    filters: ['categoria_id', 'mes', 'ano'],
    schema: { categoria_id: uuid, valor_limite: positiveMoney,
      mes: z.coerce.number().int().min(1).max(12), ano: z.coerce.number().int().min(2000).max(2200) },
    relations: [{ field: 'categoria_id', table: 'categorias', shared: true }]
  },
  metas: {
    table: 'metas_financeiras', orderBy: 'criado_em DESC', fields: ['nome', 'descricao', 'valor_objetivo', 'valor_atual',
      'data_inicio', 'data_limite', 'status'],
    updateRestricted: ['valor_atual', 'status'],
    required: ['nome', 'valor_objetivo', 'data_inicio'], filters: ['status'],
    schema: { nome: z.string().min(1).max(150), descricao: z.string().nullable(),
      valor_objetivo: positiveMoney, valor_atual: money, data_inicio: date, data_limite: date.nullable(),
      status: z.enum(['em_andamento', 'concluida', 'cancelada']) }
  },
  investimentos: {
    table: 'investimentos', orderBy: 'criado_em DESC', fields: ['conta_id', 'nome', 'tipo', 'valor_investido', 'valor_atual',
      'quantidade', 'data_aplicacao', 'ativo'],
    required: ['nome', 'tipo', 'valor_investido', 'valor_atual', 'data_aplicacao'],
    filters: ['tipo', 'ativo'], softDelete: 'ativo',
    schema: { conta_id: uuid.nullable(), nome: z.string().min(1).max(150),
      tipo: z.enum(['acao', 'fii', 'renda_fixa', 'tesouro_direto', 'criptoativo', 'fundo', 'outro']),
      valor_investido: money, valor_atual: money, quantidade: z.coerce.number().nullable(),
      data_aplicacao: date, ativo: z.boolean() },
    relations: [{ field: 'conta_id', table: 'contas', nullable: true }]
  },
  'recomendacoes-ia': {
    table: 'recomendacoes_ia', orderBy: 'criado_em DESC', fields: ['titulo', 'descricao', 'tipo', 'prioridade',
      'economia_estimada', 'status'],
    required: ['titulo', 'descricao', 'tipo'], filters: ['tipo', 'prioridade', 'status'],
    schema: { titulo: z.string().min(1).max(200), descricao: z.string().min(1),
      tipo: z.enum(['economia', 'investimento', 'reducao_gastos', 'planejamento', 'alerta']),
      prioridade: z.enum(['baixa', 'media', 'alta']), economia_estimada: money.nullable(),
      status: z.enum(['pendente', 'aceita', 'recusada', 'concluida']) }
  },
  notificacoes: {
    table: 'notificacoes', fields: ['titulo', 'mensagem', 'tipo', 'lida'],
    required: ['titulo', 'mensagem'], filters: ['tipo', 'lida'],
    schema: { titulo: z.string().min(1).max(200), mensagem: z.string().min(1),
      tipo: z.enum(['info', 'sucesso', 'alerta', 'erro', 'ia']).nullable(), lida: z.boolean() }
  },
  'configuracoes-ia': {
    table: 'configuracoes_ia', fields: ['ia_ativa', 'analisar_gastos', 'gerar_previsoes',
      'enviar_recomendacoes', 'nivel_detalhamento'],
    required: [], singleton: true, filters: [],
    schema: { ia_ativa: z.boolean(), analisar_gastos: z.boolean(), gerar_previsoes: z.boolean(),
      enviar_recomendacoes: z.boolean(), nivel_detalhamento: z.enum(['basico', 'completo']) }
  }
};

function scopeFor(config, userId, editable = false, startIndex = 1) {
  if (config.scope) return config.scope(userId, startIndex);
  if (config.sharedList && !editable) {
    return [`(usuario_id = $${startIndex} OR usuario_id IS NULL)`, [userId]];
  }
  return [`usuario_id = $${startIndex}`, [userId]];
}

async function assertRelations(client, config, body, userId) {
  for (const relation of config.relations || []) {
    if (!Object.prototype.hasOwnProperty.call(body, relation.field)) continue;
    const id = body[relation.field];
    if (id === null || id === undefined) {
      if (relation.nullable) continue;
      throw new AppError(400, `${relation.field} é obrigatório.`, 'VALIDATION_ERROR');
    }
    const result = await client.query(
      relation.shared && relation.table === 'categorias'
        ? `SELECT id FROM categorias WHERE id = $1 AND (usuario_id = $2 OR usuario_id IS NULL)`
        : `SELECT id FROM ${relation.table} WHERE id = $1 AND usuario_id = $2`,
      relation.shared && relation.table === 'categorias' ? [id, userId] : [id, userId]
    );
    if (!result.rowCount) throw new AppError(400, `${relation.field} não pertence ao usuário.`, 'INVALID_REFERENCE');
  }
}

async function generateInstallments(client, installment) {
  const firstDate = new Date(`${installment.data_compra}T00:00:00Z`);
  const baseDay = firstDate.getUTCDate();
  for (let number = 1; number <= installment.quantidade_parcelas; number += 1) {
    const due = new Date(Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() + number, 1));
    const lastDay = new Date(Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, 0)).getUTCDate();
    due.setUTCDate(Math.min(baseDay, lastDay));
    const dueDate = due.toISOString().slice(0, 10);
    const amount = number === installment.quantidade_parcelas
      ? (Number(installment.valor_total) - Number(installment.valor_parcela) * (number - 1)).toFixed(2)
      : installment.valor_parcela;
    await client.query(
      `INSERT INTO parcelas (parcelamento_id, numero_parcela, valor, data_vencimento)
       VALUES ($1, $2, $3, $4)`,
      [installment.id, number, amount, dueDate]
    );
  }
}

function createResourceRouter() {
  const express = require('express');
  const router = express.Router();
  router.use(authenticate);

  Object.entries(configs).forEach(([path, config]) => {
    const route = `/${path}`;
    const createSchema = z.object(Object.fromEntries(
      Object.entries(config.schema).map(([field, fieldSchema]) => [
        field, config.required.includes(field) ? fieldSchema : fieldSchema.optional()
      ])
    ));
    const patchSchema = z.object(Object.fromEntries(
      Object.entries(config.schema).map(([field, fieldSchema]) => [field, fieldSchema.optional()])
    ));

    router.get(route, asyncHandler(async (req, res) => {
      const [scope, params] = scopeFor(config, req.user.id);
      const clauses = [scope];
      const values = [...params];
      config.filters.forEach((filter) => {
        if (req.query[filter] !== undefined) {
          values.push(req.query[filter]);
          clauses.push(`${filter} = $${values.length}`);
        }
      });
      const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
      const offset = Math.max(Number(req.query.offset) || 0, 0);
      values.push(limit, offset);
      const orderField = config.table === 'faturas' ? 'ano_referencia DESC, mes_referencia DESC'
        : config.table === 'categorias' ? 'nome ASC'
          : config.table === 'configuracoes_ia' ? 'atualizado_em DESC' : config.orderBy || 'criada_em DESC';
      const result = await db.query(
        `SELECT * FROM ${config.table} WHERE ${clauses.join(' AND ')} ORDER BY ${orderField} LIMIT $${values.length - 1} OFFSET $${values.length}`,
        values
      );
      res.json({ success: true, data: result.rows, pagination: { limit, offset } });
    }));

    router.get(`${route}/:id`, validate(z.object({ id: uuid }), 'params'),
      asyncHandler(async (req, res) => {
        const [scope, values] = scopeFor(config, req.user.id, true, 2);
        const result = await db.query(
          `SELECT * FROM ${config.table} WHERE id = $1 AND ${scope}`, [req.params.id, ...values]
        );
        if (!result.rowCount) throw notFound();
        res.json({ success: true, data: result.rows[0] });
      }));

    router.post(route, validate(createSchema), asyncHandler(async (req, res) => {
      await assertRelations(db, config, req.body, req.user.id);
      if (config.table === 'parcelamentos' &&
          Number(req.body.valor_parcela) * (Number(req.body.quantidade_parcelas) - 1) >= Number(req.body.valor_total)) {
        throw new AppError(400, 'O valor da última parcela deve ser maior que zero.', 'VALIDATION_ERROR');
      }
      const entries = Object.entries(req.body).filter(([key]) => config.fields.includes(key));
      const columns = ['usuario_id', ...entries.map(([key]) => key)];
      const values = [req.user.id, ...entries.map(([, value]) => value)];
      if (config.singleton) {
        const existing = await db.query('SELECT * FROM configuracoes_ia WHERE usuario_id = $1', [req.user.id]);
        if (existing.rowCount) {
          const keys = entries.map(([key]) => key);
          if (!keys.length) return res.status(200).json({ success: true, data: existing.rows[0] });
          const updates = keys.map((key, index) => `${key} = $${index + 2}`).join(', ');
          const updated = await db.query(
            `UPDATE configuracoes_ia SET ${updates}, atualizado_em = CURRENT_TIMESTAMP WHERE usuario_id = $1 RETURNING *`,
            [req.user.id, ...entries.map(([, value]) => value)]
          );
          return res.json({ success: true, data: updated.rows[0] });
        }
      }
      const placeholders = values.map((_, index) => `$${index + 1}`).join(', ');
      let result;
      if (config.table === 'parcelamentos') {
        result = await db.withTransaction(async (client) => {
          const inserted = await client.query(
            `INSERT INTO ${config.table} (${columns.join(', ')}) VALUES (${placeholders}) RETURNING *`, values
          );
          const installment = inserted.rows[0];
          await generateInstallments(client, installment);
          const parcelas = await client.query(
            'SELECT * FROM parcelas WHERE parcelamento_id = $1 ORDER BY numero_parcela', [installment.id]
          );
          return { rows: [{ ...installment, parcelas: parcelas.rows }] };
        });
      } else if (config.table === 'investimentos') {
        const hasOwnerColumn = config.table !== 'faturas';
        const insertColumns = hasOwnerColumn ? columns : columns.slice(1);
        const insertValues = hasOwnerColumn ? values : values.slice(1);
        const insertPlaceholders = insertValues.map((_, index) => `$${index + 1}`).join(', ');
        result = await db.withTransaction(async (client) => {
          const inserted = await client.query(
            `INSERT INTO ${config.table} (${insertColumns.join(', ')}) VALUES (${insertPlaceholders}) RETURNING *`,
            insertValues
          );
          await client.query(
            'INSERT INTO historico_investimentos (investimento_id, valor_atual) VALUES ($1, $2)',
            [inserted.rows[0].id, inserted.rows[0].valor_atual]
          );
          return inserted;
        });
      } else {
        const hasOwnerColumn = config.table !== 'faturas';
        const insertColumns = hasOwnerColumn ? columns : columns.slice(1);
        const insertValues = hasOwnerColumn ? values : values.slice(1);
        const insertPlaceholders = insertValues.map((_, index) => `$${index + 1}`).join(', ');
        result = await db.query(
          `INSERT INTO ${config.table} (${insertColumns.join(', ')}) VALUES (${insertPlaceholders}) RETURNING *`,
          insertValues
        );
      }
      res.status(201).json({ success: true, data: result.rows[0] });
    }));

    router.put(`${route}/:id`, validate(z.object({ id: uuid }), 'params'),
      validate(patchSchema), asyncHandler(async (req, res) => {
        const entries = Object.entries(req.body).filter(([key]) => config.fields.includes(key));
        const restrictedFields = entries.filter(([key]) => config.updateRestricted?.includes(key));
        if (restrictedFields.length) {
          throw new AppError(400, 'Use a operação financeira específica para alterar esses campos.', 'FINANCIAL_OPERATION_REQUIRED');
        }
        if (!entries.length) throw new AppError(400, 'Informe ao menos um campo válido.', 'VALIDATION_ERROR');
        if (config.table === 'parcelamentos') {
          const updated = await db.withTransaction(async (client) => {
            const existing = await client.query(
              'SELECT * FROM parcelamentos WHERE id = $1 AND usuario_id = $2 FOR UPDATE',
              [req.params.id, req.user.id]
            );
            if (!existing.rowCount) throw notFound();
            const merged = { ...existing.rows[0], ...req.body };
            const paid = await client.query(
              "SELECT id FROM parcelas WHERE parcelamento_id = $1 AND status = 'paga' LIMIT 1",
              [req.params.id]
            );
            const financialFields = ['cartao_id', 'categoria_id', 'valor_total', 'quantidade_parcelas',
              'valor_parcela', 'data_compra'];
            if (paid.rowCount && entries.some(([key]) => financialFields.includes(key))) {
              throw new AppError(409, 'Não é possível alterar os valores de um parcelamento com parcelas pagas.', 'FINANCIAL_CONFLICT');
            }
            if (Number(merged.valor_parcela) * (Number(merged.quantidade_parcelas) - 1) >= Number(merged.valor_total)) {
              throw new AppError(400, 'O valor da última parcela deve ser maior que zero.', 'VALIDATION_ERROR');
            }
            await assertRelations(client, config, merged, req.user.id);
            const values = [req.params.id, req.user.id, ...entries.map(([, value]) => value)];
            const updates = entries.map(([key], index) => `${key} = $${index + 3}`).join(', ');
            const result = await client.query(
              `UPDATE parcelamentos SET ${updates} WHERE id = $1 AND usuario_id = $2 RETURNING *`, values
            );
            if (!paid.rowCount) {
              await client.query('DELETE FROM parcelas WHERE parcelamento_id = $1', [req.params.id]);
              await generateInstallments(client, result.rows[0]);
            }
            const parcels = await client.query(
              'SELECT * FROM parcelas WHERE parcelamento_id = $1 ORDER BY numero_parcela', [req.params.id]
            );
            return { ...result.rows[0], parcelas: parcels.rows };
          });
          return res.json({ success: true, data: updated });
        }
        await assertRelations(db, config, req.body, req.user.id);
        const [scope, scopeValues] = scopeFor(config, req.user.id, true, 2);
        const values = [req.params.id, ...scopeValues, ...entries.map(([, value]) => value)];
        const updates = entries.map(([key], index) => `${key} = $${index + 2 + scopeValues.length}`).join(', ');
        const performUpdate = async (client) => client.query(
          `UPDATE ${config.table} SET ${updates} WHERE id = $1 AND ${scope} RETURNING *`, values
        );
        let result;
        if (config.table === 'investimentos') {
          result = await db.withTransaction(async (client) => {
            const changed = await performUpdate(client);
            if (changed.rowCount && entries.some(([key]) => key === 'valor_atual')) {
              await client.query(
                'INSERT INTO historico_investimentos (investimento_id, valor_atual) VALUES ($1, $2)',
                [changed.rows[0].id, changed.rows[0].valor_atual]
              );
            }
            return changed;
          });
        } else {
          result = await db.query(
            `UPDATE ${config.table} SET ${updates} WHERE id = $1 AND ${scope} RETURNING *`, values
          );
        }
        if (!result.rowCount) throw notFound();
        res.json({ success: true, data: result.rows[0] });
      }));

    router.delete(`${route}/:id`, validate(z.object({ id: uuid }), 'params'),
      asyncHandler(async (req, res) => {
        if (config.table === 'parcelamentos') {
          const result = await db.withTransaction(async (client) => {
            const existing = await client.query(
              'SELECT id FROM parcelamentos WHERE id = $1 AND usuario_id = $2 FOR UPDATE',
              [req.params.id, req.user.id]
            );
            if (!existing.rowCount) throw notFound();
            const paid = await client.query(
              "SELECT id FROM parcelas WHERE parcelamento_id = $1 AND status = 'paga' LIMIT 1",
              [req.params.id]
            );
            if (paid.rowCount) throw new AppError(409, 'Parcelamento possui parcelas pagas e não pode ser removido.', 'FINANCIAL_CONFLICT');
            await client.query('DELETE FROM parcelas WHERE parcelamento_id = $1', [req.params.id]);
            return client.query('DELETE FROM parcelamentos WHERE id = $1 RETURNING id', [req.params.id]);
          });
          return res.json({ success: true, data: { id: result.rows[0].id, deleted: true } });
        }
        const [scope, params] = scopeFor(config, req.user.id, true, 2);
        const values = [req.params.id, ...params];
        const result = config.softDelete
          ? await db.query(`UPDATE ${config.table} SET ${config.softDelete} = FALSE WHERE id = $1 AND ${scope} RETURNING id`, values)
          : await db.query(`DELETE FROM ${config.table} WHERE id = $1 AND ${scope} RETURNING id`, values);
        if (!result.rowCount) throw notFound();
        res.json({ success: true, data: { id: result.rows[0].id, deleted: true } });
      }));
  });
  return router;
}

module.exports = { createResourceRouter, configs, assertRelations };
