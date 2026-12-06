require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./docs/swagger');
const authRoutes = require('./routes/auth');
const resourceRoutes = require('./routes/resources');
const operationsRoutes = require('./routes/operations');
const transactionRoutes = require('./routes/transactions');
const dashboardRoutes = require('./routes/dashboard');
const aiRoutes = require('./routes/ai');
const errorHandler = require('./middlewares/errorHandler');

const app = express();
app.disable('x-powered-by');
app.use(helmet());
const origins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',').map((origin) => origin.trim());
if (origins.includes('*')) {
  throw new Error('CORS_ORIGIN não pode usar * quando credenciais estão habilitadas.');
}
app.use(cors({
  origin(origin, callback) {
    if (!origin || origins.includes(origin)) return callback(null, true);
    return callback(new Error('Origem não permitida pelo CORS.'));
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 900000),
  limit: Number(process.env.RATE_LIMIT_MAX || 300),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => {
    console.error(`[API ERROR] ${new Date().toISOString()} ${req.method} ${req.originalUrl} 429 RATE_LIMIT_EXCEEDED`);
    return res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Muitas solicitações. Tente novamente mais tarde.' }
    });
  }
}));

function createAuthRateLimit(envKey, defaultLimit) {
  return rateLimit({
    windowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 900000),
    limit: Number(process.env[envKey] || defaultLimit),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({
      success: false,
      error: { code: 'AUTH_RATE_LIMIT_EXCEEDED', message: 'Muitas tentativas. Tente novamente mais tarde.' }
    })
  });
}

app.use('/api/auth/login', createAuthRateLimit('AUTH_LOGIN_RATE_LIMIT_MAX', 10));
app.use('/api/auth/register', createAuthRateLimit('AUTH_REGISTER_RATE_LIMIT_MAX', 5));
app.use('/api/auth/forgot-password', createAuthRateLimit('AUTH_RECOVERY_RATE_LIMIT_MAX', 5));

app.get('/health', (req, res) => res.json({ success: true, data: { status: 'ok' } }));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/api-docs.json', (req, res) => res.json(swaggerSpec));
app.use('/api/auth', authRoutes);
app.use('/api/transacoes', transactionRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api', operationsRoutes);
app.use('/api', resourceRoutes);
app.use((req, res) => {
  console.error(`[API ERROR] ${new Date().toISOString()} ${req.method} ${req.originalUrl} 404 NOT_FOUND: Rota não encontrada.`);
  return res.status(404).json({
    success: false, error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' }
  });
});
app.use(errorHandler);

// app.listen(process.env.PORT || 3000, () => {
//   console.log(`Servidor rodando na porta ${process.env.PORT || 3000}`);
// });

module.exports = app;
