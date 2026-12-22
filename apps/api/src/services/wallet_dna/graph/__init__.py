"""Wallet DNA graph subsystem.

Keep this initializer intentionally light to avoid circular imports between
higher-level graph services. Import concrete classes from their modules.
"""

__all__ = [
    "deployer_graph",
    "graph_cache",
    "graph_indexes",
    "graph_runtime",
    "graph_search",
    "graph_statistics",
    "graph_storage",
    "wallet_graph",
]


def __init__(self, config, wallet_db, token_db, cache_manager):

    self._initialize_configuration(config)

    self._initialize_logger()

    self._initialize_graph()

    self._initialize_database(wallet_db, token_db, cache_manager)

    self._initialize_core_state()

    self._initialize_node_storage()

    self._initialize_edge_storage()

    self._initialize_indexes()        
    
    self._initialize_caches()

    self._initialize_statistics()

    self._initialize_synchronization()

    self._initialize_workers()

    self._initialize_runtime()

    self.config = GraphConfig()

self.indexes = GraphIndexes()

self.cache = GraphCache()

self.statistics = GraphStatistics()

self.runtime = GraphRuntime()

self.graph = nx.MultiDiGraph()