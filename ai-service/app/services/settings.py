import os
from typing import TypedDict

from dotenv import load_dotenv

load_dotenv()


class ProviderSettings(TypedDict):
    api_key: str | None
    base_url: str | None
    model: str | None
    timeout: float


def internal_service_token() -> str | None:
    return os.getenv("INTERNAL_SERVICE_TOKEN") or None


def provider_settings() -> ProviderSettings:
    timeout_raw = os.getenv("PROVIDER_TIMEOUT_SECONDS", "30")
    try:
        timeout = max(1.0, min(float(timeout_raw), 120.0))
    except ValueError:
        timeout = 30.0

    return {
        "api_key": os.getenv("OPENAI_API_KEY") or None,
        "base_url": os.getenv("OPENAI_BASE_URL") or None,
        "model": os.getenv("OPENAI_MODEL") or None,
        "timeout": timeout,
    }


def provider_is_configured() -> bool:
    settings = provider_settings()
    return bool(settings["api_key"] and settings["model"])
