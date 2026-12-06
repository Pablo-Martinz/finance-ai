from datetime import date
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Transaction(BaseModel):
    model_config = ConfigDict(extra="ignore")

    amount: float = Field(gt=0, allow_inf_nan=False)
    type: str
    category: str | None = None
    description: str | None = None
    transaction_date: date
    status: str = "completed"

    @model_validator(mode="before")
    @classmethod
    def accept_backend_field_names(cls, value: Any) -> Any:
        if not isinstance(value, dict):
            return value

        normalized = dict(value)
        for field, alternatives in {
            "amount": ("valor",),
            "type": ("tipo",),
            "category": ("categoria",),
            "description": ("descricao", "descrição"),
            "transaction_date": ("date", "data", "data_transacao"),
            "status": ("situacao", "situação"),
        }.items():
            if field not in normalized:
                for alternative in alternatives:
                    if alternative in normalized:
                        normalized[field] = normalized[alternative]
                        break
        return normalized

    @model_validator(mode="after")
    def normalize_transaction_fields(self) -> "Transaction":
        transaction_type = self.type.strip().lower().replace(" ", "_")
        aliases = {
            "receita": "income",
            "entrada": "income",
            "income": "income",
            "despesa": "expense",
            "saida": "expense",
            "saída": "expense",
            "expense": "expense",
            "transferencia": "transfer",
            "transferência": "transfer",
            "transfer": "transfer",
        }
        if transaction_type not in aliases:
            raise ValueError("type deve ser receita/income, despesa/expense ou transferencia/transfer")
        self.type = aliases[transaction_type]
        self.status = self.status.strip().lower()
        return self


class FinancialRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    transactions: list[Transaction] = Field(default_factory=list)

    @model_validator(mode="before")
    @classmethod
    def accept_transactions_alias(cls, value: Any) -> Any:
        if isinstance(value, dict):
            value = dict(value)
            nested = value.pop("financial_context", value.pop("contexto_financeiro", None))
            if isinstance(nested, dict):
                if "transactions" not in value and "transacoes" not in value:
                    value["transactions"] = nested.get(
                        "transactions", nested.get("transacoes", [])
                    )
            if "transactions" not in value and "transacoes" in value:
                value["transactions"] = value["transacoes"]
        return value


class MonthlySummaryRequest(FinancialRequest):
    month: int | None = Field(default=None, ge=1, le=12)
    year: int | None = Field(default=None, ge=1900, le=2200)


class ChatRequest(FinancialRequest):
    question: str = Field(min_length=1, max_length=4000)

    @model_validator(mode="before")
    @classmethod
    def accept_question_alias(cls, value: Any) -> Any:
        if isinstance(value, dict) and "question" not in value and "pergunta" in value:
            value = {**value, "question": value["pergunta"]}
        return value


class ModelInsights(BaseModel):
    insights: list[str] = Field(default_factory=list, max_length=8)
    recommendations: list[str] = Field(default_factory=list, max_length=8)


class ChatAnswer(BaseModel):
    answer: str = Field(min_length=1, max_length=6000)
    facts: list[str] = Field(default_factory=list, max_length=12)
    missing_data: list[str] = Field(default_factory=list, max_length=12)
