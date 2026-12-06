const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const nodemailer = require('nodemailer');
const { z } = require('zod');
const db = require('../config/db');
const { authenticate, signToken, revokeToken } = require('../middlewares/auth');
const { AppError } = require('../utils/errors');
const { validate } = require('../utils/validation');
const asyncHandler = require('../middlewares/asyncHandler');

const router = express.Router();
const registerSchema = z.object({
  nome: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(150),
  senha: z.string().min(8).max(72),
  telefone: z.string().max(20).nullable().optional(),
  moeda: z.string().regex(/^[A-Z]{3}$/).optional()
});
const loginSchema = z.object({ email: z.string().trim().email(), senha: z.string().min(1) });
const profileSchema = z.object({
  nome: z.string().trim().min(2).max(150).optional(),
  telefone: z.string().max(20).nullable().optional(),
  foto_perfil: z.string().max(2048).nullable().optional(),
  moeda: z.string().regex(/^[A-Z]{3}$/).optional()
}).refine((value) => Object.keys(value).length > 0, 'Informe ao menos um campo.');

router.post('/register', validate(registerSchema), asyncHandler(async (req, res) => {
  const { nome, senha, telefone, moeda } = req.body;
  const email = req.body.email.toLowerCase();
  const hash = await bcrypt.hash(senha, 12);
  const result = await db.query(
    `INSERT INTO usuarios (nome, email, senha_hash, telefone, moeda)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, nome, email, telefone, foto_perfil, moeda, criado_em`,
    [nome, email, hash, telefone || null, moeda || 'BRL']
  );
  const user = result.rows[0];
  res.status(201).json({ success: true, data: { user, token: signToken(user) } });
}));

router.post('/login', validate(loginSchema), asyncHandler(async (req, res) => {
  const result = await db.query(
    'SELECT id, nome, email, telefone, foto_perfil, moeda, senha_hash, ativo FROM usuarios WHERE email = $1',
    [req.body.email.toLowerCase()]
  );
  const user = result.rows[0];
  if (!user || !user.ativo || !(await bcrypt.compare(req.body.senha, user.senha_hash))) {
    throw new AppError(401, 'E-mail ou senha inválidos.', 'INVALID_CREDENTIALS');
  }
  delete user.senha_hash;
  delete user.ativo;
  res.json({ success: true, data: { user, token: signToken(user) } });
}));

router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  await revokeToken(req);
  res.json({ success: true, data: { message: 'Sessão encerrada. Descarte o token de acesso.' } });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const result = await db.query(
    `SELECT id, nome, email, telefone, foto_perfil, moeda, ativo, criado_em, atualizado_em
     FROM usuarios WHERE id = $1 AND ativo = TRUE`, [req.user.id]
  );
  if (!result.rowCount) throw new AppError(404, 'Usuário não encontrado.', 'NOT_FOUND');
  res.json({ success: true, data: result.rows[0] });
}));

router.put('/me', authenticate, validate(profileSchema), asyncHandler(async (req, res) => {
  const entries = Object.entries(req.body);
  const values = [req.user.id, ...entries.map(([, value]) => value)];
  const assignments = entries.map(([key], index) => `${key} = $${index + 2}`).join(', ');
  const result = await db.query(
    `UPDATE usuarios SET ${assignments} WHERE id = $1 AND ativo = TRUE
     RETURNING id, nome, email, telefone, foto_perfil, moeda, ativo, criado_em, atualizado_em`,
    values
  );
  if (!result.rowCount) throw new AppError(404, 'Usuário não encontrado.', 'NOT_FOUND');
  res.json({ success: true, data: result.rows[0] });
}));

router.post('/forgot-password', validate(z.object({ email: z.string().email().max(150) })),
  asyncHandler(async (req, res) => {
    const smtpHost = process.env.SMTP_HOST;
    const sender = process.env.SMTP_FROM;
    const frontendUrl = process.env.FRONTEND_URL;
    if (!smtpHost || !sender || !frontendUrl) {
      throw new AppError(503, 'Recuperação de senha não está configurada.', 'PASSWORD_RESET_UNAVAILABLE');
    }
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      } : undefined
    });
    const email = req.body.email.toLowerCase();
    const found = await db.query('SELECT id FROM usuarios WHERE email = $1 AND ativo = TRUE', [email]);
    if (found.rowCount) {
      const token = crypto.randomBytes(32).toString('hex');
      const ttlMinutes = Math.min(Math.max(Number(process.env.PASSWORD_RESET_TTL_MINUTES || 30), 5), 1440);
      const expiresAt = new Date(Date.now() + ttlMinutes * 60000);
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      await db.withTransaction(async (client) => {
        await client.query(
          `UPDATE password_reset_tokens SET consumed_at = CURRENT_TIMESTAMP
           WHERE usuario_id = $1 AND consumed_at IS NULL`, [found.rows[0].id]
        );
        await client.query(
          `INSERT INTO password_reset_tokens (token_hash, usuario_id, expires_at)
           VALUES ($1, $2, $3)`, [tokenHash, found.rows[0].id, expiresAt]
        );
      });
      const resetUrl = new URL('/redefinir-senha', frontendUrl);
      resetUrl.searchParams.set('token', token);
      await transporter.sendMail({
        from: sender,
        to: email,
        subject: 'Redefinição de senha do FinanControl',
        text: `Use este link para redefinir sua senha. Ele expira em ${ttlMinutes} minutos: ${resetUrl}`
      });
    }
    res.status(202).json({ success: true, data: { message: 'Se a conta existir, serão enviadas instruções para redefinição.' } });
  }));

router.post('/reset-password', validate(z.object({
  token: z.string().min(32), nova_senha: z.string().min(8).max(72)
})), asyncHandler(async (req, res) => {
  const key = crypto.createHash('sha256').update(req.body.token).digest('hex');
  const hash = await bcrypt.hash(req.body.nova_senha, 12);
  await db.withTransaction(async (client) => {
    const reset = await client.query(
      `SELECT usuario_id FROM password_reset_tokens
       WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP AND consumed_at IS NULL
       FOR UPDATE`, [key]
    );
    if (!reset.rowCount) {
      throw new AppError(400, 'Token de redefinição inválido ou expirado.', 'INVALID_RESET_TOKEN');
    }
    const changed = await client.query(
      'UPDATE usuarios SET senha_hash = $1 WHERE id = $2 AND ativo = TRUE RETURNING id',
      [hash, reset.rows[0].usuario_id]
    );
    if (!changed.rowCount) {
      throw new AppError(400, 'Token de redefinição inválido ou expirado.', 'INVALID_RESET_TOKEN');
    }
    await client.query(
      'UPDATE password_reset_tokens SET consumed_at = CURRENT_TIMESTAMP WHERE token_hash = $1', [key]
    );
  });
  res.json({ success: true, data: { message: 'Senha redefinida com sucesso.' } });
}));

module.exports = router;
