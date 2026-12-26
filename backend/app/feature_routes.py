"""Local-only contracts. Counters are process aggregates with no content or identifiers."""

import asyncio
from contextlib import asynccontextmanager
from typing import Annotated, Literal

import httpx
from fastapi import FastAPI, Header, HTTPException, Request

from .adaptation import SAFETY, Decision, decide
from .dictation import Draft, compose
from .discovery import Discovery, Query, Ranked, Search
from .feature_client import FeatureClient
from .models import Language, Mode
from .planning import Strict
from .voice import validate_wav


class Sample(Strict):
    mode: Literal["mock"]


def register_features(
    api: FastAPI, mode: Mode, client: FeatureClient | None, voice_enabled: bool, budget
):
    limits = {
        name: budget(rate, ceiling if mode == "live" else None)
        for name, rate, ceiling in (("search", 6, 30), ("adapt", 5, 20), ("dictate", 3, 10))
    }
    discovery = Discovery()

    def guard(name, expected):
        if expected != mode:
            raise HTTPException(409, "Reload to confirm provider mode.")
        if (mode == "live") != (client is not None) or (name == "dictate" and not voice_enabled):
            raise HTTPException(503, "Feature unavailable. Check backend configuration.")
        limits[name].acquire()

    @asynccontextmanager
    async def boundary():
        try:
            async with asyncio.timeout(16):
                yield
        except HTTPException:
            raise
        except (TimeoutError, httpx.TimeoutException):
            raise HTTPException(504, "Request timed out. Check usage before retrying.") from None
        except Exception:
            raise HTTPException(502, "Unable to verify the result. No changes made.") from None

    @api.get("/api/features/usage")
    async def usage():
        return {
            "mode": mode,
            "features": {
                k: {"attempts": v.total, "ceiling": v.ceiling, "per_minute": v.per_minute}
                for k, v in limits.items()
            },
            "reported_tokens": client.tokens if client else {},
            "reported_audio_ms": client.audio_ms if client else 0,
            "catalog_cached": discovery.library is not None,
        }

    @api.post("/api/exercises/search")
    async def search(body: Search) -> Ranked:
        guard("search", body.mode)
        async with boundary():
            return await discovery.rank(body, client)

    @api.post("/api/plan/adapt")
    async def classify(body: Query) -> Decision:
        # A local caution never consumes an allowance, even after the live cap.
        if body.mode == mode and SAFETY.search(body.query):
            return Decision(mode=mode, intent="safety", status="safety", probability=None)
        guard("adapt", body.mode)
        async with boundary():
            return await decide(body, client)

    @api.post("/api/journal/sample")
    async def sample(body: Sample) -> Draft:
        guard("dictate", body.mode)
        return Draft(
            mode="mock",
            language=Language.English,
            text="My squats felt steady. I took extra rest between sets of curls.",
        )

    @api.post("/api/journal/dictate")
    async def dictate(
        request: Request,
        language: Annotated[Language, Header(alias="X-RepSense-Language")],
        expected: Annotated[Mode, Header(alias="X-RepSense-Mode")],
    ) -> Draft:
        if mode != "live" or expected != mode:
            raise HTTPException(409, "Use mock samples or reload.")
        try:
            clip = validate_wav(await request.body(), recording=True)
        except (ValueError, OSError):
            raise HTTPException(
                422, "Send a mono 16 kHz PCM WAV clip of 0.2 to 6 seconds."
            ) from None
        guard("dictate", expected)
        async with boundary():
            return await compose(client, language, clip)
