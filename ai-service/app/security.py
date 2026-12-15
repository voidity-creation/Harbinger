"""Optional shared-secret check between the backend and the AI service."""

from __future__ import annotations

import secrets

from fastapi import Header, HTTPException

from app.config import API_KEY


def require_key(x_ai_key: str | None = Header(default=None)) -> None:
    """If AI_SERVICE_KEY is set, the request must send the same value in the X-AI-Key header."""
    if API_KEY and not (x_ai_key and secrets.compare_digest(x_ai_key, API_KEY)):
        raise HTTPException(status_code=401, detail="Missing or wrong X-AI-Key header")
