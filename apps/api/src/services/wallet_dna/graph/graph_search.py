"""Search helpers for WalletGraph and DeployerGraph objects."""
from __future__ import annotations

import re
import time
from dataclasses import asdict, dataclass
from enum import Enum
from typing import Any, Dict, Iterable, List, Optional, Sequence


class SearchType(str, Enum):
    WALLET = "wallet"
    TOKEN = "token"
    DEPLOYER = "deployer"
    FUNDING = "funding"
    BUNDLE = "bundle"
    CLUSTER = "cluster"


class SearchMode(str, Enum):
    EXACT = "exact"
    PREFIX = "prefix"
    REGEX = "regex"
    FUZZY = "fuzzy"
    SIMILARITY = "similarity"


class SortOrder(str, Enum):
    ASCENDING = "ascending"
    DESCENDING = "descending"


@dataclass(slots=True)
class SearchQuery:
    query: str
    search_type: SearchType
    mode: SearchMode = SearchMode.EXACT
    limit: int = 100
    offset: int = 0


@dataclass(slots=True)
class SearchResult:
    node_id: str
    node_type: str
    score: float
    data: Any


@dataclass(slots=True)
class SearchStatistics:
    query: str
    matches: int
    duration: float
    cached: bool


class GraphSearch:
    """Generic search facade. It does not mutate the graph."""

    def __init__(self, graph: Any, config: Any = None, cache: Any = None,
                 runtime: Any = None, statistics: Any = None) -> None:
        self.graph = graph
        self.config = config
        self.cache = cache
        self.runtime = runtime
        self.statistics = statistics
        self.wallet_index: Dict[str, Any] = {}
        self.token_index: Dict[str, Any] = {}
        self.deployer_index: Dict[str, Any] = {}
        self.bundle_index: Dict[str, Any] = {}
        self.search_cache: Dict[str, Any] = {}
        self.last_search: Optional[SearchStatistics] = None
        self._initialize_indexes()

    def _records(self, kind: Optional[str] = None) -> List[tuple[str, str, Any]]:
        records: List[tuple[str, str, Any]] = []
        for key, item in getattr(self.graph, "wallet_nodes", {}).items(): records.append((key, "wallet", item))
        for key, item in getattr(self.graph, "token_nodes", {}).items(): records.append((key, "token", item))
        storage = getattr(self.graph, "storage", None)
        if storage is not None:
            for key, item in getattr(storage, "wallets", {}).items():
                if not any(old_key == key and old_item is item for old_key, _, old_item in records): records.append((key, "wallet", item))
            for key, item in getattr(storage, "tokens", {}).items():
                if not any(old_key == key and old_item is item for old_key, _, old_item in records): records.append((key, "token", item))
        network = getattr(self.graph, "graph", None)
        if hasattr(network, "nodes"):
            for node_id, attrs in network.nodes(data=True):
                item = attrs.get("data", attrs)
                node_type = str(attrs.get("node_type", "unknown")).lower()
                if node_type == "wallet": kind_name = "wallet"
                elif node_type == "token": kind_name = "token"
                elif node_type == "deployer": kind_name = "deployer"
                elif node_type == "bundle": kind_name = "bundle"
                else: kind_name = node_type
                if not any(k == str(node_id) or obj is item for k, _, obj in records):
                    records.append((str(node_id), kind_name, item))
        if kind is not None: records = [r for r in records if r[1] == kind]
        return records

    def _initialize_indexes(self) -> None:
        for key, kind, item in self._records():
            if kind == "wallet": self.wallet_index[key] = item
            elif kind == "token": self.token_index[key] = item
            elif kind == "deployer": self.deployer_index[key] = item
            elif kind == "bundle": self.bundle_index[key] = item

    @staticmethod
    def _text(item: Any) -> str:
        fields = []
        for attr in ("address", "mint", "symbol", "name", "role", "label", "deployer"):
            value = getattr(item, attr, None)
            if value is not None: fields.append(str(getattr(value, "value", value)))
        metadata = getattr(item, "metadata", None)
        if isinstance(metadata, dict): fields.extend(str(v) for v in metadata.values() if isinstance(v, (str, int, float)))
        return " ".join(fields).lower()

    def _search(self, term: str, kind: str, *, limit: int = 100, mode: SearchMode = SearchMode.EXACT) -> List[SearchResult]:
        term = term.strip().lower()
        if not term: return []
        cache_key = (kind, mode.value, term, limit)
        if self.cache is not None and hasattr(self.cache, "get"):
            try:
                cached = self.cache.get(cache_key, namespace="search")
                if cached is not None: return cached
            except TypeError:
                pass
        started = time.perf_counter()
        results: List[SearchResult] = []
        pattern = re.compile(term, re.IGNORECASE) if mode == SearchMode.REGEX else None
        for node_id, node_type, item in self._records(kind):
            haystack = self._text(item)
            matched = (
                haystack == term if mode == SearchMode.EXACT else
                haystack.startswith(term) if mode == SearchMode.PREFIX else
                bool(pattern.search(haystack)) if pattern else term in haystack
            )
            if matched:
                results.append(SearchResult(node_id, node_type, 1.0, item))
                if len(results) >= max(1, limit): break
        self.last_search = SearchStatistics(term, len(results), time.perf_counter() - started, False)
        if self.cache is not None and hasattr(self.cache, "put"):
            try: self.cache.put(cache_key, results, namespace="search")
            except TypeError: pass
        return results

    def search_wallet(self, query: str) -> Optional[Any]:
        results = self.search_wallets(query, limit=1)
        return results[0].data if results else None

    def search_wallets(self, query: str, limit: int = 100) -> List[SearchResult]: return self._search(query, "wallet", limit=limit)
    def wallet_exists(self, wallet: str) -> bool: return self.wallet_by_address(wallet) is not None
    def wallet_by_address(self, address: str) -> Optional[Any]:
        return self.wallet_index.get(address) or next((item for key, _, item in self._records("wallet") if getattr(item, "address", None) == address or key.endswith(address)), None)
    def wallet_by_label(self, label: str) -> List[Any]: return [item for _, _, item in self._records("wallet") if str(getattr(item, "role", getattr(item, "label", ""))).lower().endswith(label.lower())]
    def wallet_by_cluster(self, cluster: Any) -> List[Any]:
        ids = getattr(getattr(self.graph, "indexes", None), "cluster_index", {}).get(cluster, set())
        return [self.wallet_by_address(x) for x in ids if self.wallet_by_address(x) is not None]

    def search_token(self, query: str) -> Optional[Any]:
        results = self.search_tokens(query, limit=1)
        return results[0].data if results else None
    def search_tokens(self, query: str, limit: int = 100) -> List[SearchResult]: return self._search(query, "token", limit=limit)
    def token_exists(self, mint: str) -> bool: return self.token_by_mint(mint) is not None
    def token_by_mint(self, mint: str) -> Optional[Any]:
        return self.token_index.get(mint) or next((item for key, _, item in self._records("token") if getattr(item, "mint", None) == mint or key.endswith(mint)), None)
    def token_by_symbol(self, symbol: str) -> List[Any]: return [item for _, _, item in self._records("token") if getattr(item, "symbol", "").lower() == symbol.lower()]
    def token_by_name(self, name: str) -> List[Any]: return [item for _, _, item in self._records("token") if getattr(item, "name", "").lower() == name.lower()]

    def search_deployer(self, query: str) -> Optional[Any]:
        results = self.search_deployers(query, limit=1)
        return results[0].data if results else None
    def search_deployers(self, query: str, limit: int = 100) -> List[SearchResult]: return self._search(query, "deployer", limit=limit)
    def deployer_exists(self, address: str) -> bool: return self.search_deployer(address) is not None
    def deployer_by_wallet(self, address: str) -> Optional[Any]: return self.wallet_by_address(address)
    def deployer_tokens(self, address: str) -> List[Any]:
        return [token for token in self.token_index.values() if getattr(token, "deployer", None) == address]

    def funding_source(self, wallet: str) -> List[Any]:
        return [edge for edge in getattr(self.graph, "funding_edges", {}).values() if edge.target == wallet]
    def funding_sources(self, wallet: str) -> List[Any]: return self.funding_source(wallet)
    def funding_destination(self, wallet: str) -> List[Any]:
        return [edge for edge in getattr(self.graph, "funding_edges", {}).values() if edge.source == wallet]
    def funding_chain(self, wallet: str, max_depth: int = 10) -> List[str]:
        visited, queue = set(), [(wallet, 0)]
        edges = getattr(self.graph, "funding_edges", {}).values()
        while queue:
            current, depth = queue.pop(0)
            if current in visited or depth > max_depth: continue
            visited.add(current)
            for edge in edges:
                if edge.target == current and edge.source not in visited: queue.append((edge.source, depth + 1))
        return list(visited)
    def funding_depth(self, wallet: str) -> int: return max(0, len(self.funding_chain(wallet)) - 1)
    def funding_root(self, wallet: str) -> Optional[str]:
        chain = self.funding_chain(wallet)
        return chain[-1] if chain else None

    def search_bundle(self, query: str) -> Optional[Any]:
        results = self._search(query, "bundle", limit=1)
        return results[0].data if results else None
    def bundle_wallets(self, bundle_id: str) -> List[str]:
        edge = self.search_bundle(bundle_id)
        return list(getattr(edge, "wallets", [])) if edge else []
    def bundle_overlap(self, first: str, second: str) -> int: return len(set(self.bundle_wallets(first)) & set(self.bundle_wallets(second)))
    def bundle_exists(self, bundle_id: str) -> bool: return self.search_bundle(bundle_id) is not None
    def bundle_members(self, bundle_id: str) -> List[str]: return self.bundle_wallets(bundle_id)

    def search_cluster(self, query: str) -> List[Any]:
        clusters = getattr(getattr(self.graph, "indexes", None), "cluster_index", {})
        return [key for key in clusters if query.lower() in str(key).lower()]
    def wallet_cluster(self, wallet: str) -> Any:
        return getattr(getattr(self.graph, "indexes", None), "wallet_cluster_index", {}).get(wallet)
    def token_cluster(self, token: str) -> Any: return None
    def deployer_cluster(self, deployer: str) -> Any: return self.wallet_cluster(deployer)
    def related_cluster(self, wallet: str) -> List[str]:
        cluster = self.wallet_cluster(wallet)
        return list(getattr(getattr(self.graph, "indexes", None), "cluster_index", {}).get(cluster, [])) if cluster is not None else []

    def regex_search(self, query: str, kind: str = "wallet", limit: int = 100) -> List[SearchResult]: return self._search(query, kind, limit=limit, mode=SearchMode.REGEX)
    def prefix_search(self, query: str, kind: str = "wallet", limit: int = 100) -> List[SearchResult]: return self._search(query, kind, limit=limit, mode=SearchMode.PREFIX)
    def fuzzy_search(self, query: str, kind: str = "wallet", limit: int = 100) -> List[SearchResult]:
        return [r for r in self._records_to_results(kind) if query.lower() in self._text(r.data)][:limit]
    def similarity_search(self, query: str, kind: str = "wallet", limit: int = 100) -> List[SearchResult]: return self.fuzzy_search(query, kind, limit)
    def wildcard_search(self, query: str, kind: str = "wallet", limit: int = 100) -> List[SearchResult]: return self.regex_search(re.escape(query).replace(r"\*", ".*"), kind, limit)

    def _records_to_results(self, kind: str) -> List[SearchResult]:
        return [SearchResult(k, t, 1.0, v) for k, t, v in self._records(kind)]

    def query(self, query: SearchQuery) -> List[SearchResult]:
        return self._search(query.query, query.search_type.value, limit=query.limit, mode=query.mode)[query.offset:]
    def filter(self, results: Sequence[SearchResult], predicate) -> List[SearchResult]: return [r for r in results if predicate(r.data)]
    def sort(self, results: Sequence[SearchResult], key=None, order: SortOrder = SortOrder.DESCENDING) -> List[SearchResult]:
        return sorted(results, key=key or (lambda r: r.score), reverse=order == SortOrder.DESCENDING)
    def paginate(self, results: Sequence[Any], offset: int = 0, limit: int = 100) -> List[Any]: return list(results)[max(0, offset):max(0, offset) + max(0, limit)]
    def aggregate(self, results: Sequence[SearchResult]) -> Dict[str, int]:
        counts: Dict[str, int] = {}
        for result in results: counts[result.node_type] = counts.get(result.node_type, 0) + 1
        return counts
    def search_statistics(self) -> Dict[str, Any]: return asdict(self.last_search) if self.last_search else {"matches": 0, "duration": 0.0}
    def cache_result(self, key: str, value: Any) -> None: self.search_cache[key] = value
    def get_cached(self, key: str) -> Any: return self.search_cache.get(key)
    def clear_cache(self) -> None:
        self.search_cache.clear()
        if self.cache is not None and hasattr(self.cache, "clear"): self.cache.clear(namespace="search")
    def cache_statistics(self) -> Dict[str, Any]: return self.cache.statistics() if self.cache and hasattr(self.cache, "statistics") else {"entries": len(self.search_cache)}
    def validate_query(self, query: SearchQuery) -> bool: return bool(query.query.strip()) and query.limit > 0 and query.offset >= 0
    def validate_wallet(self, wallet: str) -> bool: return isinstance(wallet, str) and bool(wallet.strip())
    def validate_token(self, token: str) -> bool: return isinstance(token, str) and bool(token.strip())
    def validation_report(self) -> Dict[str, Any]: return {"wallet_records": len(self.wallet_index), "token_records": len(self.token_index)}
    def performance_report(self) -> Dict[str, Any]: return self.search_statistics()
    def diagnostics(self) -> Dict[str, Any]: return {"indexes": self.validation_report(), "last_search": self.search_statistics()}
    def reset_statistics(self) -> None: self.last_search = None
    def summary(self) -> Dict[str, Any]: return {"wallets_indexed": len(self.wallet_index), "tokens_indexed": len(self.token_index)}
    def pretty_print(self) -> str: return f"GraphSearch: {self.summary()}"
    def supported_queries(self) -> List[str]: return [item.value for item in SearchType]
