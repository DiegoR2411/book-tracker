from collections import deque
from collections.abc import Callable
from math import ceil
from threading import Lock
import time

from fastapi import HTTPException, Request, status

from app.core.config import settings

MAX_TRACKED_KEYS = 10_000


class SlidingWindowRateLimiter:
    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self._clock = clock
        self._events: dict[tuple[str, str], deque[float]] = {}
        self._lock = Lock()

    def check(
        self,
        scope: str,
        client_id: str,
        max_requests: int,
        window_seconds: int,
    ) -> tuple[bool, int]:
        now = self._clock()
        cutoff = now - window_seconds
        key = (scope, client_id)

        with self._lock:
            if len(self._events) >= MAX_TRACKED_KEYS and key not in self._events:
                self._prune_expired(now, window_seconds)

            bucket = self._events.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                retry_after = max(1, ceil(window_seconds - (now - bucket[0])))
                return False, retry_after

            bucket.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._events.clear()

    def _prune_expired(self, now: float, window_seconds: int) -> None:
        cutoff = now - window_seconds
        stale_keys = [
            key
            for key, bucket in self._events.items()
            if not bucket or bucket[-1] <= cutoff
        ]
        for key in stale_keys:
            del self._events[key]


limiter = SlidingWindowRateLimiter()


def get_client_ip(request: Request, trust_proxy_headers: bool | None = None) -> str:
    use_proxy = (
        settings.trust_proxy_headers
        if trust_proxy_headers is None
        else trust_proxy_headers
    )
    if use_proxy:
        forwarded_for = request.headers.get("x-forwarded-for")
        if forwarded_for:
            first_ip = forwarded_for.split(",", 1)[0].strip()
            if first_ip:
                return first_ip

    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def rate_limit(scope: str, max_requests: int, window_seconds: int):
    def dependency(request: Request) -> None:
        if not settings.rate_limit_enabled:
            return
        client_ip = get_client_ip(request)
        allowed, retry_after = limiter.check(
            scope=scope,
            client_id=client_ip,
            max_requests=max_requests,
            window_seconds=window_seconds,
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again later.",
                headers={"Retry-After": str(retry_after)},
            )

    return dependency
