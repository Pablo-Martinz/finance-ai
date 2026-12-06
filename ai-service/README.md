# FinanControl AI Service

Microsserviço FastAPI que recebe transações enviadas pelo backend Node.js, calcula métricas com Pandas/NumPy e, quando configurado, usa um provedor compatível com a API OpenAI para gerar texto estruturado. O serviço não acessa o banco de dados nem persiste resultados; o backend Node.js é responsável por armazená-los. Ao consultar o provedor, envia somente contexto agregado e omite descrições de transações.

## Executar

```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn main:app --reload
```

Configure `INTERNAL_SERVICE_TOKEN` em `.env` e use o mesmo valor no backend. Sem esse segredo, as rotas `/ai/*` recusam solicitações; `/health` permanece público. Para habilitar respostas de linguagem natural, configure `OPENAI_API_KEY` e `OPENAI_MODEL`. `OPENAI_BASE_URL` é opcional para provedores compatíveis. Sem provedor, as análises numéricas reais continuam disponíveis; `/ai/chat` retorna 503 em vez de uma resposta simulada.

## Contrato de entrada

As rotas analíticas recebem JSON com `transactions` ou `transacoes`, inclusive dentro de `financial_context`. Cada transação usa `amount`/`valor`, `type`/`tipo`, `date`/`data`, e aceita `category`/`categoria`, `description`/`descricao` e `status`. Tipos aceitos: receita, despesa ou transferência (também em inglês). Transações pendentes, canceladas ou com status não efetivado são excluídas; transferências não entram nos totais de receita/despesa.

`POST /ai/resumo-mensal` também aceita `month` e `year`. `POST /ai/chat` recebe `question` ou `pergunta`. Todas as rotas `/ai/*` exigem o header `X-Internal-Service-Token`. A documentação interativa fica em `/docs`.

## Testes

```powershell
python -m pytest -q
```
