"""SQLite persistence layer for Sentinel AI Wallet DNA.

This module deliberately implements one fully supported backend (SQLite).
Other backend enum values are retained for configuration compatibility but
raise NotImplementedError rather than silently pretending to use another DB.
"""
from __future__ import annotations

import json
import logging
import sqlite3
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, TypeAlias

DEFAULT_DATABASE_NAME = "sentinel_wallets.db"
DEFAULT_CACHE_TTL = 600
DEFAULT_BATCH_SIZE = 100
DEFAULT_TIMEOUT = 30
DEFAULT_PAGE_SIZE = 1000
DEFAULT_MAX_CACHE_ITEMS = 50_000
DATABASE_VERSION = "1.1.0"


class DatabaseBackend(str, Enum):
    SQLITE = "sqlite"
    POSTGRES = "postgres"
    CLICKHOUSE = "clickhouse"
    REDIS = "redis"
    MEMORY = "memory"


class WalletLabel(str, Enum):
    UNKNOWN = "unknown"
    USER = "user"
    WHALE = "whale"
    SMART_MONEY = "smart_money"
    EXCHANGE = "exchange"
    BRIDGE = "bridge"
    DEPLOYER = "deployer"
    MARKET_MAKER = "market_maker"
    TEAM = "team"
    SNIPER = "sniper"
    INSIDER = "insider"


class CacheState(str, Enum):
    VALID = "valid"
    EXPIRED = "expired"
    MISSING = "missing"


WalletAddress: TypeAlias = str
Signature: TypeAlias = str
TokenMint: TypeAlias = str
ProgramID: TypeAlias = str
JSONDict: TypeAlias = Dict[str, Any]


@dataclass(slots=True)
class DatabaseConfig:
    backend: DatabaseBackend = DatabaseBackend.SQLITE
    database_path: Path = Path(DEFAULT_DATABASE_NAME)
    cache_ttl: int = DEFAULT_CACHE_TTL
    timeout: int = DEFAULT_TIMEOUT
    batch_size: int = DEFAULT_BATCH_SIZE
    page_size: int = DEFAULT_PAGE_SIZE
    max_cache_items: int = DEFAULT_MAX_CACHE_ITEMS
    enable_cache: bool = True
    enable_wal_mode: bool = True
    auto_commit: bool = True
    backup_enabled: bool = True

    def __post_init__(self) -> None:
        if isinstance(self.backend, str):
            self.backend = DatabaseBackend(self.backend.lower())
        self.database_path = Path(self.database_path)
        if self.batch_size < 1:
            raise ValueError("batch_size must be at least 1")
        if self.timeout <= 0:
            raise ValueError("timeout must be positive")


@dataclass(slots=True)
class WalletRecord:
    address: WalletAddress
    label: WalletLabel = WalletLabel.UNKNOWN
    risk_score: float = 0.0
    confidence: float = 1.0
    balance_sol: float = 0.0
    first_seen: Optional[datetime] = None
    last_seen: Optional[datetime] = None
    tags: List[str] = field(default_factory=list)
    metadata: JSONDict = field(default_factory=dict)


@dataclass(slots=True)
class TransactionRecord:
    signature: Signature
    slot: int
    timestamp: int
    sender: WalletAddress
    receiver: WalletAddress
    amount: float
    token_mint: Optional[TokenMint] = None
    program_id: Optional[ProgramID] = None
    fee: float = 0.0
    success: bool = True
    metadata: JSONDict = field(default_factory=dict)


@dataclass(slots=True)
class CacheRecord:
    key: str
    value: Any
    created_at: float
    expires_at: float
    hash: str = ""
    metadata: JSONDict = field(default_factory=dict)


@dataclass(slots=True)
class DatabaseStats:
    start_time: float = field(default_factory=time.time)
    wallets: int = 0
    transactions: int = 0
    cache_entries: int = 0
    cache_hits: int = 0
    cache_misses: int = 0
    reads: int = 0
    writes: int = 0
    updates: int = 0
    deletes: int = 0
    commits: int = 0
    last_backup: Optional[datetime] = None
    last_vacuum: Optional[datetime] = None
    database_size: int = 0
    uptime_seconds: float = 0.0


