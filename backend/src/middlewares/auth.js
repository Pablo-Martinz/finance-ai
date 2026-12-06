const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const db = require('../config/db');
const { AppError } = require('../utils/errors');

function secret() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new AppError(500, 'JWT_SECRET deve conter ao menos 32 caracteres.', 'CONFIGURATION_ERROR');
  }
  return process.env.JWT_SECRET;
}

function signToken(user) {
  return jwt.sign({ sub: user.id }, secret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '1h',
    issuer: 'financontrol-api',
    audience: 'financontrol-client'
  });
}

function authenticate(req, res, next) {
  const header = req.get('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError(401, 'Token de autenticação ausente.', 'UNAUTHORIZED'));
  }
  const token = header.slice(7);
  let payload;
  try {
    payload = jwt.verify(token, secret(), {
      issuer: 'financontrol-api',
      audience: 'financontrol-client'
    });
    if (!payload.sub) throw new Error('Invalid subject');
  } catch {
    return next(new AppError(401, 'Token inválido ou expirado.', 'UNAUTHORIZED'));
  }
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  req.user = { id: payload.sub };
  req.authToken = { hash: tokenHash, expiresAt: payload.exp * 1000 };
  db.query(
    'SELECT 1 FROM revoked_tokens WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP',
    [tokenHash]
  ).then((result) => {
    if (result.rowCount) return next(new AppError(401, 'Sessão encerrada.', 'UNAUTHORIZED'));
    return next();
  }).catch(next);
}

async function revokeToken(req) {
  if (!req.authToken) return;
  await db.query(
    `INSERT INTO revoked_tokens (token_hash, expires_at) VALUES ($1, $2)
     ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
    [req.authToken.hash, new Date(req.authToken.expiresAt)]
  );
}

module.exports = { authenticate, signToken, revokeToken };
