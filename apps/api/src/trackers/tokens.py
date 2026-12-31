"""Token name, logo, price and market cap from DexScreener (no key needed)."""

from __future__ import annotations

from typing import Any

from trackers import sources
from trackers.net import Cache, UpstreamError, request_json

_cache = Cache(5000)
TTL = 30


def key_of(chain: str, address: str) -> str:
    # EVM addresses ignore case; Solana addresses do not.
    return address if chain == "solana" else address.lower()


def number(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _info(pair: dict) -> dict:
    token = pair.get("baseToken") or {}
    return {
        "symbol": token.get("symbol"),
        "name": token.get("name"),
        "image": (pair.get("info") or {}).get("imageUrl"),
        "price_usd": number(pair.get("priceUsd")),
        "market_cap": number(pair.get("marketCap")) or number(pair.get("fdv")),
    }


async def lookup(chain: str, addresses: list[str]) -> dict[str, dict]:
    """Returns metadata keyed by key_of(). Tokens with no DEX pair are left out."""
    wanted = list(dict.fromkeys(key_of(chain, a) for a in addresses))
    missing = [a for a in wanted if _cache.get((chain, a)) is None]

    for start in range(0, len(missing), 30):  # DexScreener accepts 30 per request
        batch = missing[start:start + 30]
        url = f"{sources.dexscreener_url()}/tokens/v1/{sources.DEXSCREENER_CHAIN[chain]}/{','.join(batch)}"
        try:
            body = await request_json("DexScreener", "GET", url)
        except UpstreamError:
            continue  # prices are extra detail; trades still show without them
        pairs = body if isinstance(body, list) else (body.get("pairs") or [])
        best: dict[str, tuple[float, dict]] = {}
        for pair in pairs:
            address = key_of(chain, (pair.get("baseToken") or {}).get("address") or "")
            liquidity = number((pair.get("liquidity") or {}).get("usd")) or 0.0
            if address in batch and (address not in best or liquidity > best[address][0]):
                best[address] = (liquidity, pair)
        for address in batch:
            _cache.set((chain, address), _info(best[address][1]) if address in best else {}, TTL)

    return {a: info for a in wanted if (info := _cache.get((chain, a)))}


async def native_usd(chain: str) -> float | None:
    """Dollar price of the chain's own coin."""
    if chain == "solana":
        source, address = "solana", sources.SOL_MINT
    elif chain == "bnb":
        source, address = "bnb", sources.EVM_WRAPPED["bnb"]
    else:  # Base and Robinhood Chain also use ETH
        source, address = "ethereum", sources.EVM_WRAPPED["ethereum"]
    info = (await lookup(source, [address])).get(key_of(source, address))
    return info.get("price_usd") if info else None
