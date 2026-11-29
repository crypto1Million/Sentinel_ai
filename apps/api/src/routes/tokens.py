from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum

from fastapi import APIRouter, HTTPException, Query

from chains.base_client import BaseClient
from chains.evm.client import EVMClient
from chains.models import Chain
from chains.registry import get_chain_config
from services.base_token_ingestion import BaseTokenIngestion
from services.base_dex import BaseDexDiscovery
from services.base_holder_intelligence import BaseHolderIntelligence
from services.base_rug_radar import BaseRugRadar
from state.service import StateService

router = APIRouter()


class ChainQuery(str, Enum):
    SOLANA = "solana"
    BASE = "base"
    ETHEREUM = "ethereum"
    BNB = "bnb"
    ROBINHOOD = "robinhood"
    ELYSIUM = "elysium"


base_client = BaseClient()
base_ingestion = BaseTokenIngestion(base_client)
base_dex = BaseDexDiscovery(base_client)
base_holders = BaseHolderIntelligence(base_client)
base_rug = BaseRugRadar(base_client)

# Reuse one process-local Redis state client instead of creating one
# connection pool for every snapshot request.
canonical_state = StateService()


def get_elysium_client() -> EVMClient:
    config = get_chain_config(Chain.ELYSIUM)
    return EVMClient(config)


async def _build_token_snapshot(
    *,
    chain: ChainQuery,
    limit: int,
    offset: int,
) -> dict:
    try:
        records = await canonical_state.list_tokens(
            chain=chain.value,
            max_items=10_000,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Canonical token state is temporarily unavailable.",
        ) from exc

    records.sort(
        key=lambda token: (
            token.meta.observed_at or token.meta.processed_at
        ),
        reverse=True,
    )

    total_scanned = len(records)
    page = records[offset:offset + limit]

    return {
        "status": "success",
        "chain": chain.value,
        "count": len(page),
        "total_scanned": total_scanned,
        "limit": limit,
        "offset": offset,
        "truncated": total_scanned >= 10_000,
        "as_of": datetime.now(timezone.utc).isoformat(),
        "tokens": [
            token.model_dump(mode="json")
            for token in page
        ],
    }


@router.get("/snapshot")
async def get_token_snapshot(
    chain: ChainQuery = Query(ChainQuery.SOLANA),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0, le=100_000),
):
    """Return a paginated snapshot of current canonical token state."""
    return await _build_token_snapshot(
        chain=chain,
        limit=limit,
        offset=offset,
    )


@router.get("/")
async def get_tokens(
    chain: ChainQuery = Query(ChainQuery.SOLANA),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0, le=100_000),
):
    # Preserve the existing /tokens endpoint, but now return actual state.
    return await _build_token_snapshot(
        chain=chain,
        limit=limit,
        offset=offset,
    )


@router.get("/{address}")
async def get_token(
    address: str,
    chain: ChainQuery = Query(ChainQuery.SOLANA),
):
    if chain == ChainQuery.SOLANA:
        token = await canonical_state.get_token(
            chain.value,
            address,
        )
        if token is None:
            raise HTTPException(
                status_code=404,
                detail="Token not found in canonical state.",
            )
        return token.model_dump(mode="json")

    if chain == ChainQuery.ELYSIUM:
        try:
            return get_elysium_client().token_metadata(address)
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail="Unable to fetch Elysium token metadata.",
            ) from exc

    try:
        return base_ingestion.ingest(address)
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="Unable to fetch token metadata.",
        ) from exc


@router.get("/{address}/holders")
async def get_holders(
    address: str,
    chain: ChainQuery = Query(ChainQuery.SOLANA),
):
    if chain == ChainQuery.SOLANA:
        # Holder indexing is not implemented by this ingestion path yet.
        return {
            "chain": "solana",
            "mint": address,
            "holders": [],
            "status": "indexer_pending",
        }

    if chain == ChainQuery.ELYSIUM:
        raise HTTPException(
            status_code=501,
            detail="Elysium holder indexing is not implemented yet.",
        )

    try:
        return base_holders.analyze(address)
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="Unable to analyze token holders.",
        ) from exc


@router.get("/{address}/rug-analysis")
async def rug_analysis(
    address: str,
    chain: ChainQuery = Query(ChainQuery.SOLANA),
):
    if chain == ChainQuery.SOLANA:
        raise HTTPException(
            status_code=501,
            detail="Solana holder-distribution and rug analysis are not connected to this route yet.",
        )

    if chain == ChainQuery.ELYSIUM:
        raise HTTPException(
            status_code=501,
            detail=(
                "Elysium Rug Radar requires EVM holder, "
                "liquidity and contract-risk ingestion."
            ),
        )

    try:
        pools = base_dex.discover(address)
        holders = base_holders.analyze(address)
        return base_rug.analyze(
            address,
            top10_percent=holders["top10_percent"],
            pool_count=len(pools),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="Unable to calculate token rug analysis.",
        ) from exc