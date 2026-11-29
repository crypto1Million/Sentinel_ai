from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from typing import Any

from config.settings import get_settings
from ingestion.dexscreener_ingestor import DexScreenerIngestor
from realtime.publisher import publish_event
from state.models import TokenState
from state.service import StateService

logger = logging.getLogger("sentinel.ingestion.dexscreener_worker")


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or value is None:
        return None
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        return None
    return parsed if parsed >= 0 else None


def _fingerprint(payload: dict[str, Any]) -> str:
    raw = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        default=str,
    )
    return hashlib.sha256(
        raw.encode("utf-8")
    ).hexdigest()[:20]


def _liquidity(pair: dict[str, Any]) -> float:
    liquidity = pair.get("liquidity")
    if not isinstance(liquidity, dict):
        return 0.0
    return _number(liquidity.get("usd")) or 0.0


class DexScreenerWorker:
    """
    Rotating market-data enrichment worker.

    Reads canonical Solana tokens from Redis, looks up their DexScreener
    pairs in batches, then publishes token.updated and pool.updated events.
    The IntelligenceWorker persists both event types to canonical state.
    """

    def __init__(
        self,
        *,
        state_service: StateService | None = None,
        ingestor: DexScreenerIngestor | None = None,
    ) -> None:
        self.settings = get_settings()
        self.state = state_service or StateService()
        self.ingestor = ingestor or DexScreenerIngestor()
        self.batch_size = max(
            1,
            min(
                int(self.settings.DEXSCREENER_BATCH_SIZE),
                DexScreenerIngestor.MAX_ADDRESSES_PER_REQUEST,
            ),
        )
        self._cursor = 0
        self._last_fingerprint: dict[str, str] = {}
        self._last_pool_fingerprint: dict[str, str] = {}

    @staticmethod
    def _pairs_for_mint(
        pairs: list[dict[str, Any]],
        mint: str,
    ) -> list[dict[str, Any]]:
        target = mint.lower()
        matches: list[dict[str, Any]] = []

        for pair in pairs:
            base = pair.get("baseToken") or {}
            quote = pair.get("quoteToken") or {}

            addresses = {
                str(base.get("address") or "").lower(),
                str(quote.get("address") or "").lower(),
            }

            if target in addresses:
                matches.append(pair)

        return matches

    @staticmethod
    def _token_payload(
        token: TokenState,
        pairs: list[dict[str, Any]],
        best_pair: dict[str, Any],
    ) -> dict[str, Any]:
        volume = best_pair.get("volume") or {}
        txns = best_pair.get("txns") or {}
        m5 = txns.get("m5") or {}

        pair_addresses = list(dict.fromkeys(
            str(pair.get("pairAddress"))
            for pair in pairs
            if pair.get("pairAddress")
        ))

        payload: dict[str, Any] = {
            "pool_ids": pair_addresses,
            "primary_pool_id": best_pair.get("pairAddress"),
        }

        values = {
            "price_usd": _number(best_pair.get("priceUsd")),
            "market_cap_usd": _number(best_pair.get("marketCap")),
            "fdv_usd": _number(best_pair.get("fdv")),
            "liquidity_usd": _number(
                (best_pair.get("liquidity") or {}).get("usd")
            ),
            "volume_5m_usd": _number(volume.get("m5")),
            "volume_1h_usd": _number(volume.get("h1")),
            "volume_24h_usd": _number(volume.get("h24")),
        }

        buys = _number(m5.get("buys"))
        sells = _number(m5.get("sells"))

        if buys is not None and sells is not None:
            values["transaction_count_5m"] = int(buys + sells)

        payload.update({
            key: value
            for key, value in values.items()
            if value is not None
        })

        return payload

    async def run_once(self) -> int:
        tokens = await self.state.list_tokens(
            chain="solana",
            max_items=10_000,
        )

        # The DexScreener worker in this phase enriches Pump.fun Solana
        # launches. Other chain scanners can be added independently.
        tokens = [
            token for token in tokens
            if token.chain.lower() == "solana"
        ]

        if not tokens:
            return 0

        tokens.sort(
            key=lambda token: (
                token.meta.observed_at or token.meta.processed_at
            ),
            reverse=True,
        )

        count = min(self.batch_size, len(tokens))
        start = self._cursor % len(tokens)

        selected = [
            tokens[(start + index) % len(tokens)]
            for index in range(count)
        ]
        self._cursor = (start + count) % len(tokens)

        pairs = await self.ingestor.fetch_tokens(
            "solana",
            [token.mint for token in selected],
        )

        published = 0

        for token in selected:
            token_pairs = self._pairs_for_mint(
                pairs,
                token.mint,
            )
            if not token_pairs:
                continue

            best_pair = max(
                token_pairs,
                key=_liquidity,
            )

            token_payload = self._token_payload(
                token,
                token_pairs,
                best_pair,
            )

            fingerprint = _fingerprint(token_payload)

            if (
                self._last_fingerprint.get(token.mint)
                != fingerprint
            ):
                await publish_event(
                    event_type="token.updated",
                    entity_type="token",
                    entity_id=token.mint,
                    chain="solana",
                    payload=token_payload,
                    source="dexscreener",
                    source_id=(
                        f"dexscreener:{token.mint}:{fingerprint}"
                    ),
                    status="observed",
                )
                self._last_fingerprint[token.mint] = fingerprint
                published += 1

            # Also maintain canonical pool state for the most liquid pair.
            pair_address = best_pair.get("pairAddress")
            base_token = best_pair.get("baseToken") or {}
            quote_token = best_pair.get("quoteToken") or {}
            dex_id = best_pair.get("dexId")

            if (
                pair_address
                and base_token.get("address")
                and quote_token.get("address")
                and dex_id
            ):
                pool_payload = {
                    "token_mint": token.mint,
                    "dex_id": str(dex_id),
                    "base_token": str(base_token["address"]),
                    "quote_token": str(quote_token["address"]),
                    **{
                        key: value
                        for key, value in token_payload.items()
                        if key not in {"pool_ids", "primary_pool_id"}
                    },
                }
                pool_fingerprint = _fingerprint(pool_payload)

                if (
                    self._last_pool_fingerprint.get(str(pair_address))
                    != pool_fingerprint
                ):
                    await publish_event(
                        event_type="pool.updated",
                        entity_type="pool",
                        entity_id=str(pair_address),
                        chain="solana",
                        payload=pool_payload,
                        source="dexscreener",
                        source_id=(
                            f"dexscreener-pool:{pair_address}:"
                            f"{pool_fingerprint}"
                        ),
                        status="observed",
                    )
                    self._last_pool_fingerprint[
                        str(pair_address)
                    ] = pool_fingerprint

        logger.info(
            "DexScreener scan complete: requested=%d pairs=%d token_events=%d",
            len(selected),
            len(pairs),
            published,
        )
        return published

    async def run_forever(self) -> None:
        interval = max(
            5.0,
            float(self.settings.DEXSCREENER_POLL_INTERVAL_SECONDS),
        )

        logger.info(
            "DexScreener worker started; batch_size=%d poll_interval=%.1fs",
            self.batch_size,
            interval,
        )

        try:
            while True:
                try:
                    await self.run_once()
                except asyncio.CancelledError:
                    raise
                except Exception:
                    logger.exception(
                        "DexScreener market-data cycle failed"
                    )

                await asyncio.sleep(interval)
        finally:
            await self.close()

    async def close(self) -> None:
        await self.ingestor.close()
        await self.state.close()
