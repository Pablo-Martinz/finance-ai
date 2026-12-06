# FinanControl AI

Plataforma full stack de gestão financeira pessoal com API REST, PostgreSQL e microsserviço de IA em Python.

## Aplicações

- `frontend`: React, TypeScript, Vite, Tailwind-like design customizado, Recharts e Lucide.
- `backend`: Node.js, Express, PostgreSQL, JWT, bcrypt, Zod e Swagger.
- `ai-service`: Python 3.12, FastAPI, Pandas, NumPy e provedor de IA compatível com OpenAI.
- `database`: schema PostgreSQL completo, seeds e migrations.

## Pré-requisitos

- Docker Desktop
- Node.js 20+
- Python 3.12+ (para execução fora do Docker)

## Execução com Docker

Copie `.env.example` para `.env`, gere valores aleatórios fortes para `POSTGRES_PASSWORD`, `JWT_SECRET` e `INTERNAL_SERVICE_TOKEN`, e mantenha a senha da URL `DATABASE_URL` sincronizada com `POSTGRES_PASSWORD`. `CORS_ORIGIN` aceita uma lista de origens separadas por vírgula e não aceita `*`.

```bash
docker compose up --build
```

Serviços:

- Frontend: http://localhost:5173
- Swagger: http://localhost:3000/api-docs
- API: http://localhost:3000/api
- IA: http://localhost:8000
- Health da IA: http://localhost:8000/health
- PostgreSQL: localhost:5432

## Execução manual

1. Inicie PostgreSQL e execute `database/schema.sql`, depois `database/seeds.sql`.
2. Configure `backend/.env` a partir de `backend/.env.example`.
3. Execute:
   ```bash
   cd backend
   npm install
   npm start
   ```
4. Configure `ai-service/.env` a partir de `ai-service/.env.example`.
5. Execute:
   ```bash
   cd ai-service
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```
6. Execute o frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

## Variáveis importantes

- `DATABASE_URL`: conexão PostgreSQL.
- `JWT_SECRET`: chave privada dos tokens JWT.
- `AI_SERVICE_URL`: endereço do serviço Python.
- `INTERNAL_SERVICE_TOKEN`: segredo compartilhado Node/Python.
- `OPENAI_API_KEY`: chave do provedor de IA no serviço Python.
- `OPENAI_MODEL`: modelo configurável.
- `OPENAI_BASE_URL`: URL opcional compatível com OpenAI.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` e `SMTP_FROM`: configuração para envio do link de redefinição de senha. `FRONTEND_URL` define o endereço base do link.

Ao atualizar um banco já existente, aplique `database/migrations/001_persistent_security_and_invoice_payments.sql` antes de iniciar uma versão que use sessões persistentes e pagamentos de faturas.

Para verificar as views financeiras com receitas/despesas pagas, transferência entre contas e lançamento cancelado, execute `database/tests/financial_views.test.sql` com `psql` contra um banco de teste que já tenha recebido o schema. O script executa tudo em transação e termina com `ROLLBACK`.

## Segurança

Todas as operações financeiras exigem JWT. Consultas usam `usuario_id` obtido do token e não confiam no usuário informado pelo frontend.
