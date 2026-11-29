from __future__ import annotations

import logging
from typing import TypeVar

from redis.asyncio import Redis

from config.settings import get_settings
from state.models import (
    DeveloperState,
    LaunchpadState,
    PoolState,
    TokenState,
    WalletState,
)

logger = logging.getLogger("sentinel.state.redis")

T = TypeVar(
    "T",
    TokenState,
    PoolState,
    WalletState,
    DeveloperState,
    LaunchpadState,
)


class RedisStateStore:
    def __init__(
        self,
        redis: Redis | None = None,
    ) -> None:
        settings = get_settings()

        self.redis = redis or Redis.from_url(
            self._redis_url(settings),
            decode_responses=True,
            health_check_interval=30,
        )

        self.prefix = settings.REDIS_STREAM_PREFIX

    @staticmethod
    def _redis_url(settings) -> str:
        if settings.REDIS_PASSWORD:
            return (
                f"redis://:{settings.REDIS_PASSWORD}@"
                f"{settings.REDIS_HOST}:{settings.REDIS_PORT}/"
                f"{settings.REDIS_DB}"
            )

        return (
            f"redis://{settings.REDIS_HOST}:"
            f"{settings.REDIS_PORT}/{settings.REDIS_DB}"
        )

    def _key(
        self,
        entity_type: str,
        chain: str,
        entity_id: str,
    ) -> str:
        return (
            f"{self.prefix}:state:"
            f"{entity_type}:{chain}:{entity_id}"
        )

    async def get(
        self,
        *,
        entity_type: str,
        chain: str,
        entity_id: str,
        model_type: type[T],
    ) -> T | None:
        payload = await self.redis.get(
            self._key(entity_type, chain, entity_id)
        )

        if payload is None:
            return None

        return model_type.model_validate_json(payload)

    async def save(
        self,
        *,
        entity_type: str,
        chain: str,
        entity_id: str,
        state: T,
    ) -> T:
        key = self._key(entity_type, chain, entity_id)
        payload = state.model_dump_json(exclude_none=False)

        await self.redis.set(key, payload)
        return state

    async def list(
        self,
        *,
        entity_type: str,
        chain: str,
        model_type: type[T],
        max_items: int = 10_000,
    ) -> list[T]:
        """
        Enumerate current entity records using SCAN, never KEYS.

        The returned collection is capped to protect the API and worker
        from unbounded memory use. The caller sorts/paginates the result.
        """
        pattern = self._key(
            entity_type,
            chain,
            "*",
        )

        keys: list[str] = []
        seen: set[str] = set()

        async for key in self.redis.scan_iter(
            match=pattern,
            count=500,
        ):
            key = str(key)
            if key in seen:
                continue

            seen.add(key)
            keys.append(key)

            if len(keys) >= max(1, max_items):
                break

        output: list[T] = []
        batch_size = 250

        for start in range(0, len(keys), batch_size):
            batch = keys[start:start + batch_size]
            values = await self.redis.mget(*batch)

            for value in values:
                if not value:
                    continue

                try:
                    output.append(
                        model_type.model_validate_json(value)
                    )
                except Exception:
                    logger.exception(
                        "Skipping malformed canonical Redis state: %s",
                        entity_type,
                    )

        return output

    async def delete(
        self,
        *,
        entity_type: str,
        chain: str,
        entity_id: str,
    ) -> None:
        await self.redis.delete(
            self._key(entity_type, chain, entity_id)
        )

    async def ping(self) -> bool:
        try:
            return bool(await self.redis.ping())
        except Exception:
            logger.exception("Redis state-store ping failed")
            return False

    async def close(self) -> None:
        await self.redis.aclose()
