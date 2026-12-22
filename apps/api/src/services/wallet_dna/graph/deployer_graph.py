"""Typed deployer/funding graph built on NetworkX MultiDiGraph.

The old file contained instance assignments at module scope. This replacement
moves graph state into DeployerGraph and exposes explicit mutation/query APIs.
"""
from __future__ import annotations

import logging
import time
import uuid
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple, Union

import networkx as nx

from .deployer_models import (
    BundleEdge, DeploymentEdge, EdgeType, FundingEdge, GraphEdge,
    InteractionEdge, TokenNode, TransferEdge, WalletNode,
)
from .graph_cache import GraphCache
from .graph_indexes import GraphIndexes
from .graph_runtime import GraphRuntime
from .graph_storage import GraphStorage

logger = logging.getLogger(__name__)


class GraphBackend:
    """Backend selector. NetworkX is the supported canonical representation."""

    def __init__(self, backend: str = "networkx", directed: bool = True) -> None:
        requested = (backend or "networkx").lower()
        if requested not in {"networkx", "rustworkx"}:
            raise ValueError(f"Unsupported graph backend: {requested}")
        if requested == "rustworkx":
            logger.warning("Rustworkx was requested; using NetworkX as canonical backend.")
        self.backend = "networkx"
        self.directed = directed
        self.graph: Union[nx.MultiDiGraph, nx.MultiGraph] = nx.MultiDiGraph() if directed else nx.MultiGraph()

    @property
    def is_networkx(self) -> bool: return True

    @property
    def is_rustworkx(self) -> bool: return False


class WorkerJob(str, Enum):
    BUILD_GRAPH = "build_graph"
    REFRESH_GRAPH = "refresh_graph"
    CALCULATE_STATISTICS = "calculate_statistics"
    EXPORT_GRAPH = "export_graph"


@dataclass(slots=True)
class GraphConfig:
    backend: str = "networkx"
    directed: bool = True
    max_nodes: int = 5_000_000
    max_edges: int = 50_000_000


@dataclass(slots=True)
class CacheConfig:
    enabled: bool = True
    ttl_seconds: int = 300
    max_entries: int = 10_000


@dataclass(slots=True)
class WorkerConfig:
    enabled: bool = False
    workers: int = 1
    queue_size: int = 1_000


@dataclass(slots=True)
class DeployerGraphConfig:
    graph: GraphConfig = field(default_factory=GraphConfig)
    cache: CacheConfig = field(default_factory=CacheConfig)
    worker: WorkerConfig = field(default_factory=WorkerConfig)
    log_directory: Path = Path("logs")


@dataclass(slots=True)
class GraphDependencies:
    wallet_db: Any = None
    token_db: Any = None
    cache_manager: Any = None
    event_bus: Any = None


