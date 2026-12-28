"""Same-origin voice contracts. Inputs and upstream failures stay out of errors."""

import os
from typing import TYPE_CHECKING, Annotated

from fastapi import FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from .models import Language, Mode
from .voice import (
    MAX_CLIP,
    RATE,
    SampleRequest,
    SpeechRequest,
    VoiceError,
    VoiceProvider,
    validate_wav,
)

if TYPE_CHECKING:
    from .main import RateLimit


def allowance(name: str, default: int) -> int:
    value = os.getenv(name, str(default))
    if not value.isascii() or not value.isdigit() or len(value) > 3 or not 1 <= int(value) <= 100:
        raise RuntimeError(f"{name} must be between 1 and 100.")
    return int(value)


def setting(suffix: str, default: int, minimum: int, maximum: int) -> int:
    name = "REPSENSE_DISCUSSION_" + suffix
    value = os.getenv(name, str(default))
    if not (
        value.isascii() and value.isdigit() and len(value) <= 3 and minimum <= int(value) <= maximum
    ):
        raise RuntimeError(f"{name} must be between {minimum} and {maximum}.")
    return int(value)


def register_voice(
    api: FastAPI,
    mode: Mode,
    voice: VoiceProvider | None,
    llm: "RateLimit",
    budget: type["RateLimit"],
):
    discussion = (
        {
            "turns": setting("TURNS", 8, 1, 12),
            "seconds": setting("SECONDS", 300, 60, 600),
            "silence": setting("SILENCE", 25, 15, 45),
            "phrase": setting("PHRASE", 10, 6, 12),
        }
        if mode == "live" and voice
        else None
    )
    stt = budget(setting("RPM", 6, 1, 8) if discussion else 4, allowance("REPSENSE_STT_LIMIT", 12))
    tts = budget(8, allowance("REPSENSE_TTS_LIMIT", 24))
    if voice and voice.mode != mode:
        raise RuntimeError("Voice and coach modes must agree.")

    def require(expected: Mode) -> VoiceProvider:
        if expected != mode:
            raise HTTPException(409, "Mode changed. Reload before continuing.")
        if voice is None:
            raise HTTPException(503, "Voice is disabled.")
        return voice

    @api.exception_handler(VoiceError)
    async def unavailable(request: Request, error: VoiceError):
        messages = {
            402: "Speech credits exhausted.",
            429: "Speech request limit reached.",
            503: "Speech unavailable.",
            504: "Speech timed out.",
        }
        return JSONResponse(
            {"detail": messages.get(error.status, "Speech request failed.")},
            status_code=error.status,
        )

    @api.get("/api/voice")
    async def status():
        return {
            "enabled": voice is not None,
            **({"discussion": discussion} if discussion else {}),
            "mode": mode,
            "settings": voice.settings if voice else None,
            "attempts": {"stt": stt.total, "tts": tts.total, "llm": llm.total},
        }

    @api.post("/api/voice/sample")
    async def sample(body: SampleRequest):
        service = require(body.mode)
        stt.acquire()
        result = await service.transcribe(body.language, None, body.sample)
        return {"transcript": result.transcript, "mode": mode, "language": body.language}

    @api.post("/api/voice/discussion")
    @api.post("/api/voice/transcribe")
    async def transcribe(
        request: Request,
        language: Annotated[Language, Header(alias="X-RepSense-Language")],
        expected: Annotated[Mode, Header(alias="X-RepSense-Mode")],
    ):
        service = require(expected)
        if mode != "live":
            raise HTTPException(409, "Use mock samples.")
        extended = discussion and request.scope["path"] == "/api/voice/discussion"
        maximum = 44 + RATE * 2 * discussion["phrase"] if extended else MAX_CLIP
        try:
            clip = validate_wav(await request.body(), recording=True, clip_limit=maximum)
        except (ValueError, OSError):
            raise HTTPException(
                422, "Send a mono 16 kHz PCM WAV within the displayed duration limit."
            ) from None
        stt.acquire()
        try:
            result = await service.transcribe(language, clip)
        except VoiceError:
            raise
        except Exception:
            raise VoiceError(502) from None
        return {"transcript": result.transcript, "mode": mode, "language": language}

    @api.post("/api/voice/synthesize")
    async def synthesize(body: SpeechRequest):
        service = require(body.mode)
        tts.acquire()
        try:
            audio = await service.synthesize(body)
        except VoiceError:
            raise
        except Exception:
            raise VoiceError(502) from None
        return Response(
            audio,
            media_type="audio/wav",
            headers={"X-RepSense-Mode": mode, "X-Content-Type-Options": "nosniff"},
        )
