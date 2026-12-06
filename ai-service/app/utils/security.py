import hmac
from typing import Annotated

from fastapi import Header, HTTPException, status

from app.services.settings import internal_service_token


async def require_internal_token(
    supplied_token: Annotated[str | None, Header(alias="X-Internal-Service-Token")] = None,
) -> None:
    expected_token = internal_service_token()
    if expected_token is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Serviço interno não configurado.",
        )
    if supplied_token is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token de serviço ausente.",
        )
    if not hmac.compare_digest(
        supplied_token.encode("utf-8"), expected_token.encode("utf-8")
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Token de serviço inválido.",
        )
