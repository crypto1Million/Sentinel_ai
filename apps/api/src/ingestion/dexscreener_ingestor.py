from __future__ import annotations

import asyncio
import logging
from typing import Any, Iterable

import httpx

from config.settings import get_settings

logger = logging.getLogger("sentinel.ingestion.dexscreener")


class DexScreenerIngestor:
    """
    Async, reusable client for DexScreener's token-pairs endpoint.

    The current API supports up to 30 comma-separated token addresses
    per request. fetch_tokens() transparently splits larger collections.
    """

    MAX_ADDRESSES_PER_REQUEST = 30

    def __init__(
        self,
        *,
        base_url: str | None = None,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        settings = get_settings()

        configured = (
            base_url or settings.DEXSCREENER_API_URL
        ).rstrip("/")

        # Existing configuration defaults to ".../latest".
        # The current batch route is rooted at the API host.
        if configured.endswith("/latest"):
            configured = configured[:-len("/latest")]

        self.base_url = configured
        self._owns_client = client is None

        timeout = httpx.Timeout(
            timeout=settings.HTTP_TIMEOUT_SECONDS,
            connect=settings.HTTP_CONNECT_TIMEOUT_SECONDS,
        )
        self.client = client or httpx.AsyncClient(
            timeout=timeout,
            headers={
                "Accept": "application/json",
                "User-Agent": "SentinelAI/1.0",
            },
        )

    async def _fetch_batch(
        self,
        chain: str,
        addresses: list[str],
    ) -> list[dict[str, Any]]:
        url = (
            f"{self.base_url}/tokens/v1/"
            f"{chain}/{','.join(addresses)}"
        )

        last_error: Exception | None = None

        for attempt in range(3):
            try:
                response = await self.client.get(url)
                response.raise_for_status()
                body: Any = response.json()

                if isinstance(body, list):
                    pairs = body
                elif isinstance(body, dict):
                    pairs = body.get("pairs") or []
                else:
                    pairs = []

                if not isinstance(pairs, list):
                    return []

                return [
                    pair for pair in pairs
                    if isinstance(pair, dict)
                ]

            except (httpx.TimeoutException, httpx.NetworkError) as exc:
                last_error = exc
            except httpx.HTTPStatusError as exc:
                # Retry server errors and rate limiting only.
                status = exc.response.status_code
                if status not in (429, 500, 502, 503, 504):
                    raise
                last_error = exc

            if attempt < 2:
                await asyncio.sleep(2 ** attempt)

        if last_error:
            raise last_error

        return []

    async def fetch_tokens(
        self,
        chain: str,
        addresses: Iterable[str],
    ) -> list[dict[str, Any]]:
        clean_addresses = list(dict.fromkeys(
            address.strip()
            for address in addresses
            if isinstance(address, str) and address.strip()
        ))

        output: list[dict[str, Any]] = []

        for start in range(
            0,
            len(clean_addresses),
            self.MAX_ADDRESSES_PER_REQUEST,
        ):
            batch = clean_addresses[
                start:start + self.MAX_ADDRESSES_PER_REQUEST
            ]
            output.extend(
                await self._fetch_batch(chain, batch)
            )

        return output

    async def fetch_token(
        self,
        mint: str,
        *,
        chain: str = "solana",
    ) -> dict[str, Any]:
        """Backward-compatible single-token method."""
        pairs = await self.fetch_tokens(chain, [mint])
        return {"pairs": pairs}

    async def close(self) -> None:
        if self._owns_client:
            await self.client.aclose()
