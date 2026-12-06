# FinanControl AI — API Node.js

## Requisitos

- Node.js 20 ou superior
- PostgreSQL com `pgcrypto`

## Configuração

1. Crie o banco PostgreSQL e execute `backend\banco.sql`.
2. Na pasta `backend`, copie `.env.example` para `.env` e ajuste `DATABASE_URL`, `JWT_SECRET` (mínimo de 32 caracteres), origens CORS e `AI_SERVICE_URL`.
3. Execute `npm install`.
4. Execute `npm run build` e `npm test`.
5. Inicie com `npm start`; a API atende em `http://localhost:3000`.

Swagger: `http://localhost:3000/api-docs`. A especificação JSON está em `/api-docs.json`.

Todos os recursos financeiros usam a identidade do JWT, não aceitam `usuario_id` do cliente e aplicam escopo de usuário também em referências relacionadas. Transações usam transações SQL no PostgreSQL; envie `Idempotency-Key` ao criar uma para repetição segura durante a vida do processo. O esquema fornecido não inclui armazenamento de sessões, chaves de idempotência ou reset de senha: a lista de revogação JWT, chaves de idempotência e tokens de redefinição são mantidos em memória; tokens de redefinição são somente registrados no log em desenvolvimento, pois não há provedor de e-mail configurado.

As rotas `/api/ai/*` encaminham requisições ao serviço configurado por `AI_SERVICE_URL`, incluindo contexto financeiro obtido no PostgreSQL e limitado ao usuário autenticado. Timeout e erros do serviço remoto são retornados como erros HTTP, nunca como respostas simuladas.
