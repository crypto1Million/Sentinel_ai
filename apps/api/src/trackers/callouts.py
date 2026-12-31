"""Callouts from GMGN's read-only Callout OpenAPI."""

from __future__ import annotations

import time
import uuid

from config.settings import get_settings
from trackers import sources
from trackers.net import Cache, UpstreamError, request_json
from trackers.tokens import number

_cache = Cache(200)
CHAIN_FROM_GMGN = {value: key for key, value in sources.GMGN_CHAIN.items()}


async def _post(path: str, body: dict) -> dict:
    # GMGN needs a fresh timestamp and id on every request, and rejects IPv6.
    response = await request_json(
        "GMGN", "POST", f"{sources.GMGN_API_URL}{path}",
        params={"timestamp": int(time.time()), "client_id": str(uuid.uuid4())},
        headers={"X-APIKEY": get_settings().GMGN_API_KEY},
        json=body, ipv4_only=True, retries=0,  # retrying during a ban makes it longer
    )
    if response.get("code") != 0:
        raise UpstreamError(f"GMGN: {str(response.get('message') or response.get('error') or 'request failed')[:120]}")
    return response.get("data") or {}


def parse_record(record: dict) -> dict | None:
    chain = CHAIN_FROM_GMGN.get(record.get("chain", ""))
    wallet, token, ident = record.get("call_wallet"), record.get("call_token"), record.get("ulid")
    if not (chain and wallet and token and ident):
        return None
    return {
        "id": ident,
        "chain": chain,
        "wallet": wallet,
        "name": record.get("twitter_username") or f"{wallet[:4]}…{wallet[-4:]}",
        "token_address": token,
        "symbol": record.get("token_symbol") or token[:4],
        "image": record.get("token_logo"),
        "market_cap": number(record.get("call_mc")),  # at the time of the call
        "multiplier": number(record.get("multiplier")),
        "text": (record.get("call_thesis") or {}).get("source_content") or "",
        "at": record.get("create_time") or 0,  # already milliseconds
        "is_kol": bool(record.get("is_kol")),
        "url": f"https://gmgn.ai/{sources.GMGN_CHAIN[chain]}/token/{token}",
    }


async def _cached(key: tuple, ttl: float, path: str, body: dict, field: str) -> list[dict]:
    cached = _cache.get(key)
    if cached is None:
        data = await _post(path, body)
        cached = [call for record in data.get(field) or [] if (call := parse_record(record))]
        _cache.set(key, cached, ttl)
    return cached


async def callouts(chains: list[str], kol_only: bool, callers: list[dict]) -> dict:
    if not get_settings().GMGN_API_KEY:
        return {"configured": False, "feed": [], "mine": [], "errors": []}

    errors: list[str] = []
    feed: list[dict] = []
    mine: list[dict] = []
    wanted = [sources.GMGN_CHAIN[c] for c in (chains or sources.GMGN_CHAIN)]
    try:
        body = {"chains": wanted, "limit": 40, **({"only_kol": True} if kol_only else {})}
        feed = await _cached(("global", tuple(wanted), kol_only), 20, "/v1/callout/global", body, "list")
    except UpstreamError as exc:
        errors.append(str(exc))

    for caller in callers:
        chain = sources.GMGN_CHAIN[caller["chain"]]
        try:
            mine += await _cached(("record", chain, caller["address"]), 60, "/v1/callout/get_record",
                                  {"chain": chain, "call_wallet": caller["address"], "limit": 10}, "call_out_records")
        except UpstreamError as exc:
            errors.append(str(exc))
            break  # the same problem would repeat for every caller

    return {"configured": True, "feed": feed, "mine": sorted(mine, key=lambda c: -c["at"]), "errors": errors}
