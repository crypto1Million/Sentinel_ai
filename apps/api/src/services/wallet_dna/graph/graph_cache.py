"""Thread-safe in-process cache layer for the Wallet DNA graph subsystem.

The cache is deliberately process-local. ``redis`` and ``config`` are accepted
for compatibility with the API dependency container, but this implementation
does not silently claim distributed persistence. A Redis adapter can be added
without changing the public cache methods below.
"""
from __future__ import annotations

import copy
import logging
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Dict, Mapping, Optional

from cachetools import TTLCache

logger = logging.getLogger(__name__)

DEFAULT_CACHE_TTL = 3600
DEFAULT_CACHE_SIZE = 10_000
DFS_CACHE_SIZE = 25_000
BFS_CACHE_SIZE = 25_000
PATH_CACHE_SIZE = 50_000
FUNDING_CACHE_SIZE = 50_000
CENTRALITY_CACHE_SIZE = 10_000
CLUSTER_CACHE_SIZE = 10_000
CACHE_VERSION = "1.0.0"


@dataclass(slots=True)
class CacheEntry:
    """Optional metadata wrapper for consumers that need cache timestamps."""
    key: str
    value: Any
    created_at: float = field(default_factory=time.time)
    accessed_at: float = field(default_factory=time.time)
    ttl: int = DEFAULT_CACHE_TTL
    hits: int = 0
    metadata: Dict[str, Any] = field(default_factory=dict)

    @property
    def expired(self) -> bool:
        return (time.time() - self.created_at) > self.ttl

    def touch(self) -> None:
        self.accessed_at = time.time()
        self.hits += 1


