"""Posts from tracked X accounts through the official X API (paid per post read)."""

from __future__ import annotations

import asyncio
import time
from datetime import datetime

from config.settings import get_settings
from trackers import sources
from trackers.net import Cache, UpstreamError, request_json

REFRESH_SECONDS = 60
MAX_QUERY = 512

# One entry per search query: newest post id seen, posts so far, time of last read.
_queries = Cache(100)
# Two requests at once must not leave the second with an empty list while the first is still reading.
_lock = asyncio.Lock()

# The long-standing parameter names first, then the newer "post" names.
FIELD_STYLES = (
    {"expansions": "author_id,referenced_tweets.id", "tweet.fields": "created_at,referenced_tweets", "user.fields": "username"},
    {"expansions": "author_id,referenced_posts", "post.fields": "created_at", "user.fields": "username"},
)


def build_queries(handles: list[str]) -> list[str]:
    queries, current = [], ""
    for handle in sorted({h.lower() for h in handles}):
        part = f"from:{handle}"
        joined = f"{current} OR {part}" if current else part
        if len(joined) > MAX_QUERY:
            queries.append(current)
            current = part
        else:
            current = joined
    return queries + [current] if current else queries


def parse_posts(body: dict) -> list[dict]:
    includes = body.get("includes") or {}
    users = {u["id"]: u.get("username") for u in includes.get("users", [])}
    referenced = {p["id"]: p for p in includes.get("tweets", []) + includes.get("posts", [])}
    posts = []
    for post in body.get("data") or []:
        handle = users.get(post.get("author_id"))
        if not handle:
            continue
        refs = {r["type"]: r["id"] for r in post.get("referenced_tweets") or post.get("referenced_posts") or []}
        kind = next((name for ref, name in (("retweeted", "repost"), ("quoted", "quote"), ("replied_to", "reply")) if ref in refs), "tweet")
        original = referenced.get(refs.get("retweeted") or refs.get("quoted"))
        quoted = None
        if original:
            author = users.get(original.get("author_id"))
            quoted = f"@{author}: {original.get('text', '')}" if author else original.get("text")
        text = post.get("text", "")
        if kind == "repost" and quoted:
            text = "Reposted"  # the search result only carries a cut-off "RT @..." copy
        created = post.get("created_at")
        posts.append({
            "id": post["id"],
            "handle": handle,
            "type": kind,
            "text": text,
            "quoted": quoted,
            "at": int(datetime.fromisoformat(created.replace("Z", "+00:00")).timestamp() * 1000) if created else 0,
            "url": f"https://x.com/{handle}/status/{post['id']}",
        })
    return posts


async def _search(query: str, since_id: str | None) -> dict:
    headers = {"Authorization": f"Bearer {get_settings().X_BEARER_TOKEN}"}
    params = {"query": query, "max_results": 100 if since_id else 20}
    if since_id:
        params["since_id"] = since_id
    failure: UpstreamError | None = None
    for style in FIELD_STYLES:
        try:
            return await request_json("X API", "GET", f"{sources.X_API_URL}/2/tweets/search/recent",
                                      params={**params, **style}, headers=headers, retries=0)
        except UpstreamError as exc:
            if exc.status != 400:
                raise
            failure = exc
    raise failure  # type: ignore[misc]


async def recent_posts(handles: list[str]) -> dict:
    if not get_settings().X_BEARER_TOKEN:
        return {"configured": False, "posts": [], "errors": []}

    posts: list[dict] = []
    errors: list[str] = []
    async with _lock:
        for query in build_queries(handles):
            state = _queries.get(query) or {"newest": None, "posts": [], "read_at": 0.0}
            if time.monotonic() - state["read_at"] >= REFRESH_SECONDS:
                state["read_at"] = time.monotonic()  # set first so a failure is not retried at once
                _queries.set(query, state)
                try:
                    body = await _search(query, state["newest"])
                    known = {p["id"] for p in state["posts"]}
                    fresh = [p for p in parse_posts(body) if p["id"] not in known]
                    state["posts"] = sorted(fresh + state["posts"], key=lambda p: -p["at"])[:100]
                    state["newest"] = (body.get("meta") or {}).get("newest_id") or state["newest"]
                    state["error"] = None
                except UpstreamError as exc:
                    if exc.status == 400:
                        state["newest"] = None  # an old since_id is rejected after 7 days
                    state["error"] = str(exc)
            if state.get("error"):
                errors.append(state["error"])
            posts += state["posts"]
    return {"configured": True, "posts": sorted(posts, key=lambda p: -p["at"])[:100], "errors": errors}
