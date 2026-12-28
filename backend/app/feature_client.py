"""Fixed Sarvam operations for discovery, adaptation and journal dictation."""

import asyncio
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import SecretStr

type Operation = Literal["embeddings", "systemone", "dictate"]
URLS = {op: f"https://api.sarvam.ai/v2/{op}" for op in ("embeddings", "systemone", "dictate")}


class FeatureClient:
    def __init__(self, key: SecretStr, transport: httpx.AsyncBaseTransport | None = None):
        self._key = key
        self._transport = transport
        self.tokens = {"embeddings": 0, "systemone": 0}
        self.audio_ms = 0

    async def post(self, op: Operation, body: dict, clip: bytes | None = None) -> bytes:
        key = self._key.get_secret_value()
        options = (
            {"json": body}
            if clip is None
            else {"data": body, "files": {"file": ("journal.wav", clip, "audio/wav")}}
        )
        async with (
            asyncio.timeout(15),
            httpx.AsyncClient(
                transport=self._transport,
                timeout=httpx.Timeout(12, connect=4),
                follow_redirects=False,
                trust_env=False,
            ) as client,
        ):
            async with client.stream(
                "POST",
                URLS[op],
                headers={"api-subscription-key": key, "accept-encoding": "identity"},
                **options,
            ) as response:
                if response.status_code in (401, 402, 403, 429):
                    raise HTTPException(503, "Check Sarvam access, credits and provider limits.")
                if (
                    response.status_code != 200
                    or response.headers.get("content-encoding", "identity") != "identity"
                ):
                    raise ValueError("Unexpected provider status")
                limit = 400000 if op == "embeddings" else 32768
                data = bytearray()
                async for block in response.aiter_bytes(8192):
                    if len(data) + len(block) > limit:
                        raise ValueError("Oversized response")
                    data.extend(block)
                return bytes(data)

    def private_output(self, value: str) -> bool:
        return self._key.get_secret_value() in value
