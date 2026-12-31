"""REST routes for the Trackers page.

They are not behind a login, so keep them private until you add one: anyone who
can reach them spends your provider quota.
"""

from __future__ import annotations

import re
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator, model_validator

from config.settings import get_settings
from trackers import callouts, social, sources, wallets

router = APIRouter()

SOLANA_ADDRESS = re.compile(r"^[1-9A-HJ-NP-Za-km-z]{32,44}$")
EVM_ADDRESS = re.compile(r"^0x[0-9a-fA-F]{40}$")
HANDLE = re.compile(r"^[A-Za-z0-9_]{1,15}$")

Chain = Literal["solana", "base", "ethereum", "bnb", "robinhood"]


class Wallet(BaseModel):
    chain: Chain
    address: str

    @model_validator(mode="after")
    def address_matches_chain(self) -> "Wallet":
        pattern = SOLANA_ADDRESS if self.chain == "solana" else EVM_ADDRESS
        if not pattern.fullmatch(self.address):
            raise ValueError(f"not a {self.chain} address")
        return self


class Wallets(BaseModel):
    wallets: list[Wallet] = Field(max_length=30)


class Handles(BaseModel):
    handles: list[str] = Field(max_length=50)

    @field_validator("handles")
    @classmethod
    def valid_handles(cls, value: list[str]) -> list[str]:
        if not all(HANDLE.fullmatch(h) for h in value):
            raise ValueError("invalid X handle")
        return value


class CalloutRequest(BaseModel):
    chains: list[Chain] = Field(default_factory=list, max_length=5)
    kol_only: bool = False
    callers: list[Wallet] = Field(default_factory=list, max_length=10)


@router.get("/status")
async def status() -> dict:
    """Which data sources are set up. Never returns keys or URLs."""
    settings = get_settings()
    return {
        "solana_rpc": sources.solana_rpc()[1],
        "evm_history": bool(settings.ALCHEMY_API_KEY),
        "x_posts": bool(settings.X_BEARER_TOKEN),
        "callouts": bool(settings.GMGN_API_KEY),
    }


@router.post("/wallets")
async def wallet_summaries(body: Wallets) -> dict:
    return await wallets.summaries([w.model_dump() for w in body.wallets])


@router.post("/trades")
async def wallet_trades(body: Wallets) -> dict:
    return await wallets.trades([w.model_dump() for w in body.wallets])


@router.post("/positions")
async def wallet_positions(body: Wallet) -> dict:
    return await wallets.positions(body.model_dump())


@router.post("/posts")
async def posts(body: Handles) -> dict:
    return await social.recent_posts(body.handles)


@router.post("/callouts")
async def callout_feed(body: CalloutRequest) -> dict:
    return await callouts.callouts(list(body.chains), body.kol_only, [c.model_dump() for c in body.callers])