class GraphCache:
    """Own the DFS, BFS, path, funding, centrality and cluster caches."""

    def __init__(
        self,
        ttl: int = DEFAULT_CACHE_TTL,
        max_size: int = DEFAULT_CACHE_SIZE,
        *,
        redis: Any = None,
        config: Any = None,
    ) -> None:
        if ttl <= 0:
            raise ValueError("ttl must be a positive number of seconds")
        if max_size <= 0:
            raise ValueError("max_size must be a positive integer")

        configured_ttl = getattr(config, "GRAPH_CACHE_TTL", None) if config else None
        if configured_ttl is None and config is not None:
            configured_ttl = getattr(config, "CACHE_TTL", None)
        self.default_ttl = int(configured_ttl or ttl)
        if self.default_ttl <= 0:
            self.default_ttl = ttl
        self.max_size = int(max_size)
        self.redis = redis  # retained for a future distributed-cache adapter
        self.config = config
        self._lock = threading.RLock()

        self.cache_version = CACHE_VERSION
        self.enable_auto_cleanup = True
        self.enable_statistics = True
        self.enable_snapshots = True
        self._initialize_caches()
        self._initialize_statistics()
        logger.info("GraphCache initialized (process-local TTL caches)")

    def _new_cache(self, size: int) -> TTLCache:
        return TTLCache(maxsize=size, ttl=self.default_ttl)

    def _initialize_caches(self) -> None:
        self.dfs_cache = self._new_cache(DFS_CACHE_SIZE)
        self.bfs_cache = self._new_cache(BFS_CACHE_SIZE)
        self.shortest_path_cache = self._new_cache(PATH_CACHE_SIZE)
        self.funding_cache = self._new_cache(FUNDING_CACHE_SIZE)
        self.centrality_cache = self._new_cache(CENTRALITY_CACHE_SIZE)
        self.cluster_cache = self._new_cache(CLUSTER_CACHE_SIZE)

    def _initialize_statistics(self) -> None:
        self.cache_hits = 0
        self.cache_misses = 0
        self.cache_puts = 0
        self.cache_removals = 0
        self.cache_invalidations = 0
        self.cleanup_runs = 0
        self.start_time = time.time()

    @property
    def uptime(self) -> float:
        return max(0.0, time.time() - self.start_time)

    @property
    def total_hits(self) -> int:
        return self.cache_hits

    @property
    def total_misses(self) -> int:
        return self.cache_misses

    @property
    def total_puts(self) -> int:
        return self.cache_puts

    @property
    def total_invalidations(self) -> int:
        return self.cache_invalidations

    # Generic operations -------------------------------------------------
    def get(self, cache: TTLCache, key: str) -> Optional[Any]:
        with self._lock:
            try:
                value = cache.get(key)
                if value is None:
                    self.miss()
                    return None
                self.hit()
                return value
            except Exception:
                logger.exception("Cache GET failed for key %r", key)
                self.miss()
                return None

    def put(self, cache: TTLCache, key: str, value: Any) -> None:
        with self._lock:
            try:
                cache[key] = value
                self.cache_puts += 1
            except Exception:
                logger.exception("Cache PUT failed for key %r", key)

    def remove(self, cache: TTLCache, key: str) -> bool:
        with self._lock:
            try:
                if key not in cache:
                    return False
                del cache[key]
                self.cache_removals += 1
                return True
            except Exception:
                logger.exception("Cache REMOVE failed for key %r", key)
                return False

    def contains(self, cache: TTLCache, key: str) -> bool:
        with self._lock:
            return key in cache

    def touch(self, cache: TTLCache, key: str) -> bool:
        with self._lock:
            if key not in cache:
                return False
            value = cache[key]
            del cache[key]
            cache[key] = value
            return True

    def clear(self, cache: TTLCache) -> None:
        with self._lock:
            cache.clear()

    def clear_all(self) -> None:
        with self._lock:
            for cache in self._all_caches():
                cache.clear()
        logger.info("All graph caches cleared")

    def _all_caches(self) -> tuple[TTLCache, ...]:
        return (
            self.dfs_cache,
            self.bfs_cache,
            self.shortest_path_cache,
            self.funding_cache,
            self.centrality_cache,
            self.cluster_cache,
        )

    # DFS ----------------------------------------------------------------
    def cache_dfs(self, start_node: str, depth: int, result: Any) -> None:
        self.put(self.dfs_cache, f"dfs:{start_node}:{depth}", result)

    def get_dfs(self, start_node: str, depth: int) -> Optional[Any]:
        return self.get(self.dfs_cache, f"dfs:{start_node}:{depth}")

    def invalidate_dfs(self, start_node: Optional[str] = None) -> None:
        self._invalidate_by_prefix(self.dfs_cache, None if start_node is None else f"dfs:{start_node}:")

    def clear_dfs(self) -> None:
        self.invalidate_dfs()

    # BFS ----------------------------------------------------------------
    def cache_bfs(self, start_node: str, depth: int, result: Any) -> None:
        self.put(self.bfs_cache, f"bfs:{start_node}:{depth}", result)

    def get_bfs(self, start_node: str, depth: int) -> Optional[Any]:
        return self.get(self.bfs_cache, f"bfs:{start_node}:{depth}")

    def invalidate_bfs(self, start_node: Optional[str] = None) -> None:
        self._invalidate_by_prefix(self.bfs_cache, None if start_node is None else f"bfs:{start_node}:")

    def clear_bfs(self) -> None:
        self.invalidate_bfs()

    # Shortest paths -----------------------------------------------------
    def cache_shortest_path(self, source: str, destination: str, result: Any) -> None:
        self.put(self.shortest_path_cache, f"path:{source}:{destination}", result)

    def get_shortest_path(self, source: str, destination: str) -> Optional[Any]:
        return self.get(self.shortest_path_cache, f"path:{source}:{destination}")

    def invalidate_shortest_path(self, node: Optional[str] = None) -> None:
        if node is None:
            self._invalidate_by_prefix(self.shortest_path_cache, None)
            return
        with self._lock:
            keys = [k for k in self.shortest_path_cache if self._key_has_component(k, node)]
            self._remove_keys(self.shortest_path_cache, keys)
            self.cache_invalidations += 1

    def clear_shortest_path(self) -> None:
        self.invalidate_shortest_path()

    # Funding paths ------------------------------------------------------
    def cache_funding_path(self, source_wallet: str, destination_wallet: str, max_depth: int, result: Any) -> None:
        key = f"funding:{source_wallet}:{destination_wallet}:{max_depth}"
        self.put(self.funding_cache, key, result)

    def get_funding_path(self, source_wallet: str, destination_wallet: str, max_depth: int) -> Optional[Any]:
        key = f"funding:{source_wallet}:{destination_wallet}:{max_depth}"
        return self.get(self.funding_cache, key)

    def invalidate_funding(self, wallet: Optional[str] = None) -> None:
        if wallet is None:
            self._invalidate_by_prefix(self.funding_cache, None)
            return
        with self._lock:
            keys = [k for k in self.funding_cache if self._key_has_component(k, wallet)]
            self._remove_keys(self.funding_cache, keys)
            self.cache_invalidations += 1

    def clear_funding(self) -> None:
        self.invalidate_funding()

    # Centrality ---------------------------------------------------------
    def cache_centrality(self, algorithm: str, node_id: str, value: Any) -> None:
        self.put(self.centrality_cache, f"centrality:{algorithm}:{node_id}", value)

    def get_centrality(self, algorithm: str, node_id: str) -> Optional[Any]:
        return self.get(self.centrality_cache, f"centrality:{algorithm}:{node_id}")

    def invalidate_centrality(self, node_id: Optional[str] = None, algorithm: Optional[str] = None) -> None:
        with self._lock:
            if node_id is None:
                self.centrality_cache.clear()
            elif algorithm is None:
                keys = [k for k in self.centrality_cache if k.endswith(f":{node_id}")]
                self._remove_keys(self.centrality_cache, keys)
            else:
                self.centrality_cache.pop(f"centrality:{algorithm}:{node_id}", None)
            self.cache_invalidations += 1

    def clear_centrality(self) -> None:
        self.invalidate_centrality()

    # Clusters -----------------------------------------------------------
    def cache_cluster(self, cluster_id: str, cluster: Any) -> None:
        self.put(self.cluster_cache, f"cluster:{cluster_id}", cluster)

    def get_cluster(self, cluster_id: str) -> Optional[Any]:
        return self.get(self.cluster_cache, f"cluster:{cluster_id}")

    def invalidate_cluster(self, cluster_id: Optional[str] = None) -> None:
        with self._lock:
            if cluster_id is None:
                self.cluster_cache.clear()
            else:
                self.cluster_cache.pop(f"cluster:{cluster_id}", None)
            self.cache_invalidations += 1

    def clear_cluster(self) -> None:
        self.invalidate_cluster()

    # Cache sizes --------------------------------------------------------
    @property
    def centrality_cache_size(self) -> int:
        return len(self.centrality_cache)

    @property
    def cluster_cache_size(self) -> int:
        return len(self.cluster_cache)

    # Expiration ---------------------------------------------------------
    def cleanup_expired(self) -> int:
        with self._lock:
            removed = 0
            for cache in self._all_caches():
                before = len(cache)
                cache.expire()
                removed += before - len(cache)
            self.cleanup_runs += 1
        logger.debug("Expired graph cache entries removed: %d", removed)
        return removed

    def is_expired(self, cache: TTLCache, key: str) -> bool:
        with self._lock:
            return key not in cache

    def ttl_remaining(self, cache: TTLCache, key: str) -> Optional[int]:
        # cachetools.TTLCache does not expose per-item expiry timestamps.
        with self._lock:
            return self.default_ttl if key in cache else None

    # Metrics ------------------------------------------------------------
    def hit(self) -> None:
        with self._lock:
            self.cache_hits += 1

    def miss(self) -> None:
        with self._lock:
            self.cache_misses += 1

    def reset_statistics(self) -> None:
        with self._lock:
            self.cache_hits = self.cache_misses = self.cache_puts = 0
            self.cache_removals = self.cache_invalidations = self.cleanup_runs = 0

    def statistics(self) -> Dict[str, Any]:
        with self._lock:
            requests = self.cache_hits + self.cache_misses
            return {
                "version": self.cache_version,
                "uptime": self.uptime,
                "hits": self.cache_hits,
                "misses": self.cache_misses,
                "hit_rate": self.cache_hits / requests if requests else 0.0,
                "puts": self.cache_puts,
                "removals": self.cache_removals,
                "invalidations": self.cache_invalidations,
                "cleanup_runs": self.cleanup_runs,
                "dfs_entries": len(self.dfs_cache),
                "bfs_entries": len(self.bfs_cache),
                "path_entries": len(self.shortest_path_cache),
                "funding_entries": len(self.funding_cache),
                "centrality_entries": len(self.centrality_cache),
                "cluster_entries": len(self.cluster_cache),
            }

    def memory_usage(self) -> Dict[str, int]:
        with self._lock:
            sizes = {
                "dfs": self.dfs_cache.__sizeof__(),
                "bfs": self.bfs_cache.__sizeof__(),
                "paths": self.shortest_path_cache.__sizeof__(),
                "funding": self.funding_cache.__sizeof__(),
                "centrality": self.centrality_cache.__sizeof__(),
                "cluster": self.cluster_cache.__sizeof__(),
            }
            sizes["total"] = sum(sizes.values())
            return sizes

    # Snapshot / restore -------------------------------------------------
    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "dfs": copy.deepcopy(dict(self.dfs_cache)),
                "bfs": copy.deepcopy(dict(self.bfs_cache)),
                "paths": copy.deepcopy(dict(self.shortest_path_cache)),
                "funding": copy.deepcopy(dict(self.funding_cache)),
                "centrality": copy.deepcopy(dict(self.centrality_cache)),
                "cluster": copy.deepcopy(dict(self.cluster_cache)),
            }

    def restore(self, snapshot: Mapping[str, Any]) -> None:
        if not isinstance(snapshot, Mapping):
            raise TypeError("snapshot must be a mapping")
        with self._lock:
            self.clear_all()
            mapping = (
                ("dfs", self.dfs_cache),
                ("bfs", self.bfs_cache),
                ("paths", self.shortest_path_cache),
                ("funding", self.funding_cache),
                ("centrality", self.centrality_cache),
                ("cluster", self.cluster_cache),
            )
            for name, cache in mapping:
                values = snapshot.get(name, {})
                if not isinstance(values, Mapping):
                    raise TypeError(f"snapshot[{name!r}] must be a mapping")
                cache.update(values)
        logger.info("Graph cache snapshot restored")

    def export(self) -> Dict[str, Any]:
        return self.snapshot()

    def import_cache(self, data: Mapping[str, Any]) -> None:
        self.restore(data)
        logger.info("Graph cache imported")

    # Internal helpers ---------------------------------------------------
    @staticmethod
    def _key_has_component(key: str, component: str) -> bool:
        return component in key.split(":")

    def _remove_keys(self, cache: TTLCache, keys: list[str]) -> None:
        for key in keys:
            if key in cache:
                del cache[key]
                self.cache_removals += 1

    def _invalidate_by_prefix(self, cache: TTLCache, prefix: Optional[str]) -> None:
        with self._lock:
            if prefix is None:
                cache.clear()
            else:
                keys = [key for key in cache if key.startswith(prefix)]
                self._remove_keys(cache, keys)
            self.cache_invalidations += 1
