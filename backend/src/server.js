require('dotenv').config();
const app = require('./app');
const { pool } = require('./config/db');

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => console.log(`API Finance ativa na porta http://localhost:${port}.`));

async function shutdown(signal) {
  console.log(`Recebido ${signal}; encerrando API.`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
