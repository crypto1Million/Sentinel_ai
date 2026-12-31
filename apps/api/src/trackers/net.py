"""HTTP, JSON-RPC and a small cache.

Provider URLs can contain API keys, so errors raised here never include a URL.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict
from typing import Any

import httpx

from config.settings import get_settings

# httpx logs every request URL at INFO level, which would write keys to the log.
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


class UpstreamError(Exception):
    """A provider failed. The message is safe to show in the browser."""

    def __init__(self, message: str, code: int | None = None, status: int | None = None):
        super().__init__(message)
        self.code = code
        self.status = status


_clients: dict[tuple[int, bool], httpx.AsyncClient] = {}


def _client(ipv4_only: bool) -> httpx.AsyncClient:
    key = (id(asyncio.get_running_loop()), ipv4_only)
    if key not in _clients:
        timeout = httpx.Timeout(get_settings().HTTP_TIMEOUT_SECONDS, connect=get_settings().HTTP_CONNECT_TIMEOUT_SECONDS)
        transport = httpx.AsyncHTTPTransport(local_address="0.0.0.0") if ipv4_only else None
        _clients[key] = httpx.AsyncClient(timeout=timeout, transport=transport)
    return _clients[key]


async def request_json(source: str, method: str, url: str, *, ipv4_only: bool = False, retries: int = 2, **kwargs: Any) -> Any:
    for attempt in range(retries + 1):
        try:
            response = await _client(ipv4_only).request(method, url, **kwargs)
        except httpx.HTTPError:
            if attempt < retries:
                await asyncio.sleep(0.5 * (attempt + 1))
                continue
            raise UpstreamError(f"Could not reach {source}.") from None

        if response.status_code == 429 or response.status_code >= 500:
            if attempt < retries:
                wait = response.headers.get("retry-after", "")
                await asyncio.sleep(min(float(wait), 5.0) if wait.isdigit() else 1.0 * (attempt + 1))
                continue
            reason = "rate limit reached" if response.status_code == 429 else f"HTTP {response.status_code}"
            raise UpstreamError(f"{source}: {reason}.", status=response.status_code)
        if response.status_code in (401, 403):
            raise UpstreamError(f"{source} rejected the request. Check the API key and plan.", status=response.status_code)
        try:
            body = response.json()
        except ValueError:
            raise UpstreamError(f"{source} returned HTTP {response.status_code} without JSON.", status=response.status_code) from None
        # JSON-RPC reports its own errors in the body, sometimes with HTTP 400.
        if response.status_code >= 400 and not (isinstance(body, dict) and "jsonrpc" in body):
            raise UpstreamError(f"{source} returned HTTP {response.status_code}.", status=response.status_code)
        return body
    raise UpstreamError(f"{source} did not answer.")


async def rpc(source: str, url: str, method: str, params: list[Any]) -> Any:
    body = await request_json(source, "POST", url, json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    if body.get("error"):
        error = body["error"]
        raise UpstreamError(f"{source}: {str(error.get('message', 'RPC error'))[:120]}", code=error.get("code"))
    return body.get("result")


class Cache:
    """Least-recently-used cache where every entry can expire."""

    def __init__(self, size: int = 2000):
        self.size = size
        self.items: OrderedDict[Any, tuple[float, Any]] = OrderedDict()

    def get(self, key: Any) -> Any:
        item = self.items.get(key)
        if item is None:
            return None
        if item[0] < time.monotonic():
            del self.items[key]
            return None
        self.items.move_to_end(key)
        return item[1]

    def set(self, key: Any, value: Any, ttl: float = float("inf")) -> None:
        self.items[key] = (time.monotonic() + ttl, value)
        self.items.move_to_end(key)
        while len(self.items) > self.size:
            self.items.popitem(last=False)
