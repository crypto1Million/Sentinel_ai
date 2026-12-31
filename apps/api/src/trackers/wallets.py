"""Combines chain data with token metadata for the wallet side of the page."""

from __future__ import annotations

import asyncio
import time

from trackers import evm, solana, sources, tokens
from trackers.net import UpstreamError

SOLANA_HISTORY = 12   # transactions read per wallet for the trade feed
POSITION_HISTORY = 30  # longer look-back for your own positions
BUDGET_SECONDS = 15


def _error(wallet: dict, message: str) -> dict:
    return {"chain": wallet["chain"], "address": wallet["address"], "message": message}


async def summaries(wallets: list[dict]) -> dict:
    """Balance and last activity for each wallet."""
    errors: list[dict] = []
    sol = [w["address"] for w in wallets if w["chain"] == "solana"]
    sol_balances: dict[str, float] = {}
    if sol:
        try:
            sol_balances = await solana.balances(sol)
        except UpstreamError as exc:
            errors += [_error(w, str(exc)) for w in wallets if w["chain"] == "solana"]

    gate = asyncio.Semaphore(4)

    async def one(wallet: dict) -> dict:
        chain, address = wallet["chain"], wallet["address"]
        balance = last_active = None
        async with gate:
            try:
                if chain == "solana":
                    balance = sol_balances.get(address)
                    entries = await solana.signatures(address, SOLANA_HISTORY)
                    last_active = next((e["blockTime"] * 1000 for e in entries if e.get("blockTime")), None)
                else:
                    balance = await evm.balance(chain, address)
                    items = await evm.transfers(chain, address)
                    last_active = max((evm._time_ms(t) for t in items), default=0) or None
            except UpstreamError as exc:
                errors.append(_error(wallet, str(exc)))
        return {"chain": chain, "address": address, "balance": balance, "last_active": last_active}

    rows = await asyncio.gather(*(one(w) for w in wallets))
    return {"wallets": rows, "errors": errors}


async def _swaps(wallet: dict, limit: int, deadline: float) -> tuple[list[dict], bool, dict | None]:
    try:
        if wallet["chain"] == "solana":
            swaps, _, incomplete = await solana.wallet_swaps(wallet["address"], limit, deadline)
        else:
            swaps, _, incomplete = await evm.wallet_swaps(wallet["chain"], wallet["address"], deadline)
        return swaps, incomplete, None
    except UpstreamError as exc:
        return [], False, _error(wallet, str(exc))


async def trades(wallets: list[dict]) -> dict:
    deadline = time.monotonic() + BUDGET_SECONDS
    results = await asyncio.gather(*(_swaps(w, SOLANA_HISTORY, deadline) for w in wallets))

    rows = [(wallet, swap) for wallet, (swaps, _, _) in zip(wallets, results) for swap in swaps]
    rows.sort(key=lambda row: -row[1]["at"])
    rows = rows[:100]

    chains = {w["chain"] for w, _ in rows}
    meta = {c: await tokens.lookup(c, [s["token"] for w, s in rows if w["chain"] == c]) for c in chains}
    prices = {c: await tokens.native_usd(c) for c in chains}

    out = []
    for wallet, swap in rows:
        chain = wallet["chain"]
        info = meta[chain].get(tokens.key_of(chain, swap["token"]), {})
        native = swap["native_amount"]
        if native is None and swap.get("usd_amount") and prices[chain]:
            native = swap["usd_amount"] / prices[chain]
        out.append({
            "id": f"{chain}:{swap['hash']}:{wallet['address']}:{swap['token']}",
            "chain": chain,
            "wallet": wallet["address"],
            "side": swap["side"],
            "token_address": swap["token"],
            "symbol": info.get("symbol") or swap.get("symbol") or swap["token"][:4],
            "name": info.get("name"),
            "image": info.get("image"),
            "token_amount": swap["token_amount"],
            "native_amount": native,
            "market_cap": info.get("market_cap"),  # today's value, not at trade time
            "at": swap["at"],
            "tx_url": sources.EXPLORER_TX[chain] + swap["hash"],
        })
    return {
        "trades": out,
        "errors": [error for _, _, error in results if error],
        "incomplete": any(incomplete for _, incomplete, _ in results),
        "history_available": {c: c == "solana" or sources.alchemy_url(c) is not None for c in ("solana", *sources.EVM_CHAINS)},
    }


def position_from(swaps: list[dict], balance: float, price_native: float | None) -> dict | None:
    """PnL for the tokens bought within the recent trades we can see."""
    bought = sum(s["token_amount"] for s in swaps if s["side"] == "buy")
    sold = sum(s["token_amount"] for s in swaps if s["side"] == "sell")
    spent = sum(s["native_amount"] for s in swaps if s["side"] == "buy")
    received = sum(s["native_amount"] for s in swaps if s["side"] == "sell")
    if bought <= 0 or spent <= 0:
        return None
    if sold > bought:  # part of what was sold was bought before our window
        received *= bought / sold
    held = min(balance, max(bought - sold, 0.0))
    closed = balance <= bought * 0.001
    if not closed and price_native is None:
        return None
    value = 0.0 if closed else balance * price_native
    pnl = (received + held * (price_native or 0.0) - spent) / spent * 100
    return {"pnl_percent": round(pnl, 1), "value": value, "closed": closed}


async def positions(wallet: dict) -> dict:
    chain, address = wallet["chain"], wallet["address"]
    deadline = time.monotonic() + BUDGET_SECONDS
    swaps, incomplete, error = await _swaps(wallet, POSITION_HISTORY, deadline)
    if error:
        return {"positions": [], "errors": [error], "incomplete": False}

    native_price = await tokens.native_usd(chain)
    grouped: dict[str, list[dict]] = {}
    for swap in sorted(swaps, key=lambda s: -s["at"]):
        if swap["native_amount"] is None and swap.get("usd_amount") and native_price:
            swap = {**swap, "native_amount": swap["usd_amount"] / native_price}
        grouped.setdefault(swap["token"], []).append(swap)

    recent = list(grouped.items())[:10]
    meta = await tokens.lookup(chain, [token for token, _ in recent])
    out, errors = [], []
    for token, group in recent:
        if any(s["native_amount"] is None for s in group):
            continue  # cost unknown, so no PnL rather than a wrong one
        info = meta.get(tokens.key_of(chain, token), {})
        try:
            if chain == "solana":
                balance = await solana.token_balance(address, token)
            else:
                balance = await evm.token_balance(chain, token, address, group[0]["decimals"])
        except UpstreamError as exc:
            errors.append(_error(wallet, str(exc)))
            continue
        price = info["price_usd"] / native_price if info.get("price_usd") and native_price else None
        position = position_from(group, balance, price)
        if position:
            out.append({
                "id": f"{chain}:{token}",
                "chain": chain,
                "token_address": token,
                "symbol": info.get("symbol") or group[0].get("symbol") or token[:4],
                "opened_at": min(s["at"] for s in group),
                **position,
            })
    return {"positions": out, "errors": errors, "incomplete": incomplete}
