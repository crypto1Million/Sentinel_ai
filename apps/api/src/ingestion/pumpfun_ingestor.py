from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

import httpx

from config.settings import get_settings

logger = logging.getLogger("sentinel.ingestion.pumpfun")


class PumpFunIngestor:
    """
    Read recent Pump.fun launches from the public Pump.fun frontend API.

    The frontend API is not the same product as Pump.fun's approved
    developer API. Its public routes can change; keep the base URL
    configurable and treat provider failures as recoverable.
    """

    def __init__(
        self,
        *,
        base_url: str | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        settings = get_settings()
        self.base_url = (
            base_url or settings.PUMPFUN_API_URL
        ).rstrip("/")
        self.page_limit = settings.PUMPFUN_PAGE_LIMIT
        self._owns_client = client is None

        timeout = httpx.Timeout(
            timeout=settings.HTTP_TIMEOUT_SECONDS,
            connect=settings.HTTP_CONNECT_TIMEOUT_SECONDS,
        )
        self.client = client or httpx.AsyncClient(
            base_url=self.base_url,
            timeout=timeout,
            headers={
                "Accept": "application/json",
                "User-Agent": "SentinelAI/1.0",
            },
        )

    async def fetch_new_tokens(
        self,
        *,
        limit: int | None = None,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        """Fetch newest coin records; normalize common response wrappers."""
        page_limit = max(1, min(limit or self.page_limit, 100))
        params = {
            "offset": max(0, offset),
            "limit": page_limit,
            "sort": "created_timestamp",
            "order": "DESC",
            "includeNsfw": "false",
        }

        response = await self.client.get(
            f"{self.base_url}/coins",
            params=params,
        )
        response.raise_for_status()

        body: Any = response.json()

        if isinstance(body, list):
            rows = body
        elif isinstance(body, dict):
            rows = (
                body.get("data")
                or body.get("coins")
                or body.get("result")
                or []
            )
            if isinstance(rows, dict):
                rows = (
                    rows.get("coins")
                    or rows.get("data")
                    or []
                )
        else:
            rows = []

        if not isinstance(rows, list):
            logger.warning(
                "Unexpected Pump.fun response shape: %s",
                type(rows).__name__,
            )
            return []

        return [
            row for row in rows
            if isinstance(row, dict)
        ]

    @staticmethod
    def normalize_token(
        token: dict[str, Any],
    ) -> dict[str, Any] | None:
        """
        Convert provider aliases into fields accepted by TokenState.
        Provider-specific fields are intentionally not passed through.
        """
        mint = (
            token.get("mint")
            or token.get("address")
            or token.get("token_address")
        )
        if not isinstance(mint, str) or not mint.strip():
            return None

        def first(*names: str) -> Any:
            for name in names:
                value = token.get(name)
                if value is not None and value != "":
                    return value
            return None

        normalized: dict[str, Any] = {
            "name": first("name", "token_name"),
            "symbol": first("symbol", "ticker"),
            "decimals": first("decimals"),
            "market_cap_usd": first(
                "usd_market_cap",
                "market_cap_usd",
            ),
            "holders": first(
                "holder_count",
                "holders",
            ),
            "total_supply": first("total_supply", "supply"),
            "metadata_uri": first("metadata_uri"),
            "logo_uri": first("image_uri", "logo_uri"),
            "creator_address": first(
                "creator",
                "creator_address",
                "user",
            ),
        }

        # Pump.fun sends the launch time in milliseconds.
        created_ms = first("created_timestamp")
        if isinstance(created_ms, (int, float)) and created_ms > 0:
            normalized["created_at"] = datetime.fromtimestamp(
                created_ms / 1000, tz=timezone.utc
            ).isoformat()

        # Every row from this API is a Pump.fun launch.
        normalized["launchpad_id"] = "pumpfun"
        normalized["launchpad_name"] = "Pump.fun"
        normalized["launchpad_attribution_status"] = "VERIFIED"

        # Keep only non-null values. TokenState accepts these fields.
        return {
            key: value
            for key, value in normalized.items()
            if value is not None
        } | {
            "mint": mint.strip(),
            "chain": "solana",
        }

    async def close(self) -> None:
        if self._owns_client:
            await self.client.aclose()
