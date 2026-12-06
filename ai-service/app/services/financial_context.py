from typing import Any

from app.analyzers.financial import FinancialAnalyzer


def build_financial_context(analyzer: FinancialAnalyzer) -> dict[str, Any]:
    analysis = analyzer.analyze_spending()
    analysis["recurring_expenses"] = [
        {key: value for key, value in item.items() if key != "description"}
        for item in analysis["recurring_expenses"]
    ]
    anomalies = analyzer.anomalies()
    anomalies["anomalies"] = [
        {key: value for key, value in item.items() if key != "description"}
        for item in anomalies["anomalies"]
    ]
    return {
        "analysis": analysis,
        "monthly_summary": analyzer.monthly_summary(None, None),
        "forecast": analyzer.forecast(3),
        "savings_opportunities": analyzer.savings_recommendations(),
        "anomalies": anomalies,
    }
