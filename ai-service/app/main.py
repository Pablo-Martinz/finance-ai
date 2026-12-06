from fastapi import FastAPI

from app.routes.ai import router as ai_router
from app.services.provider import provider_status

app = FastAPI(
    title="FinanControl AI Service",
    description="Microsserviço de análise financeira baseado nos dados enviados pelo backend.",
    version="1.0.0",
)
app.include_router(ai_router)


@app.get("/health", tags=["Operação"])
async def health() -> dict[str, object]:
    return {
        "status": "ok",
        "service": "financontrol-ai",
        "ai_provider_configured": provider_status(),
    }
