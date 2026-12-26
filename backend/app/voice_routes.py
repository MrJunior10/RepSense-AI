"""Same-origin voice contracts. Inputs and upstream failures stay out of errors."""

import os
from typing import TYPE_CHECKING, Annotated

from fastapi import FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from .models import Language, Mode
from .voice import SampleRequest, SpeechRequest, VoiceError, VoiceProvider, validate_wav

if TYPE_CHECKING:
    from .main import RateLimit


def allowance(name: str, default: int) -> int:
    value = os.getenv(name, str(default))
    if not value.isascii() or not value.isdigit() or len(value) > 3 or not 1 <= int(value) <= 100:
        raise RuntimeError(f"{name} must be between 1 and 100.")
    return int(value)


def register_voice(
    api: FastAPI,
    mode: Mode,
    voice: VoiceProvider | None,
    llm: "RateLimit",
    budget: type["RateLimit"],
):
    stt = budget(4, allowance("REPSENSE_STT_LIMIT", 12))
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

    @api.post("/api/voice/transcribe")
    async def transcribe(
        request: Request,
        language: Annotated[Language, Header(alias="X-RepSense-Language")],
        expected: Annotated[Mode, Header(alias="X-RepSense-Mode")],
    ):
        service = require(expected)
        if mode != "live":
            raise HTTPException(409, "Use mock samples.")
        try:
            clip = validate_wav(await request.body(), recording=True)
        except (ValueError, OSError):
            raise HTTPException(
                422, "Send a mono 16 kHz PCM WAV clip of 0.2 to 6 seconds."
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
