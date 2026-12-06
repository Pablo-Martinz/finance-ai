from datetime import date
from typing import Any

import numpy as np
import pandas as pd

from app.schemas.financial import FinancialRequest, Transaction

_SETTLED_STATUSES = {
    "completed",
    "paid",
    "settled",
    "concluida",
    "concluído",
    "pago",
    "paga",
    "efetivada",
    "efetivado",
    "confirmed",
    "confirmada",
    "realizada",
    "liquidada",
    "processed",
}
_IGNORED_STATUSES = {"pending", "pendente", "cancelled", "canceled", "cancelada", "cancelado"}


def money(value: float | int) -> float:
    return round(float(value), 2)


class FinancialAnalyzer:
    def __init__(self, request: FinancialRequest):
        self.transactions: list[Transaction] = request.transactions
        rows: list[dict[str, Any]] = []
        ignored = 0
        for transaction in self.transactions:
            status = transaction.status.lower()
            if status in _IGNORED_STATUSES or status not in _SETTLED_STATUSES:
                ignored += 1
                continue
            rows.append(
                {
                    "amount": float(transaction.amount),
                    "type": transaction.type,
                    "category": (transaction.category or "").strip() or "Sem categoria",
                    "description": (transaction.description or "").strip(),
                    "date": pd.Timestamp(transaction.transaction_date),
                }
            )
        self.ignored_transactions = ignored
        self.frame = pd.DataFrame(
            rows, columns=["amount", "type", "category", "description", "date"]
        )

    @property
    def has_data(self) -> bool:
        return not self.frame.empty

    def _frame_of_type(self, transaction_type: str) -> pd.DataFrame:
        return self.frame.loc[self.frame["type"] == transaction_type].copy()

    def _totals(self, frame: pd.DataFrame) -> dict[str, float]:
        income = frame.loc[frame["type"] == "income", "amount"].sum()
        expenses = frame.loc[frame["type"] == "expense", "amount"].sum()
        return {
            "income": money(income),
            "expenses": money(expenses),
            "net": money(income - expenses),
        }

    def _category_expenses(self, frame: pd.DataFrame) -> list[dict[str, Any]]:
        expenses = frame.loc[frame["type"] == "expense"]
        if expenses.empty:
            return []
        totals = expenses.groupby("category", dropna=False)["amount"].sum().sort_values(ascending=False)
        overall = float(totals.sum())
        return [
            {
                "category": str(category),
                "amount": money(amount),
                "share_percent": money(amount / overall * 100) if overall else 0.0,
            }
            for category, amount in totals.items()
        ]

    def _comparison(self, period: pd.Period) -> dict[str, Any] | None:
        current = self.frame.loc[self.frame["date"].dt.to_period("M") == period]
        previous = self.frame.loc[self.frame["date"].dt.to_period("M") == period - 1]
        if current.empty and previous.empty:
            return None
        current_totals = self._totals(current)
        previous_totals = self._totals(previous)
        prior_expenses = previous_totals["expenses"]
        expense_change = None
        if prior_expenses:
            expense_change = money(
                (current_totals["expenses"] - prior_expenses) / prior_expenses * 100
            )
        return {
            "current_month": str(period),
            "previous_month": str(period - 1),
            "current": current_totals,
            "previous": previous_totals,
            "expense_change_percent": expense_change,
            "comparison_complete": not current.empty and not previous.empty,
        }

    def analyze_spending(self) -> dict[str, Any]:
        all_totals = self._totals(self.frame)
        savings_rate = (
            money(all_totals["net"] / all_totals["income"] * 100)
            if all_totals["income"]
            else None
        )
        observed_months = (
            sorted(str(period) for period in self.frame["date"].dt.to_period("M").unique())
            if self.has_data
            else []
        )
        latest_period = (
            self.frame["date"].dt.to_period("M").max() if self.has_data else None
        )
        comparison = self._comparison(latest_period) if latest_period is not None else None

        recurring: list[dict[str, Any]] = []
        expenses = self._frame_of_type("expense")
        described = expenses.loc[expenses["description"] != ""].copy()
        if not described.empty:
            described["normalized_description"] = (
                described["description"].str.lower().str.replace(r"\s+", " ", regex=True)
            )
            for description, group in described.groupby("normalized_description"):
                months = group["date"].dt.to_period("M").nunique()
                if months >= 3:
                    recurring.append(
                        {
                            "description": str(group["description"].iloc[0]),
                            "category": str(group["category"].mode().iloc[0]),
                            "months_observed": int(months),
                            "average_amount": money(group["amount"].mean()),
                        }
                    )

        return {
            "data_available": self.has_data,
            "transactions_analyzed": int(len(self.frame)),
            "transactions_excluded": self.ignored_transactions,
            "period_covered": {
                "first_transaction": self.frame["date"].min().date().isoformat()
                if self.has_data
                else None,
                "last_transaction": self.frame["date"].max().date().isoformat()
                if self.has_data
                else None,
                "months_with_data": observed_months,
            },
            "totals": all_totals,
            "savings_rate_percent": savings_rate,
            "top_expense_categories": self._category_expenses(self.frame)[:5],
            "monthly_comparison": comparison,
            "recurring_expenses": sorted(
                recurring, key=lambda item: item["average_amount"], reverse=True
            ),
            "note": (
                "Transferências não são tratadas como receita ou despesa. "
                "Valores incluem somente transações efetivadas."
            ),
        }

    def forecast(self, horizon_months: int = 3) -> dict[str, Any]:
        if not self.has_data:
            return {
                "data_available": False,
                "forecast_available": False,
                "reason": "Não há transações efetivadas para calcular uma previsão.",
                "forecast": [],
                "observations": 0,
            }
        frame = self.frame.loc[self.frame["type"].isin(["income", "expense"])].copy()
        if frame.empty:
            return {
                "data_available": False,
                "forecast_available": False,
                "reason": "Não há receitas ou despesas efetivadas para calcular uma previsão.",
                "forecast": [],
                "observations": 0,
            }
        frame["period"] = frame["date"].dt.to_period("M")
        monthly = frame.pivot_table(
            index="period", columns="type", values="amount", aggfunc="sum", fill_value=0
        )
        for column in ("income", "expense"):
            if column not in monthly.columns:
                monthly[column] = 0.0
        monthly = monthly.sort_index().tail(12)
        if len(monthly) < 2:
            return {
                "data_available": True,
                "forecast_available": False,
                "reason": "São necessários dados efetivados de pelo menos dois meses distintos.",
                "forecast": [],
                "observations": int(len(monthly)),
            }

        indices = np.array([period.ordinal for period in monthly.index], dtype=float)
        predictions = {}
        for column in ("income", "expense"):
            values = monthly[column].to_numpy(dtype=float)
            slope, intercept = np.polyfit(indices, values, deg=1)
            targets = np.arange(indices[-1] + 1, indices[-1] + horizon_months + 1)
            predictions[column] = np.maximum(0.0, slope * targets + intercept)

        last_period = monthly.index[-1]
        forecast = []
        for offset in range(1, horizon_months + 1):
            period = last_period + offset
            income = float(predictions["income"][offset - 1])
            expenses = float(predictions["expense"][offset - 1])
            forecast.append(
                {
                    "month": str(period),
                    "estimated_income": money(income),
                    "estimated_expenses": money(expenses),
                    "estimated_net": money(income - expenses),
                }
            )
        return {
            "data_available": True,
            "forecast_available": True,
            "method": "linear_trend",
            "observations": int(len(monthly)),
            "forecast": forecast,
            "disclaimer": "Estimativa baseada no histórico enviado; não é garantia de resultado futuro.",
        }

    def savings_recommendations(self) -> dict[str, Any]:
        expenses = self._frame_of_type("expense")
        if expenses.empty:
            return {
                "data_available": False,
                "opportunities": [],
                "message": "Não há despesas efetivadas para identificar oportunidades.",
            }
        expenses["period"] = expenses["date"].dt.to_period("M")
        totals = expenses.groupby("category")["amount"].sum().sort_values(ascending=False)
        opportunities = []
        for category, total in totals.items():
            category_expenses = expenses.loc[expenses["category"] == category]
            month_count = max(1, int(category_expenses["period"].nunique()))
            average_monthly = float(total) / month_count
            opportunities.append(
                {
                    "category": str(category),
                    "observed_total": money(total),
                    "observed_months": month_count,
                    "average_monthly_spend": money(average_monthly),
                    "illustrative_10_percent_reduction": money(average_monthly * 0.1),
                    "basis": "média nos meses com despesas desta categoria enviadas",
                }
            )
        opportunities.sort(key=lambda item: item["average_monthly_spend"], reverse=True)
        return {
            "data_available": True,
            "opportunities": opportunities[:5],
            "disclaimer": (
                "Reduções são cenários ilustrativos sobre gastos observados, "
                "não garantias de economia nem avaliação de despesas essenciais."
            ),
        }

    def anomalies(self) -> dict[str, Any]:
        expenses = self._frame_of_type("expense")
        anomalies = []
        for category, group in expenses.groupby("category"):
            values = group["amount"].to_numpy(dtype=float)
            if len(values) < 4:
                continue
            median = float(np.median(values))
            mad = float(np.median(np.abs(values - median)))
            threshold = median + (3 * 1.4826 * mad if mad else 0)
            unusual = group.loc[group["amount"] > threshold]
            for row in unusual.itertuples(index=False):
                anomalies.append(
                    {
                        "date": row.date.date().isoformat(),
                        "amount": money(row.amount),
                        "category": str(category),
                        "description": row.description or None,
                        "category_median": money(median),
                        "threshold": money(threshold),
                        "method": "median_absolute_deviation",
                    }
                )
        anomalies.sort(key=lambda item: item["amount"], reverse=True)
        return {
            "data_available": self.has_data,
            "anomalies": anomalies,
            "minimum_samples_per_category": 4,
            "note": "Sinal estatístico para revisão; não confirma fraude ou erro.",
        }

    def monthly_summary(self, month: int | None, year: int | None) -> dict[str, Any]:
        periods = self.frame["date"].dt.to_period("M") if self.has_data else pd.Series(dtype=str)
        if month is None and year is None:
            period = periods.max() if self.has_data else pd.Period(date.today(), freq="M")
        elif month is None:
            period = pd.Period(f"{year:04d}-{periods.max().month if self.has_data else date.today().month:02d}")
        elif year is None:
            selected_year = periods.max().year if self.has_data else date.today().year
            period = pd.Period(f"{selected_year:04d}-{month:02d}")
        else:
            period = pd.Period(f"{year:04d}-{month:02d}")

        selected = self.frame.loc[self.frame["date"].dt.to_period("M") == period] if self.has_data else self.frame
        totals = self._totals(selected)
        return {
            "month": str(period),
            "data_available": not selected.empty,
            "transactions_analyzed": int(len(selected)),
            "totals": totals,
            "savings_rate_percent": (
                money(totals["net"] / totals["income"] * 100) if totals["income"] else None
            ),
            "expenses_by_category": self._category_expenses(selected),
            "note": "Transferências e transações não efetivadas foram excluídas.",
        }

