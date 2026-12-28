"""Launchpad directory used by registry.py and the /launchpads routes.

These types are separate from the attribution models in launchpads/models.py.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from chains.models import Chain


class LaunchpadType(str, Enum):
    BONDING_CURVE = "bonding_curve"
    TOKEN_LAUNCH = "token_launch"
    FAIR_LAUNCH = "fair_launch"
    AUCTION = "auction"
    LIQUIDITY_LAUNCH = "liquidity_launch"
    AGENT_TOKEN = "agent_token"
    DAO_LAUNCH = "dao_launch"


class DiscoveryMethod(str, Enum):
    ONCHAIN_PROGRAM = "onchain_program"
    ONCHAIN_CONTRACT = "onchain_contract"
    INDEXER = "indexer"
    API = "api"
    WEBHOOK = "webhook"
    MANUAL = "manual"


@dataclass(frozen=True)
class LaunchpadConfig:
    slug: str
    name: str
    chain: Chain
    launchpad_type: LaunchpadType
    website: str
    discovery_method: DiscoveryMethod
    active: bool = True
    program_ids: tuple[str, ...] = ()
    contract_addresses: tuple[str, ...] = ()
    notes: str = ""


class LaunchpadService:
    # registry imports the types above, so it is imported inside the methods.

    def list(self, chain: Chain | None = None) -> list[LaunchpadConfig]:
        from launchpads.registry import get_launchpads

        return get_launchpads(chain=chain, active_only=True)

    def resolve(self, chain: Chain, slug: str) -> LaunchpadConfig:
        from launchpads.registry import get_launchpad

        return get_launchpad(chain=chain, slug=slug)

    def serialize(self, launchpad: LaunchpadConfig) -> dict:
        return {
            "slug": launchpad.slug,
            "name": launchpad.name,
            "chain": launchpad.chain.value,
            "type": launchpad.launchpad_type.value,
            "website": launchpad.website,
            "discovery_method": launchpad.discovery_method.value,
            "active": launchpad.active,
            "program_ids": list(launchpad.program_ids),
            "contract_addresses": list(launchpad.contract_addresses),
            "notes": launchpad.notes,
        }
