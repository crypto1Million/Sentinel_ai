"""Solana balances and swaps, using standard RPC calls only."""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict
from typing import Any

from trackers import sources
from trackers.net import Cache, UpstreamError, rpc

_signatures = Cache(500)
_transactions = Cache(4000)  # a confirmed transaction never changes

# Token account rent is about 0.00204 SOL, so smaller moves are not a payment.
DUST_SOL = 0.0025


async def _call(method: str, params: list[Any]) -> Any:
    return await rpc("Solana RPC", sources.solana_rpc()[0], method, params)


async def balances(addresses: list[str]) -> dict[str, float]:
    result = await _call("getMultipleAccounts", [addresses, {"commitment": "confirmed", "encoding": "base64", "dataSlice": {"offset": 0, "length": 0}}])
    return {address: (account or {}).get("lamports", 0) / 1e9 for address, account in zip(addresses, result["value"])}


async def signatures(address: str, limit: int) -> list[dict]:
    cached = _signatures.get((address, limit))
    if cached is None:
        cached = await _call("getSignaturesForAddress", [address, {"limit": limit, "commitment": "confirmed"}])
        _signatures.set((address, limit), cached, 10)
    return cached


async def transaction(signature: str) -> dict | None:
    cached = _transactions.get(signature)
    if cached is None:
        cached = await _call("getTransaction", [signature, {"encoding": "jsonParsed", "maxSupportedTransactionVersion": 0, "commitment": "confirmed"}])
        if cached:
            _transactions.set(signature, cached)
    return cached


def parse_swaps(tx: dict, owner: str) -> list[dict]:
    """Works out what `owner` bought or sold from the balance changes in a transaction."""
    meta = tx.get("meta") or {}
    if meta.get("err") is not None:
        return []

    keys = [k["pubkey"] if isinstance(k, dict) else k for k in tx["transaction"]["message"]["accountKeys"]]
    lamports = 0
    if owner in keys:
        i = keys.index(owner)
        lamports = meta["postBalances"][i] - meta["preBalances"][i]
        if i == 0:  # the first key pays the network fee; the fee is not part of the price
            lamports += meta.get("fee", 0)

    deltas: dict[str, float] = defaultdict(float)
    for sign, rows in ((-1, meta.get("preTokenBalances")), (1, meta.get("postTokenBalances"))):
        for row in rows or []:
            if row.get("owner") == owner:
                amount = row["uiTokenAmount"]
                deltas[row["mint"]] += sign * int(amount["amount"]) / 10 ** amount["decimals"]

    native = lamports / 1e9 + deltas.pop(sources.SOL_MINT, 0.0)
    usd = sum(deltas.pop(mint, 0.0) for mint in sources.SOLANA_STABLES)
    changed = {mint: delta for mint, delta in deltas.items() if delta}

    swaps = []
    for mint, delta in changed.items():
        buy = delta > 0
        paid_native = native < -DUST_SOL if buy else native > DUST_SOL
        paid_usd = usd < -0.01 if buy else usd > 0.01
        swapped = any((other > 0) != buy for other in changed.values())
        if not (paid_native or paid_usd or swapped):
            continue  # a plain transfer or airdrop
        single = len(changed) == 1
        swaps.append({
            "token": mint,
            "side": "buy" if buy else "sell",
            "token_amount": abs(delta),
            "native_amount": abs(native) if single and paid_native else None,
            "usd_amount": abs(usd) if single and paid_usd and not paid_native else None,
        })
    return swaps


async def wallet_swaps(address: str, limit: int, deadline: float) -> tuple[list[dict], int | None, bool]:
    """Returns (swaps, last_active_ms, incomplete)."""
    entries = await signatures(address, limit)
    last_active = next((e["blockTime"] * 1000 for e in entries if e.get("blockTime")), None)
    gate = asyncio.Semaphore(3)  # public RPC limits bursts
    skipped = 0

    async def load(entry: dict) -> list[dict]:
        nonlocal skipped
        if entry.get("err") is not None:
            return []
        async with gate:
            signature = entry["signature"]
            if _transactions.get(signature) is None and time.monotonic() > deadline:
                skipped += 1  # picked up on the next refresh
                return []
            try:
                tx = await transaction(signature)
            except UpstreamError:
                skipped += 1
                return []
        if not tx:
            return []
        at = (tx.get("blockTime") or entry.get("blockTime") or 0) * 1000
        return [{**swap, "hash": signature, "at": at} for swap in parse_swaps(tx, address)]

    found = await asyncio.gather(*(load(e) for e in entries))
    return [swap for group in found for swap in group], last_active, skipped > 0


async def token_balance(owner: str, mint: str) -> float:
    result = await _call("getTokenAccountsByOwner", [owner, {"mint": mint}, {"encoding": "jsonParsed", "commitment": "confirmed"}])
    return sum(float(a["account"]["data"]["parsed"]["info"]["tokenAmount"].get("uiAmount") or 0) for a in result["value"])
