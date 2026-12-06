from typing import Any

from fastapi import APIRouter, Depends

from app.analyzers.financial import FinancialAnalyzer
from app.schemas.financial import ChatRequest, FinancialRequest, MonthlySummaryRequest
from app.services.financial_context import build_financial_context
from app.services.provider import provider, provider_status
from app.utils.security import require_internal_token

router = APIRouter(prefix="/ai", tags=["Análises financeiras"])
protected = [Depends(require_internal_token)]


async def add_optional_insights(result: dict[str, Any], task: str, analyzer: FinancialAnalyzer) -> dict[str, Any]:
    if provider_status():
        insights = await provider.insights(task, build_financial_context(analyzer))
        result["ai_insights"] = insights.model_dump()
    else:
        result["ai_insights"] = None
    result["ai_provider_configured"] = provider_status()
    return result


@router.post("/analisar-gastos", dependencies=protected)
async def analyze_spending(payload: FinancialRequest) -> dict[str, Any]:
    analyzer = FinancialAnalyzer(payload)
    result = analyzer.analyze_spending()
    return await add_optional_insights(result, "analisar-gastos", analyzer)


@router.post("/prever-financas", dependencies=protected)
async def forecast_finances(payload: FinancialRequest) -> dict[str, Any]:
    analyzer = FinancialAnalyzer(payload)
    result = analyzer.forecast()
    return await add_optional_insights(result, "prever-financas", analyzer)


@router.post("/recomendar-economia", dependencies=protected)
async def recommend_savings(payload: FinancialRequest) -> dict[str, Any]:
    analyzer = FinancialAnalyzer(payload)
    result = analyzer.savings_recommendations()
    return await add_optional_insights(result, "recomendar-economia", analyzer)


@router.post("/detectar-anomalias", dependencies=protected)
async def detect_anomalies(payload: FinancialRequest) -> dict[str, Any]:
    analyzer = FinancialAnalyzer(payload)
    result = analyzer.anomalies()
    return await add_optional_insights(result, "detectar-anomalias", analyzer)


@router.post("/resumo-mensal", dependencies=protected)
async def monthly_summary(payload: MonthlySummaryRequest) -> dict[str, Any]:
    analyzer = FinancialAnalyzer(payload)
    result = analyzer.monthly_summary(payload.month, payload.year)
    return await add_optional_insights(result, "resumo-mensal", analyzer)


@router.post("/chat", dependencies=protected)
async def financial_chat(payload: ChatRequest) -> dict[str, Any]:
    analyzer = FinancialAnalyzer(payload)
    answer = await provider.chat(payload.question, build_financial_context(analyzer))
    return {
        "answer": answer.answer,
        "facts": answer.facts,
        "missing_data": answer.missing_data,
        "data_available": analyzer.has_data,
        "ai_provider_configured": provider_status(),
    }
