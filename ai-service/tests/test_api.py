import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("INTERNAL_SERVICE_TOKEN", "test-service-token")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_MODEL", raising=False)
    with TestClient(app) as test_client:
        yield test_client


def headers():
    return {"X-Internal-Service-Token": "test-service-token"}


def test_health_is_public_and_reports_provider_status(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"
    assert response.json()["ai_provider_configured"] is False


def test_internal_routes_require_valid_service_token(client):
    payload = {"transactions": []}
    assert client.post("/ai/analisar-gastos", json=payload).status_code == 401
    response = client.post(
        "/ai/analisar-gastos",
        json=payload,
        headers={"X-Internal-Service-Token": "wrong"},
    )
    assert response.status_code == 403


def test_spending_analysis_uses_real_transactions_and_excludes_pending_and_transfers(client):
    response = client.post(
        "/ai/analisar-gastos",
        headers=headers(),
        json={
            "transacoes": [
                {"valor": 1000, "tipo": "receita", "data": "2026-10-01"},
                {
                    "valor": 250,
                    "tipo": "despesa",
                    "categoria": "Mercado",
                    "data": "2026-10-10",
                    "descricao": "Compras",
                },
                {
                    "valor": 500,
                    "tipo": "transferencia",
                    "categoria": "Transferência",
                    "data": "2026-10-11",
                },
                {
                    "valor": 90,
                    "tipo": "despesa",
                    "categoria": "Mercado",
                    "data": "2026-10-12",
                    "status": "pendente",
                },
            ]
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["totals"] == {"income": 1000.0, "expenses": 250.0, "net": 750.0}
    assert body["transactions_analyzed"] == 3
    assert body["transactions_excluded"] == 1
    assert body["top_expense_categories"][0]["category"] == "Mercado"
    assert body["ai_insights"] is None


def test_spending_analysis_accepts_backend_transaction_contract(client):
    response = client.post(
        "/ai/analisar-gastos",
        headers=headers(),
        json={
            "transactions": [
                {
                    "amount": "125.50",
                    "type": "despesa",
                    "category": "Mercado",
                    "description": "Compras",
                    "transaction_date": "2026-10-10",
                    "status": "pago",
                }
            ]
        },
    )
    assert response.status_code == 200
    assert response.json()["totals"]["expenses"] == 125.5


def test_forecast_requires_at_least_two_observed_months(client):
    response = client.post(
        "/ai/prever-financas",
        headers=headers(),
        json={
            "transactions": [
                {"amount": 1000, "type": "income", "date": "2026-09-01"},
                {"amount": 500, "type": "expense", "date": "2026-09-02"},
            ]
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["forecast_available"] is False
    assert body["observations"] == 1


def test_forecast_with_only_transfers_has_no_financial_observations(client):
    response = client.post(
        "/ai/prever-financas",
        headers=headers(),
        json={
            "transactions": [
                {"amount": 500, "type": "transfer", "date": "2026-09-01"}
            ]
        },
    )
    assert response.status_code == 200
    assert response.json()["forecast_available"] is False
    assert response.json()["observations"] == 0


def test_anomaly_detection_flags_outlier_only_with_enough_category_samples(client):
    response = client.post(
        "/ai/detectar-anomalias",
        headers=headers(),
        json={
            "transactions": [
                {"amount": amount, "type": "expense", "category": "Mercado", "date": f"2026-10-0{day}"}
                for day, amount in enumerate((10, 10, 10, 100), start=1)
            ]
        },
    )
    assert response.status_code == 200
    anomalies = response.json()["anomalies"]
    assert len(anomalies) == 1
    assert anomalies[0]["amount"] == 100.0


def test_chat_does_not_fake_a_response_when_provider_is_unconfigured(client):
    response = client.post(
        "/ai/chat",
        headers=headers(),
        json={"question": "Quanto gastei?", "transactions": []},
    )
    assert response.status_code == 503
    assert "não configurado" in response.json()["detail"]
