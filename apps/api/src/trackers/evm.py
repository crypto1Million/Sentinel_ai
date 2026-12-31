"""Balances on the EVM chains through RPC, and swap history through Alchemy."""

from __future__ import annotations

import asyncio
import time
from datetime import datetime
from typing import Any

from trackers import sources
from trackers.net import Cache, UpstreamError, rpc

_transfers = Cache(500)
_receipts = Cache(2000)
_balances = Cache(1000)

# Emitted by wrapped-native contracts when a router turns WETH/WBNB back into the coin.
WITHDRAWAL_TOPIC = "0x7fcf532c15f0a6db0bd6d0e038bea71d30d808c7d98cb3bf7268a95bf5081b65"
DUST = 0.00001


async def _call(chain: str, method: str, params: list[Any]) -> Any:
    return await rpc(f"{chain} RPC", sources.evm_rpc(chain), method, params)


async def balance(chain: str, address: str) -> float:
    cached = _balances.get((chain, address))
    if cached is None:
        cached = int(await _call(chain, "eth_getBalance", [address, "latest"]), 16) / 1e18
        _balances.set((chain, address), cached, 15)
    return cached


async def transfers(chain: str, address: str) -> list[dict]:
    """Latest transfers in and out of a wallet.

    Alchemy charges per call, so it is only asked again when the wallet's
    transaction count changes (checked on the free RPC) or every 10 minutes.
    """
    url = sources.alchemy_url(chain)
    if not url:
        return []
    now = time.monotonic()
    nonce = await _call(chain, "eth_getTransactionCount", [address, "latest"])
    entry = _transfers.get((chain, address))
    if entry:
        changed = entry["nonce"] != nonce
        catching_up = now - entry["changed_at"] < 60 and now - entry["fetched_at"] > 15  # indexer lag
        if not changed and not catching_up and now - entry["fetched_at"] < 600:
            return entry["data"]

    base = {"fromBlock": "0x0", "toBlock": "latest", "category": ["external", "erc20"], "order": "desc", "maxCount": "0x32", "withMetadata": True}
    sent, received = await asyncio.gather(
        rpc("Alchemy", url, "alchemy_getAssetTransfers", [{**base, "fromAddress": address, "excludeZeroValue": False}]),
        rpc("Alchemy", url, "alchemy_getAssetTransfers", [{**base, "toAddress": address, "excludeZeroValue": True}]),
    )
    data = list({t.get("uniqueId") or f"{t['hash']}:{i}": t for i, t in enumerate(sent["transfers"] + received["transfers"])}.values())
    changed_at = now if entry and entry["nonce"] != nonce else (entry["changed_at"] if entry else 0.0)
    _transfers.set((chain, address), {"nonce": nonce, "data": data, "fetched_at": now, "changed_at": changed_at}, 3600)
    return data


def _time_ms(transfer: dict) -> int:
    stamp = (transfer.get("metadata") or {}).get("blockTimestamp")
    return int(datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp() * 1000) if stamp else 0


def _amount(transfer: dict) -> float:
    if transfer.get("value") is not None:
        return float(transfer["value"])
    raw = transfer.get("rawContract") or {}
    if raw.get("value") and raw.get("decimal"):
        return int(raw["value"], 16) / 10 ** int(raw["decimal"], 16)
    return 0.0


def _kind(chain: str, contract: str, symbol: str) -> str:
    """'wrapped', 'stable' or 'token'."""
    if chain == "robinhood":
        if symbol in sources.ROBINHOOD_WRAPPED_SYMBOLS:
            return "wrapped"
        return "stable" if symbol in sources.ROBINHOOD_STABLE_SYMBOLS else "token"
    if contract == sources.EVM_WRAPPED.get(chain):
        return "wrapped"
    return "stable" if contract in sources.EVM_STABLES.get(chain, set()) else "token"


