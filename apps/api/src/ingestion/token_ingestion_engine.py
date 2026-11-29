from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from typing import Any

from config.settings import get_settings
from ingestion.pumpfun_ingestor import PumpFunIngestor
from realtime.publisher import publish_event

logger = logging.getLogger("sentinel.ingestion.engine")


def _fingerprint(payload: dict[str, Any]) -> str:
    serialized = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(
        serialized.encode("utf-8")
    ).hexdigest()[:20]


class TokenIngestionEngine:
    """
    Poll Pump.fun for new launches and publish canonical token events.

    State persistence is deliberately handled by IntelligenceWorker /
    StateProcessor. This worker only fetches, normalizes and publishes.
    """

    def __init__(
        self,
        pumpfun: PumpFunIngestor | None = None,
    ) -> None:
        self.settings = get_settings()
        self.pumpfun = pumpfun or PumpFunIngestor()
        self._last_fingerprint: dict[str, str] = {}

    async def run(self) -> int:
        """Run one Pump.fun scan. Returns the number of events published."""
        rows = await self.pumpfun.fetch_new_tokens(
            limit=self.settings.PUMPFUN_PAGE_LIMIT,
            offset=0,
        )

        published = 0

        for raw_token in rows:
            payload = self.pumpfun.normalize_token(raw_token)

            if not payload:
                continue

            mint = payload["mint"]
            fingerprint = _fingerprint(payload)

            # Avoid re-publishing identical provider snapshots each poll.
            if self._last_fingerprint.get(mint) == fingerprint:
                continue

            source_id = f"pumpfun:{mint}:{fingerprint}"

            await publish_event(
                event_type="token.updated",
                entity_type="token",
                entity_id=mint,
                chain="solana",
                payload=payload,
                source="pumpfun",
                source_id=source_id,
                status="observed",
            )

            self._last_fingerprint[mint] = fingerprint
            published += 1

        # Bound memory for a long-running polling process.
        if len(self._last_fingerprint) > 20_000:
            self._last_fingerprint = dict(
                list(self._last_fingerprint.items())[-10_000:]
            )

        logger.info(
            "Pump.fun scan complete: received=%d published=%d",
            len(rows),
            published,
        )
        return published

    async def run_forever(self) -> None:
        interval = max(
            2.0,
            float(self.settings.PUMPFUN_POLL_INTERVAL_SECONDS),
        )

        logger.info(
            "Pump.fun ingestion started; poll_interval=%.1fs",
            interval,
        )

        try:
            while True:
                try:
                    await self.run()
                except asyncio.CancelledError:
                    raise
                except Exception:
                    logger.exception(
                        "Pump.fun ingestion scan failed"
                    )

                await asyncio.sleep(interval)
        finally:
            await self.pumpfun.close()