class DeployerGraph:
    """Tracks wallet, token, funding, deployment, transfer and bundle edges."""

    def __init__(
        self,
        config: Optional[DeployerGraphConfig] = None,
        backend: Optional[str] = None,
        storage: Optional[GraphStorage] = None,
        indexes: Optional[GraphIndexes] = None,
        cache: Optional[GraphCache] = None,
        runtime: Optional[GraphRuntime] = None,
        dependencies: Optional[GraphDependencies] = None,
        **_: Any,
    ) -> None:
        self.config = config or DeployerGraphConfig()
        self.dependencies = dependencies or GraphDependencies()
        self.backend = GraphBackend(backend or self.config.graph.backend, self.config.graph.directed)
        self.graph = self.backend.graph
        self.storage = storage or GraphStorage()
        self.indexes = indexes or GraphIndexes()
        self.cache = cache or GraphCache(
            ttl=self.config.cache.ttl_seconds,
            max_size=self.config.cache.max_entries,
        )
        self.runtime = runtime or GraphRuntime(graph=self, cache=self.cache, storage=self.storage)
        self.logger = logging.getLogger(self.__class__.__name__)
        self.wallet_nodes: Dict[str, WalletNode] = self.storage.wallets
        self.token_nodes: Dict[str, TokenNode] = self.storage.tokens
        self.node_registry: Dict[str, Union[WalletNode, TokenNode]] = self.storage.node_registry
        self.edge_registry: Dict[str, GraphEdge] = {}
        self.funding_edges: Dict[str, FundingEdge] = {}
        self.deployment_edges: Dict[str, DeploymentEdge] = {}
        self.transfer_edges: Dict[str, TransferEdge] = {}
        self.bundle_edges: Dict[str, BundleEdge] = {}
        self.interaction_edges: Dict[str, InteractionEdge] = {}
        self.outgoing_edges: Dict[str, Set[str]] = {}
        self.incoming_edges: Dict[str, Set[str]] = {}
        self.edge_lookup: Dict[Tuple[str, str], Set[str]] = {}
        self.created_at = time.time()
        self.last_updated = self.created_at

    @staticmethod
    def wallet_key(address: str) -> str: return f"wallet:{address}"
    @staticmethod
    def token_key(mint: str) -> str: return f"token:{mint}"

    def add_wallet(self, wallet: WalletNode) -> WalletNode:
        self.storage.add_wallet(wallet)
        key = self.wallet_key(wallet.address)
        self.graph.add_node(key, node_type="wallet", address=wallet.address, data=wallet)
        self.indexes.register_wallet(wallet)
        self._touch()
        self.runtime.increment_nodes_processed()
        return wallet

    def add_token(self, token: TokenNode) -> TokenNode:
        self.storage.add_token(token)
        key = self.token_key(token.mint)
        self.graph.add_node(key, node_type="token", mint=token.mint, data=token)
        self.indexes.register_token(token)
        self._touch()
        self.runtime.increment_nodes_processed()
        return token

    def get_wallet(self, address: str) -> Optional[WalletNode]: return self.storage.get_wallet(address)
    def get_token(self, mint: str) -> Optional[TokenNode]: return self.storage.get_token(mint)

    def get_node(self, key: str) -> Optional[Union[WalletNode, TokenNode]]:
        if key.startswith("wallet:"): key = key[7:]
        elif key.startswith("token:"): key = key[6:]
        return self.storage.get_node(key)

    def _node_key(self, identifier: str) -> str:
        if identifier in self.wallet_nodes: return self.wallet_key(identifier)
        if identifier in self.token_nodes: return self.token_key(identifier)
        if identifier.startswith(("wallet:", "token:")): return identifier
        return identifier

    def add_edge(self, edge: GraphEdge, *, edge_id: Optional[str] = None) -> str:
        if not isinstance(edge, GraphEdge):
            raise TypeError("edge must be a GraphEdge or subclass")
        if not edge.source or not edge.target:
            raise ValueError("edge source and target are required")
        source = self._node_key(edge.source)
        target = self._node_key(edge.target)
        if source not in self.graph: self.graph.add_node(source, node_type="unknown")
        if target not in self.graph: self.graph.add_node(target, node_type="unknown")
        identifier = edge_id or str(uuid.uuid4())
        self.graph.add_edge(source, target, key=identifier, edge_type=edge.edge_type.value, data=edge)
        self.edge_registry[identifier] = edge
        self.outgoing_edges.setdefault(source, set()).add(identifier)
        self.incoming_edges.setdefault(target, set()).add(identifier)
        self.edge_lookup.setdefault((source, target), set()).add(identifier)
        if isinstance(edge, FundingEdge):
            self.funding_edges[identifier] = edge
            self.indexes.register_funding_edge(edge)
        elif isinstance(edge, DeploymentEdge):
            self.deployment_edges[identifier] = edge
            self.indexes.register_deployment_edge(edge)
        elif isinstance(edge, TransferEdge):
            self.transfer_edges[identifier] = edge
            self.indexes.register_transfer_edge(edge)
        elif isinstance(edge, BundleEdge):
            self.bundle_edges[identifier] = edge
            self.indexes.register_bundle_edge(edge)
        elif isinstance(edge, InteractionEdge):
            self.interaction_edges[identifier] = edge
            self.indexes.register_interaction_edge(edge)
        self._touch()
        self.runtime.increment_edges_processed()
        return identifier

    def add_funding(self, edge: FundingEdge) -> str: return self.add_edge(edge)
    def add_deployment(self, edge: DeploymentEdge) -> str: return self.add_edge(edge)
    def add_transfer(self, edge: TransferEdge) -> str: return self.add_edge(edge)
    def add_bundle(self, edge: BundleEdge) -> str: return self.add_edge(edge)
    def add_interaction(self, edge: InteractionEdge) -> str: return self.add_edge(edge)

    def remove_edge(self, edge_id: str) -> bool:
        edge = self.edge_registry.pop(edge_id, None)
        if edge is None: return False
        source, target = self._node_key(edge.source), self._node_key(edge.target)
        if self.graph.has_edge(source, target, key=edge_id): self.graph.remove_edge(source, target, key=edge_id)
        self.funding_edges.pop(edge_id, None)
        self.deployment_edges.pop(edge_id, None)
        self.transfer_edges.pop(edge_id, None)
        self.bundle_edges.pop(edge_id, None)
        self.interaction_edges.pop(edge_id, None)
        self.outgoing_edges.get(source, set()).discard(edge_id)
        self.incoming_edges.get(target, set()).discard(edge_id)
        self.edge_lookup.get((source, target), set()).discard(edge_id)
        self.cache.clear_all()
        self._touch()
        return True

    def remove_wallet(self, address: str) -> bool:
        wallet = self.storage.remove_wallet(address)
        if wallet is None: return False
        key = self.wallet_key(address)
        if key in self.graph: self.graph.remove_node(key)
        self.indexes.remove_wallet(address)
        self._remove_edges_for_node(key)
        self._touch()
        return True

    def remove_token(self, mint: str) -> bool:
        token = self.storage.remove_token(mint)
        if token is None: return False
        key = self.token_key(mint)
        if key in self.graph: self.graph.remove_node(key)
        self.indexes.remove_token(mint)
        self._remove_edges_for_node(key)
        self._touch()
        return True

    def _remove_edges_for_node(self, key: str) -> None:
        # NetworkX already removed topology; synchronise registries.
        for edge_id, edge in list(self.edge_registry.items()):
            if self._node_key(edge.source) == key or self._node_key(edge.target) == key:
                self.remove_edge(edge_id)

    def funding_from(self, wallet: str) -> List[FundingEdge]:
        return [edge for edge in self.funding_edges.values() if edge.source == wallet]

    def funding_to(self, wallet: str) -> List[FundingEdge]:
        return [edge for edge in self.funding_edges.values() if edge.target == wallet]

    def deployed_tokens(self, wallet: str) -> List[TokenNode]:
        return [token for token in self.token_nodes.values() if token.deployer == wallet]

    def neighbors(self, identifier: str) -> List[str]:
        key = self._node_key(identifier)
        if key not in self.graph: return []
        return list(self.graph.neighbors(key))

    def shortest_path(self, source: str, target: str) -> Optional[List[str]]:
        src, dst = self._node_key(source), self._node_key(target)
        if src not in self.graph or dst not in self.graph: return None
        try:
            self.runtime.increment_traversals()
            return nx.shortest_path(self.graph, src, dst)
        except nx.NetworkXNoPath:
            return None

    def summary(self) -> Dict[str, Any]:
        return {
            "nodes": self.graph.number_of_nodes(), "edges": self.graph.number_of_edges(),
            "wallets": len(self.wallet_nodes), "tokens": len(self.token_nodes),
            "funding_edges": len(self.funding_edges), "deployment_edges": len(self.deployment_edges),
            "transfer_edges": len(self.transfer_edges), "bundle_edges": len(self.bundle_edges),
            "interaction_edges": len(self.interaction_edges), "updated_at": self.last_updated,
        }

    def snapshot(self) -> Dict[str, Any]:
        return {"storage": self.storage.snapshot(), "summary": self.summary(),
                "edges": list(self.edge_registry.items())}

    def clear(self) -> None:
        self.graph.clear()
        self.storage.clear()
        self.indexes.clear()
        self.edge_registry.clear()
        self.funding_edges.clear()
        self.deployment_edges.clear()
        self.transfer_edges.clear()
        self.bundle_edges.clear()
        self.interaction_edges.clear()
        self.outgoing_edges.clear()
        self.incoming_edges.clear()
        self.edge_lookup.clear()
        self.cache.clear_all()
        self._touch()

    def _touch(self) -> None:
        self.last_updated = time.time()