class WalletDatabase:
    """Thread-compatible SQLite wallet store with explicit transactions."""

    def __init__(self, *, config: Optional[DatabaseConfig] = None) -> None:
        self.config = config or DatabaseConfig()
        self.logger = logging.getLogger(self.__class__.__name__)
        if self.config.backend not in (DatabaseBackend.SQLITE, DatabaseBackend.MEMORY):
            raise NotImplementedError(
                f"{self.config.backend.value} backend is not implemented by WalletDatabase"
            )

        database_path = ":memory:" if self.config.backend == DatabaseBackend.MEMORY else str(self.config.database_path)
        if database_path != ":memory:":
            Path(database_path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(
            database_path,
            timeout=self.config.timeout,
            check_same_thread=False,
        )
        self.connection.row_factory = sqlite3.Row
        self.cursor = self.connection.cursor()
        if self.config.enable_wal_mode and database_path != ":memory:":
            self.cursor.execute("PRAGMA journal_mode=WAL")
            self.cursor.execute("PRAGMA synchronous=NORMAL")
        self._create_schema()

        self.wallet_cache: Dict[str, WalletRecord] = {}
        self.transaction_cache: Dict[str, TransactionRecord] = {}
        self.cache_expiry: Dict[str, float] = {}
        self.generic_cache: Dict[str, CacheRecord] = {}
        self.similarity_cache: Dict[str, Any] = {}
        self.cluster_cache: Dict[str, Any] = {}
        self.funding_cache: Dict[str, Any] = {}
        self.stats = DatabaseStats()
        self.statistics: Dict[str, Any] = {
            "database_version": DATABASE_VERSION,
            "backend": self.config.backend.value,
            "database_path": database_path,
            "connected": True,
            "wallets": 0,
            "transactions": 0,
            "cache_entries": 0,
            "cache_hits": 0,
            "cache_misses": 0,
            "reads": 0,
            "writes": 0,
            "updates": 0,
            "deletes": 0,
            "commits": 0,
            "uptime": 0.0,
            "last_commit": None,
            "last_backup": None,
        }

    def _create_schema(self) -> None:
        self.connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS wallets (
                address TEXT PRIMARY KEY,
                label TEXT NOT NULL DEFAULT 'unknown',
                risk_score REAL NOT NULL DEFAULT 0,
                confidence REAL NOT NULL DEFAULT 1,
                balance_sol REAL NOT NULL DEFAULT 0,
                first_seen TEXT,
                last_seen TEXT,
                tags TEXT NOT NULL DEFAULT '[]',
                metadata TEXT NOT NULL DEFAULT '{}'
            );
            CREATE TABLE IF NOT EXISTS transactions (
                signature TEXT PRIMARY KEY,
                slot INTEGER NOT NULL,
                timestamp INTEGER NOT NULL,
                sender TEXT NOT NULL,
                receiver TEXT NOT NULL,
                amount REAL NOT NULL,
                token_mint TEXT,
                program_id TEXT,
                fee REAL NOT NULL DEFAULT 0,
                success INTEGER NOT NULL DEFAULT 1,
                metadata TEXT NOT NULL DEFAULT '{}'
            );
            CREATE INDEX IF NOT EXISTS idx_transactions_sender ON transactions(sender);
            CREATE INDEX IF NOT EXISTS idx_transactions_receiver ON transactions(receiver);
            CREATE INDEX IF NOT EXISTS idx_transactions_slot ON transactions(slot);
            """
        )
        self.connection.commit()

    def _ensure_open(self) -> None:
        if self.connection is None:
            raise RuntimeError("WalletDatabase is closed")

    @staticmethod
    def _datetime_to_db(value: Optional[datetime]) -> Optional[str]:
        if value is None:
            return None
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()

    @staticmethod
    def _datetime_from_db(value: Optional[str]) -> Optional[datetime]:
        if not value:
            return None
        try:
            return datetime.fromisoformat(value)
        except ValueError:
            return None

    def validate_wallet(self, address: str) -> str:
        if not isinstance(address, str):
            raise TypeError("wallet address must be a string")
        address = address.strip()
        if not address or len(address) > 128:
            raise ValueError("wallet address must contain between 1 and 128 characters")
        return address

    def _wallet_to_row(self, wallet: WalletRecord) -> tuple:
        label = wallet.label.value if isinstance(wallet.label, WalletLabel) else str(wallet.label)
        return (
            self.validate_wallet(wallet.address), label, float(wallet.risk_score),
            float(wallet.confidence), float(wallet.balance_sol),
            self._datetime_to_db(wallet.first_seen), self._datetime_to_db(wallet.last_seen),
            json.dumps(wallet.tags, ensure_ascii=False, default=str),
            json.dumps(wallet.metadata, ensure_ascii=False, default=str),
        )

    @staticmethod
    def _row_to_wallet(row: sqlite3.Row) -> WalletRecord:
        try:
            label = WalletLabel(row["label"])
        except ValueError:
            label = WalletLabel.UNKNOWN
        return WalletRecord(
            address=row["address"],
            label=label,
            risk_score=float(row["risk_score"] or 0),
            confidence=float(row["confidence"] or 0),
            balance_sol=float(row["balance_sol"] or 0),
            first_seen=WalletDatabase._datetime_from_db(row["first_seen"]),
            last_seen=WalletDatabase._datetime_from_db(row["last_seen"]),
            tags=json.loads(row["tags"] or "[]"),
            metadata=json.loads(row["metadata"] or "{}"),
        )

    def _commit_if(self, commit: Optional[bool]) -> None:
        should_commit = self.config.auto_commit if commit is None else commit
        if should_commit:
            self.connection.commit()
            self.statistics["commits"] += 1
            self.statistics["last_commit"] = datetime.now(timezone.utc)

    def save_wallet(
        self,
        wallet: WalletRecord,
        *,
        validate: bool = True,
        overwrite: bool = True,
        commit: Optional[bool] = None,
    ) -> WalletRecord:
        self._ensure_open()
        if validate:
            wallet.address = self.validate_wallet(wallet.address)
        existing = self.load_wallet(wallet.address, use_cache=False)
        if existing is not None and not overwrite:
            return existing
        now = datetime.now(timezone.utc)
        wallet.first_seen = wallet.first_seen or (existing.first_seen if existing else now)
        wallet.last_seen = now
        try:
            self.connection.execute(
                """INSERT INTO wallets
                (address,label,risk_score,confidence,balance_sol,first_seen,last_seen,tags,metadata)
                VALUES (?,?,?,?,?,?,?,?,?)
                ON CONFLICT(address) DO UPDATE SET
                    label=excluded.label, risk_score=excluded.risk_score,
                    confidence=excluded.confidence, balance_sol=excluded.balance_sol,
                    last_seen=excluded.last_seen, tags=excluded.tags, metadata=excluded.metadata""",
                self._wallet_to_row(wallet),
            )
            self._commit_if(commit)
        except Exception:
            self.connection.rollback()
            raise
        committed = self.config.auto_commit if commit is None else commit
        if committed and self.config.enable_cache:
            self.wallet_cache[wallet.address] = wallet
            self.cache_expiry[wallet.address] = time.monotonic() + self.config.cache_ttl
        self.statistics["writes"] += 1
        self.statistics["wallets"] = max(self.statistics["wallets"], self.wallet_count())
        return wallet

    def save_wallets(
        self,
        wallets: Iterable[WalletRecord],
        *,
        validate: bool = True,
        overwrite: bool = True,
        batch_size: Optional[int] = None,
        commit: bool = True,
    ) -> int:
        self._ensure_open()
        items = list(wallets)
        if not items:
            return 0
        batch_size = batch_size or self.config.batch_size
        if batch_size < 1:
            raise ValueError("batch_size must be at least 1")
        now = datetime.now(timezone.utc)
        sql = """INSERT INTO wallets
            (address,label,risk_score,confidence,balance_sol,first_seen,last_seen,tags,metadata)
            VALUES (?,?,?,?,?,?,?,?,?)
            ON CONFLICT(address) DO UPDATE SET
                label=excluded.label, risk_score=excluded.risk_score,
                confidence=excluded.confidence, balance_sol=excluded.balance_sol,
                last_seen=excluded.last_seen, tags=excluded.tags, metadata=excluded.metadata"""
        written = 0
        committed_wallets: List[WalletRecord] = []
        try:
            self.connection.execute("BEGIN")
            for start in range(0, len(items), batch_size):
                batch = items[start:start + batch_size]
                rows = []
                to_cache = []
                for wallet in batch:
                    if validate:
                        wallet.address = self.validate_wallet(wallet.address)
                    if not overwrite and self.wallet_exists(wallet.address):
                        continue
                    wallet.first_seen = wallet.first_seen or now
                    wallet.last_seen = now
                    rows.append(self._wallet_to_row(wallet))
                    to_cache.append(wallet)
                if rows:
                    self.connection.executemany(sql, rows)
                    written += len(rows)
                    committed_wallets.extend(to_cache)
            if commit:
                self.connection.commit()
                self.statistics["commits"] += 1
                self.statistics["last_commit"] = datetime.now(timezone.utc)
                if self.config.enable_cache:
                    for wallet in committed_wallets:
                        self.wallet_cache[wallet.address] = wallet
                        self.cache_expiry[wallet.address] = time.monotonic() + self.config.cache_ttl
        except Exception as exc:
            self.connection.rollback()
            raise RuntimeError("save_wallets() failed; transaction rolled back") from exc
        self.statistics["writes"] += written
        self.statistics["wallets"] = self.wallet_count()
        self.statistics["cache_entries"] = len(self.wallet_cache)
        return written

    def load_wallet(
        self,
        address: WalletAddress,
        *,
        use_cache: bool = True,
        refresh_cache: bool = True,
    ) -> Optional[WalletRecord]:
        self._ensure_open()
        address = self.validate_wallet(address)
        now = time.monotonic()
        if use_cache and self.config.enable_cache:
            cached = self.wallet_cache.get(address)
            expires = self.cache_expiry.get(address, 0)
            if cached is not None and expires > now:
                self.statistics["cache_hits"] += 1
                return cached
            if cached is not None:
                self.wallet_cache.pop(address, None)
                self.cache_expiry.pop(address, None)
        self.statistics["cache_misses"] += 1
        row = self.connection.execute("SELECT * FROM wallets WHERE address=?", (address,)).fetchone()
        self.statistics["reads"] += 1
        if row is None:
            return None
        wallet = self._row_to_wallet(row)
        if refresh_cache and self.config.enable_cache:
            if len(self.wallet_cache) >= self.config.max_cache_items:
                oldest_key = next(iter(self.wallet_cache), None)
                if oldest_key is not None:
                    self.wallet_cache.pop(oldest_key, None)
                    self.cache_expiry.pop(oldest_key, None)
            self.wallet_cache[address] = wallet
            self.cache_expiry[address] = now + self.config.cache_ttl
        return wallet

    def load_wallets(self, *, limit: Optional[int] = None, offset: int = 0) -> List[WalletRecord]:
        self._ensure_open()
        limit = self.config.page_size if limit is None else max(1, int(limit))
        rows = self.connection.execute(
            "SELECT * FROM wallets ORDER BY address LIMIT ? OFFSET ?", (limit, max(0, int(offset)))
        ).fetchall()
        self.statistics["reads"] += len(rows)
        return [self._row_to_wallet(row) for row in rows]

    def wallet_exists(self, address: WalletAddress) -> bool:
        self._ensure_open()
        address = self.validate_wallet(address)
        if address in self.wallet_cache and self.cache_expiry.get(address, 0) > time.monotonic():
            return True
        row = self.connection.execute("SELECT 1 FROM wallets WHERE address=? LIMIT 1", (address,)).fetchone()
        return row is not None

    def update_wallet(self, address: WalletAddress, **updates: Any) -> Optional[WalletRecord]:
        wallet = self.load_wallet(address)
        if wallet is None:
            return None
        allowed = {"label", "risk_score", "confidence", "balance_sol", "tags", "metadata"}
        for key, value in updates.items():
            if key not in allowed:
                raise ValueError(f"Unsupported wallet field: {key}")
            if key == "label" and isinstance(value, str):
                value = WalletLabel(value)
            setattr(wallet, key, value)
        result = self.save_wallet(wallet, overwrite=True)
        self.statistics["updates"] += 1
        return result

    def delete_wallet(self, address: WalletAddress, *, commit: Optional[bool] = None) -> bool:
        self._ensure_open()
        address = self.validate_wallet(address)
        try:
            cursor = self.connection.execute("DELETE FROM wallets WHERE address=?", (address,))
            self._commit_if(commit)
        except Exception:
            self.connection.rollback()
            raise
        committed = self.config.auto_commit if commit is None else commit
        if committed:
            self.wallet_cache.pop(address, None)
            self.cache_expiry.pop(address, None)
        self.statistics["deletes"] += cursor.rowcount
        return cursor.rowcount > 0

    def load_or_create_wallet(self, address: WalletAddress, **defaults: Any) -> WalletRecord:
        existing = self.load_wallet(address)
        if existing is not None:
            return existing
        return self.save_wallet(WalletRecord(address=self.validate_wallet(address), **defaults))

    def get_wallet(self, address: WalletAddress) -> Optional[WalletRecord]:
        return self.load_wallet(address)

    def save_wallet_batch(self, wallets: Iterable[WalletRecord], **kwargs: Any) -> int:
        return self.save_wallets(wallets, **kwargs)

    def wallet_count(self) -> int:
        self._ensure_open()
        return int(self.connection.execute("SELECT COUNT(*) FROM wallets").fetchone()[0])

    def save_transaction(self, transaction: TransactionRecord, *, commit: Optional[bool] = None) -> TransactionRecord:
        self._ensure_open()
        try:
            self.connection.execute(
                """INSERT INTO transactions
                (signature,slot,timestamp,sender,receiver,amount,token_mint,program_id,fee,success,metadata)
                VALUES (?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(signature) DO UPDATE SET slot=excluded.slot, timestamp=excluded.timestamp,
                sender=excluded.sender, receiver=excluded.receiver, amount=excluded.amount,
                token_mint=excluded.token_mint, program_id=excluded.program_id, fee=excluded.fee,
                success=excluded.success, metadata=excluded.metadata""",
                (transaction.signature, transaction.slot, transaction.timestamp, transaction.sender,
                 transaction.receiver, transaction.amount, transaction.token_mint, transaction.program_id,
                 transaction.fee, int(transaction.success), json.dumps(transaction.metadata, default=str)),
            )
            self._commit_if(commit)
        except Exception:
            self.connection.rollback()
            raise
        self.transaction_cache[transaction.signature] = transaction
        self.statistics["writes"] += 1
        return transaction

    def load_transaction(self, signature: Signature) -> Optional[TransactionRecord]:
        self._ensure_open()
        cached = self.transaction_cache.get(signature)
        if cached is not None:
            self.statistics["cache_hits"] += 1
            return cached
        row = self.connection.execute("SELECT * FROM transactions WHERE signature=?", (signature,)).fetchone()
        self.statistics["reads"] += 1
        if row is None:
            return None
        transaction = TransactionRecord(
            signature=row["signature"], slot=row["slot"], timestamp=row["timestamp"],
            sender=row["sender"], receiver=row["receiver"], amount=row["amount"],
            token_mint=row["token_mint"], program_id=row["program_id"], fee=row["fee"],
            success=bool(row["success"]), metadata=json.loads(row["metadata"] or "{}"),
        )
        self.transaction_cache[signature] = transaction
        return transaction

    def transaction_count(self) -> int:
        self._ensure_open()
        return int(self.connection.execute("SELECT COUNT(*) FROM transactions").fetchone()[0])

    def cache_status(self, key: str) -> CacheState:
        if key not in self.cache_expiry:
            return CacheState.MISSING
        return CacheState.VALID if self.cache_expiry[key] > time.monotonic() else CacheState.EXPIRED

    def cleanup_cache(self) -> int:
        now = time.monotonic()
        expired = [key for key, expires in self.cache_expiry.items() if expires <= now]
        for key in expired:
            self.cache_expiry.pop(key, None)
            self.wallet_cache.pop(key, None)
        self.statistics["cache_entries"] = len(self.wallet_cache)
        return len(expired)

    def backup(self, destination: str | Path) -> Path:
        self._ensure_open()
        target = Path(destination).expanduser()
        target.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(str(target)) as backup_connection:
            self.connection.backup(backup_connection)
        self.stats.last_backup = datetime.now(timezone.utc)
        self.statistics["last_backup"] = self.stats.last_backup
        return target

    def summary(self) -> Dict[str, Any]:
        self._ensure_open()
        self.stats.wallets = self.wallet_count()
        self.stats.transactions = self.transaction_count()
        self.stats.cache_entries = len(self.wallet_cache)
        self.stats.uptime_seconds = time.time() - self.stats.start_time
        self.statistics["uptime"] = self.stats.uptime_seconds
        return {"database": dict(self.statistics), "stats": self.stats}

    def close(self) -> None:
        if self.connection is not None:
            try:
                self.connection.commit()
            finally:
                self.connection.close()
                self.connection = None
                self.cursor = None
                self.statistics["connected"] = False

    def __enter__(self) -> "WalletDatabase":
        self._ensure_open()
        return self

    def __exit__(self, exc_type, exc, traceback) -> None:
        if self.connection is not None:
            if exc_type is None:
                self.connection.commit()
            else:
                self.connection.rollback()
            self.close()
