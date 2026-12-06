import json
from typing import Any, TypeVar

from fastapi import HTTPException, status
from openai import AsyncOpenAI
from pydantic import BaseModel, ValidationError

from app.schemas.financial import ChatAnswer, ModelInsights
from app.services.settings import provider_is_configured, provider_settings

ResponseModel = TypeVar("ResponseModel", bound=BaseModel)


class AIProvider:
    async def _request(
        self, system_prompt: str, user_payload: dict[str, Any], response_model: type[ResponseModel]
    ) -> ResponseModel:
        settings = provider_settings()
        if not settings["api_key"] or not settings["model"]:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Provedor de IA não configurado.",
            )
        client = None
        try:
            client = AsyncOpenAI(
                api_key=str(settings["api_key"]),
                base_url=settings["base_url"],
                timeout=float(settings["timeout"]),
                max_retries=1,
            )
            completion = await client.chat.completions.create(
                model=str(settings["model"]),
                messages=[
                    {"role": "system", "content": system_prompt},
                    {
                        "role": "user",
                        "content": json.dumps(user_payload, ensure_ascii=False, allow_nan=False),
                    },
                ],
                response_format={"type": "json_object"},
                temperature=0.2,
            )
            content = completion.choices[0].message.content
            if not content:
                raise ValueError("O provedor retornou uma resposta vazia.")
            return response_model.model_validate_json(content)
        except HTTPException:
            raise
        except (ValidationError, ValueError, IndexError, json.JSONDecodeError) as error:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="O provedor retornou uma resposta estruturada inválida.",
            ) from error
        except Exception as error:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Falha ao consultar o provedor de IA.",
            ) from error
        finally:
            if client is not None:
                await client.close()

    async def insights(self, task: str, computed_context: dict[str, Any]) -> ModelInsights:
        return await self._request(
            "Você é um assistente de educação financeira. Analise exclusivamente os dados "
            "calculados e fornecidos pelo sistema. Não invente transações, valores, causas ou "
            "metas. Se faltarem dados, diga isso. Não prometa resultados financeiros. Retorne "
            "JSON com arrays insights e recommendations, apenas textos curtos em português.",
            {"task": task, "computed_financial_context": computed_context},
            ModelInsights,
        )

    async def chat(self, question: str, computed_context: dict[str, Any]) -> ChatAnswer:
        return await self._request(
            "Você é um assistente de educação financeira. Responda em português usando "
            "exclusivamente os dados calculados fornecidos. Nunca invente saldos, transações, "
            "períodos, metas ou fatos. Se não houver dados suficientes para responder, explique "
            "o que falta em missing_data e não estime um valor. Diferencie estimativas de fatos, "
            "não prometa rentabilidade e não substitua aconselhamento financeiro profissional. "
            "Retorne JSON com answer (string), facts (lista de strings) e missing_data "
            "(lista de strings).",
            {"question": question, "computed_financial_context": computed_context},
            ChatAnswer,
        )


provider = AIProvider()


def provider_status() -> bool:
    return provider_is_configured()