def parse_swaps(chain: str, items: list[dict], wallet: str) -> list[dict]:
    """Groups transfers by transaction and works out what was bought or sold.

    A token that left the wallet with no visible payment is marked `check_receipt`:
    the payment may have arrived as the chain's coin, which transfers do not show.
    """
    me = wallet.lower()
    by_hash: dict[str, list[dict]] = {}
    for item in items:
        by_hash.setdefault(item["hash"], []).append(item)

    swaps = []
    for tx_hash, group in by_hash.items():
        native = usd = 0.0
        called: str | None = None  # contract the wallet sent this transaction to
        tokens: dict[str, dict] = {}
        for t in group:
            sign = -1 if (t.get("from") or "").lower() == me else 1
            amount = _amount(t)
            if t.get("category") == "external":
                native += sign * amount
                if sign < 0:
                    called = (t.get("to") or "").lower()
                continue
            raw = t.get("rawContract") or {}
            contract = (raw.get("address") or "").lower()
            symbol = t.get("asset") or ""
            kind = _kind(chain, contract, symbol)
            if kind == "wrapped":
                native += sign * amount
            elif kind == "stable":
                usd += sign * amount
            else:
                token = tokens.setdefault(contract, {"delta": 0.0, "symbol": symbol, "decimals": int(raw.get("decimal") or "0x12", 16)})
                token["delta"] += sign * amount

        changed = {c: t for c, t in tokens.items() if t["delta"]}
        for contract, token in changed.items():
            buy = token["delta"] > 0
            paid_native = native < -DUST if buy else native > DUST
            paid_usd = usd < -0.01 if buy else usd > 0.01
            swapped = any((o["delta"] > 0) != buy for o in changed.values())
            check_receipt = False
            if not (paid_native or paid_usd or swapped):
                if buy or called is None or called == contract:
                    continue  # airdrop or plain transfer
                check_receipt = True
            single = len(changed) == 1
            swaps.append({
                "token": contract,
                "symbol": token["symbol"],
                "decimals": token["decimals"],
                "side": "buy" if buy else "sell",
                "token_amount": abs(token["delta"]),
                "native_amount": abs(native) if single and paid_native else None,
                "usd_amount": abs(usd) if single and paid_usd and not paid_native else None,
                "check_receipt": check_receipt,
                "hash": tx_hash,
                "at": _time_ms(group[0]),
            })
    return swaps


async def _coin_received(chain: str, tx_hash: str) -> float:
    receipt = _receipts.get((chain, tx_hash))
    if receipt is None:
        receipt = await _call(chain, "eth_getTransactionReceipt", [tx_hash])
        if receipt:
            _receipts.set((chain, tx_hash), receipt)
    logs = (receipt or {}).get("logs") or []
    return sum(int(log["data"], 16) for log in logs if (log.get("topics") or [""])[0] == WITHDRAWAL_TOPIC) / 1e18


async def wallet_swaps(chain: str, address: str, deadline: float) -> tuple[list[dict], int | None, bool]:
    items = await transfers(chain, address)
    last_active = max((_time_ms(t) for t in items), default=0) or None
    swaps, incomplete = [], False
    for swap in sorted(parse_swaps(chain, items, address), key=lambda s: -s["at"]):
        if swap.pop("check_receipt"):
            if time.monotonic() > deadline:
                incomplete = True
                continue
            try:
                coin = await _coin_received(chain, swap["hash"])
            except UpstreamError:
                incomplete = True
                continue
            if coin <= DUST:
                continue  # the token was moved or deposited, not sold
            swap["native_amount"] = coin
        swaps.append(swap)
    return swaps, last_active, incomplete


async def token_balance(chain: str, token: str, owner: str, decimals: int) -> float:
    data = "0x70a08231" + owner.lower().removeprefix("0x").rjust(64, "0")  # balanceOf(owner)
    result = await _call(chain, "eth_call", [{"to": token, "data": data}, "latest"])
    return int(result, 16) / 10 ** decimals if result and result != "0x" else 0.0
