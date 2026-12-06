const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const nodemailer = require('nodemailer');
const app = require('../src/app');
const { signToken } = require('../src/middlewares/auth');
const db = require('../src/config/db');

test('health endpoint returns a standard success response', async () => {
  const response = await request(app).get('/health');
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { success: true, data: { status: 'ok' } });
});

test('invalid request bodies return a structured validation error', async () => {
  const response = await request(app).post('/api/auth/register').send({ email: 'not-an-email' });
  assert.equal(response.status, 400);
  assert.equal(response.body.success, false);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('financial endpoints require a valid bearer token', async () => {
  const response = await request(app).get('/api/contas');
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'UNAUTHORIZED');
});

test('logout revokes the JWT for subsequent requests', async () => {
  process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  const token = signToken({ id: '550e8400-e29b-41d4-a716-446655440000' });
  const originalQuery = db.query;
  const revoked = new Set();
  db.query = async (sql, values) => {
    if (sql.includes('INSERT INTO revoked_tokens')) {
      revoked.add(values[0]);
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('FROM revoked_tokens')) {
      return { rowCount: revoked.has(values[0]) ? 1 : 0, rows: [] };
    }
    throw new Error(`Unexpected query: ${sql}`);
  };
  try {
    const logout = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${token}`);
    assert.equal(logout.status, 200);
    const afterLogout = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    assert.equal(afterLogout.status, 401);
  } finally {
    db.query = originalQuery;
  }
});

test('invoice payment creates one expense and rejects access across users', async () => {
  process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const otherUserId = '550e8400-e29b-41d4-a716-446655440001';
  const invoiceId = '550e8400-e29b-41d4-a716-446655440010';
  const accountId = '550e8400-e29b-41d4-a716-446655440020';
  const token = signToken({ id: userId });
  const originalQuery = db.query;
  const originalTransaction = db.withTransaction;
  const invoice = { id: invoiceId, usuario_id: userId, status: 'fechada', valor_total: '75.00',
    mes_referencia: 10, ano_referencia: 2026, conta_padrao_id: null };
  const payments = [];
  const client = { query: async (sql, values) => {
    if (sql.includes('FROM faturas f JOIN cartoes')) {
      return invoice.usuario_id === values[1] ? { rowCount: 1, rows: [{ ...invoice }] } : { rowCount: 0, rows: [] };
    }
    if (sql.includes('SELECT id FROM contas')) return { rowCount: values[0] === accountId ? 1 : 0, rows: [{ id: accountId }] };
    if (sql.includes('INSERT INTO transacoes')) {
      const payment = { id: '550e8400-e29b-41d4-a716-446655440030', tipo: 'despesa', valor: '75.00' };
      payments.push(payment);
      return { rowCount: 1, rows: [payment] };
    }
    if (sql.includes('UPDATE faturas')) {
      invoice.status = 'paga'; invoice.transacao_pagamento_id = values[1];
      return { rowCount: 1, rows: [{ ...invoice }] };
    }
    throw new Error(`Unexpected client query: ${sql}`);
  } };
  db.query = async () => ({ rowCount: 0, rows: [] });
  db.withTransaction = (callback) => callback(client);
  try {
    const first = await request(app).post(`/api/faturas/${invoiceId}/pagar`)
      .set('Authorization', `Bearer ${token}`).send({ conta_id: accountId });
    const replay = await request(app).post(`/api/faturas/${invoiceId}/pagar`)
      .set('Authorization', `Bearer ${token}`).send({ conta_id: accountId });
    assert.equal(first.status, 200);
    assert.equal(first.body.data.transacao_pagamento.tipo, 'despesa');
    assert.equal(replay.status, 200);
    assert.equal(payments.length, 1);

    invoice.usuario_id = otherUserId;
    const foreign = await request(app).post(`/api/faturas/${invoiceId}/pagar`)
      .set('Authorization', `Bearer ${token}`).send({ conta_id: accountId });
    assert.equal(foreign.status, 404);
  } finally {
    db.query = originalQuery;
    db.withTransaction = originalTransaction;
  }
});

test('account listing scopes queries to the authenticated user', async () => {
  process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const token = signToken({ id: userId });
  const originalQuery = db.query;
  db.query = async (sql, values) => {
    if (sql.includes('FROM revoked_tokens')) return { rowCount: 0, rows: [] };
    assert.match(sql, /usuario_id = \$1/);
    assert.equal(values[0], userId);
    return { rowCount: 0, rows: [] };
  };
  try {
    const response = await request(app).get('/api/contas').set('Authorization', `Bearer ${token}`);
    assert.equal(response.status, 200);
  } finally {
    db.query = originalQuery;
  }
});

test('resource listings order by columns present in the schema', async () => {
  process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  const token = signToken({ id: '550e8400-e29b-41d4-a716-446655440000' });
  const originalQuery = db.query;
  const resourceQueries = [];
  const orderColumns = {
    cartoes: 'criado_em',
    parcelamentos: 'criado_em',
    orcamentos: 'criado_em',
    metas: 'criado_em',
    investimentos: 'criado_em',
    'recomendacoes-ia': 'criado_em'
  };
  db.query = async (sql) => {
    if (sql.includes('FROM revoked_tokens')) return { rowCount: 0, rows: [] };
    resourceQueries.push(sql);
    return { rowCount: 0, rows: [] };
  };
  try {
    for (const [resource, orderColumn] of Object.entries(orderColumns)) {
      const response = await request(app).get(`/api/${resource}`)
        .set('Authorization', `Bearer ${token}`);
      assert.equal(response.status, 200, `${resource} should list successfully`);
      assert.match(resourceQueries.at(-1), new RegExp(`ORDER BY ${orderColumn} DESC`));
    }
  } finally {
    db.query = originalQuery;
  }
});

test('generic updates cannot bypass invoice payment or goal contribution operations', async () => {
  process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  const token = signToken({ id: '550e8400-e29b-41d4-a716-446655440000' });
  const originalQuery = db.query;
  db.query = async () => ({ rowCount: 0, rows: [] });
  try {
    const invoice = await request(app).put('/api/faturas/550e8400-e29b-41d4-a716-446655440010')
      .set('Authorization', `Bearer ${token}`).send({ status: 'paga' });
    const goal = await request(app).put('/api/metas/550e8400-e29b-41d4-a716-446655440020')
      .set('Authorization', `Bearer ${token}`).send({ valor_atual: 500 });
    assert.equal(invoice.status, 400);
    assert.equal(invoice.body.error.code, 'FINANCIAL_OPERATION_REQUIRED');
    assert.equal(goal.status, 400);
    assert.equal(goal.body.error.code, 'FINANCIAL_OPERATION_REQUIRED');
  } finally {
    db.query = originalQuery;
  }
});

test('AI gateway forwards the internal token and normalized financial transactions', async () => {
  process.env.JWT_SECRET = 'test-secret-with-at-least-thirty-two-characters';
  const env = {
    AI_SERVICE_URL: process.env.AI_SERVICE_URL,
    INTERNAL_SERVICE_TOKEN: process.env.INTERNAL_SERVICE_TOKEN,
    AI_SERVICE_TOKEN: process.env.AI_SERVICE_TOKEN
  };
  const originalQuery = db.query;
  const originalFetch = global.fetch;
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const token = signToken({ id: userId });
  let upstreamRequest;
  let contextQueries = 0;
  process.env.AI_SERVICE_URL = 'http://ai-service:8000';
  process.env.INTERNAL_SERVICE_TOKEN = 'shared-test-secret';
  delete process.env.AI_SERVICE_TOKEN;
  db.query = async (sql) => {
    if (sql.includes('FROM revoked_tokens')) return { rowCount: 0, rows: [] };
    if (sql.includes('FROM transacoes t')) {
      contextQueries += 1;
      return { rowCount: 1, rows: [{
        tipo: 'despesa', descricao: 'Compra', valor: '25.50', data_transacao: '2026-10-10',
        status: 'pago', categoria: 'Mercado'
      }] };
    }
    throw new Error(`Unexpected query: ${sql}`);
  };
  global.fetch = async (url, options) => {
    upstreamRequest = { url, headers: options.headers, body: JSON.parse(options.body) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ totals: { expenses: 25.5 } }) };
  };
  try {
    const response = await request(app).post('/api/ai/analisar-gastos')
      .set('Authorization', `Bearer ${token}`).send({});
    assert.equal(response.status, 200);
    assert.equal(contextQueries, 1);
    assert.equal(upstreamRequest.headers['X-Internal-Service-Token'], 'shared-test-secret');
    assert.deepEqual(upstreamRequest.body.transactions, [{
      amount: '25.50', type: 'despesa', category: 'Mercado', description: 'Compra',
      transaction_date: '2026-10-10', status: 'pago'
    }]);
  } finally {
    db.query = originalQuery;
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('password reset stores a hash and consumes the emailed token once', async () => {
  const originalQuery = db.query;
  const originalTransaction = db.withTransaction;
  const originalTransport = nodemailer.createTransport;
  const originalEnv = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_FROM: process.env.SMTP_FROM,
    FRONTEND_URL: process.env.FRONTEND_URL
  };
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  let storedToken;
  let emailMessage;
  let consumed = false;
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_FROM = 'no-reply@example.test';
  process.env.FRONTEND_URL = 'https://finance.example.test';
  nodemailer.createTransport = () => ({ sendMail: async (message) => { emailMessage = message; } });
  db.query = async (sql, values) => {
    if (sql.includes('SELECT id FROM usuarios')) return { rowCount: 1, rows: [{ id: userId }] };
    throw new Error(`Unexpected query: ${sql}`);
  };
  db.withTransaction = (callback) => callback({ query: async (sql, values) => {
    if (sql.includes('UPDATE password_reset_tokens SET consumed_at') && sql.includes('WHERE usuario_id')) {
      return { rowCount: 0, rows: [] };
    }
    if (sql.includes('INSERT INTO password_reset_tokens')) {
      storedToken = { hash: values[0], userId: values[1], expiresAt: values[2] };
      return { rowCount: 1, rows: [] };
    }
    if (sql.includes('SELECT usuario_id FROM password_reset_tokens')) {
      return !consumed && storedToken?.hash === values[0]
        ? { rowCount: 1, rows: [{ usuario_id: userId }] } : { rowCount: 0, rows: [] };
    }
    if (sql.includes('UPDATE usuarios SET senha_hash')) return { rowCount: 1, rows: [{ id: userId }] };
    if (sql.includes('UPDATE password_reset_tokens SET consumed_at')) {
      consumed = true;
      return { rowCount: 1, rows: [] };
    }
    throw new Error(`Unexpected transaction query: ${sql}`);
  } });
  try {
    const requestReset = await request(app).post('/api/auth/forgot-password').send({ email: 'person@example.test' });
    assert.equal(requestReset.status, 202);
    assert.equal(storedToken.hash.length, 64);
    assert.match(emailMessage.text, /redefinir-senha\?token=/);
    const token = new URL(emailMessage.text.match(/https:\/\/\S+/)[0]).searchParams.get('token');
    assert.notEqual(storedToken.hash, token);

    const reset = await request(app).post('/api/auth/reset-password').send({ token, nova_senha: 'new-secure-password' });
    assert.equal(reset.status, 200);
    const replay = await request(app).post('/api/auth/reset-password').send({ token, nova_senha: 'another-password' });
    assert.equal(replay.status, 400);
  } finally {
    db.query = originalQuery;
    db.withTransaction = originalTransaction;
    nodemailer.createTransport = originalTransport;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('Swagger publishes OpenAPI paths and JWT security scheme', async () => {
  const response = await request(app).get('/api-docs.json');
  assert.equal(response.status, 200);
  assert.ok(response.body.paths['/api/transacoes']);
  assert.ok(response.body.paths['/api/dashboard/resumo']);
  assert.equal(response.body.components.securitySchemes.bearerAuth.scheme, 'bearer');
});
