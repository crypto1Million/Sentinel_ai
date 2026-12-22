from __future__ import annotations

import secrets
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from auth.dependencies import get_optional_payload
from realtime.bus import get_realtime_bus

router = APIRouter()


@router.post("/ticket")
async def create_realtime_ticket(
    payload: dict[str, Any] | None = Depends(get_optional_payload),
) -> dict[str, Any]:
    """Issue a short-lived, single-use ticket for the public market stream.

    Public market events are read-only. When a valid application JWT is
    supplied, its subject is embedded in the ticket so private events remain
    correctly scoped by the WebSocket gateway. Anonymous dashboard viewers
    receive only public events.
    """
    user_id = str((payload or {}).get("sub") or "public").strip()
    if not user_id:
        user_id = "public"

    bus = get_realtime_bus()
    ticket = secrets.token_urlsafe(32)
    key = f"{bus.settings.REDIS_STREAM_PREFIX}:ws-ticket:{ticket}"

    try:
        stored = await bus.redis.set(
            name=key,
            value=user_id,
            ex=30,
            nx=True,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Realtime ticket storage is unavailable",
        ) from exc

    if not stored:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not allocate a realtime ticket",
        )

    return {
        "ticket": ticket,
        "expires_in": 30,
        "scope": "public_market",
    }
