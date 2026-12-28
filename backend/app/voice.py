"""Bounded, memory-only speech providers. No automatic requests, retries or logging."""

import asyncio
import base64
import io
import json
import math
import struct
import wave
from typing import Literal, Protocol

import httpx
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

from .models import Language, Mode

RATE = 16_000
MAX_CLIP = 44 + RATE * 2 * 6
MAX_DISCUSSION = 44 + RATE * 2 * 12
MAX_PLAYBACK = 44 + RATE * 2 * 90
STT_MODEL = "saaras:v4"
SPEAKERS = {
    "bulbul:v4-flash": ("shubh_enhi_ads", "simran_en_customer"),
    "bulbul:v3": ("shubh", "ritu"),
}
# REST STT and TTS share od-IN. The application's Odia identifier is or.
CODES = {lang: ("od-IN" if lang == Language.Odia else f"{lang.value}-IN") for lang in Language}

SAMPLES = {
    "pause": "Pause workout",
    "resume": "Resume workout",
    "done": "How many repetitions have I completed?",
    "left": "How many repetitions remain?",
    "status": "What is my current workout status?",
    "mute": "Mute coach",
    "question": "How can I improve my squat form?",
}


class VoiceError(Exception):
    def __init__(self, status: int):
        self.status = status
        super().__init__("Speech service unavailable")


class VoiceSettings(BaseModel):
    model: str = "bulbul:v4-flash"
    speaker: str = "shubh_enhi_ads"

    @classmethod
    def checked(cls, model: str, speaker: str | None):
        if model not in SPEAKERS or (speaker is not None and speaker not in SPEAKERS[model]):
            raise RuntimeError("Unsupported speech model or speaker combination.")
        return cls(model=model, speaker=speaker or SPEAKERS[model][0])


def clean_text(value: str) -> str:
    if any(not c.isprintable() and c not in "\r\n\t\u200c\u200d" for c in value) or not any(
        c.isalnum() for c in value
    ):
        raise ValueError("Invalid speech text")
    return value.strip()


class SpeechRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Mode
    language: Language
    text: str = Field(min_length=1, max_length=800)
    validate_text = field_validator("text")(clean_text)


class SampleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["mock"]
    language: Language
    sample: Literal["pause", "resume", "done", "left", "status", "mute", "question"]


class Transcription(BaseModel):
    transcript: str = Field(min_length=1, max_length=500)
    language_code: str
    validate_text = field_validator("transcript")(clean_text)


def wav(pcm: bytes) -> bytes:
    out = io.BytesIO()
    with wave.open(out, "wb") as f:
        f.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        f.writeframes(pcm)
    return out.getvalue()


def validate_wav(data: bytes, *, recording: bool, clip_limit: int = MAX_CLIP) -> bytes:
    maximum = min(clip_limit, MAX_DISCUSSION) if recording else MAX_PLAYBACK
    if (
        len(data) > maximum
        or len(data) < 46
        or int.from_bytes(data[4:8], "little") != len(data) - 8
    ):
        raise ValueError("Invalid WAV length")
    try:
        with wave.open(io.BytesIO(data), "rb") as f:
            if (f.getnchannels(), f.getsampwidth(), f.getframerate(), f.getcomptype()) != (
                1,
                2,
                RATE,
                "NONE",
            ):
                raise ValueError("Invalid PCM format")
            n = f.getnframes()
            if n < (RATE // 5 if recording else 1) or n * 2 + 44 > maximum:
                raise ValueError("Invalid duration")
            pcm = f.readframes(n)
            if len(pcm) != n * 2:
                raise ValueError("Truncated audio")
    except (wave.Error, EOFError, struct.error, RuntimeError, OverflowError) as exc:
        raise ValueError("Invalid WAV") from exc
    canonical = wav(pcm)
    if recording and canonical != data:
        raise ValueError("Expected a canonical PCM recording")
    return canonical


class Recognizer(Protocol):
    async def transcribe(
        self, language: Language, clip: bytes | None, sample: str | None = None
    ) -> Transcription: ...


class Synthesizer(Protocol):
    async def synthesize(self, request: SpeechRequest) -> bytes: ...


class VoiceProvider(Recognizer, Synthesizer, Protocol):
    mode: Mode
    settings: VoiceSettings


class MockVoice:
    mode: Mode = "mock"
    settings = VoiceSettings(model="mock", speaker="test-tone")

    async def transcribe(
        self, language: Language, clip: bytes | None, sample: str | None = None
    ) -> Transcription:
        if clip is not None or sample not in SAMPLES:
            raise VoiceError(422)
        # Explicit English fixtures for testing. Never interpret a real recording.
        return Transcription(transcript=SAMPLES[sample], language_code="en-IN")

    async def synthesize(self, request: SpeechRequest) -> bytes:
        # One second at 540 Hz with 40 ms raised-cosine ramps and headroom.
        def sample(i: int) -> int:
            ramp = min(i, RATE - 1 - i, RATE // 25) / (RATE // 25)
            envelope = 0.5 - 0.5 * math.cos(math.pi * ramp)
            return round(6000 * math.sin(2 * math.pi * 540 * i / RATE) * envelope)

        return wav(b"".join(struct.pack("<h", sample(i)) for i in range(RATE)))


class SarvamVoice:
    mode: Mode = "live"

    def __init__(
        self,
        key: SecretStr,
        settings: VoiceSettings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.settings = VoiceSettings.checked(settings.model, settings.speaker)
        self._key = key
        self._transport = transport

    async def _post(self, service: Literal["speech-to-text", "text-to-speech"], **params) -> dict:
        cap = 32768 if service == "speech-to-text" else 4_000_000
        try:
            async with (
                asyncio.timeout(15),
                httpx.AsyncClient(
                    transport=self._transport,
                    follow_redirects=False,
                    trust_env=False,
                    timeout=httpx.Timeout(12, connect=4),
                ) as client,
                client.stream(
                    "POST",
                    f"https://api.sarvam.ai/{service}",
                    headers={
                        "api-subscription-key": self._key.get_secret_value(),
                        "accept-encoding": "identity",
                    },
                    **params,
                ) as response,
            ):
                if response.status_code != 200:
                    raise VoiceError(
                        {402: 402, 429: 429, 401: 503, 403: 503, 503: 503, 504: 504}.get(
                            response.status_code, 502
                        )
                    )
                if response.headers.get("content-encoding", "identity") != "identity":
                    raise VoiceError(502)
                raw = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(raw) + len(chunk) > cap:
                        raise VoiceError(502)
                    raw.extend(chunk)
                data = json.loads(raw)
                if not isinstance(data, dict):
                    raise VoiceError(502)
                return data
        except (TimeoutError, httpx.TimeoutException):
            raise VoiceError(504) from None
        except VoiceError:
            raise
        except Exception:
            raise VoiceError(502) from None

    async def transcribe(
        self, language: Language, clip: bytes | None, sample: str | None = None
    ) -> Transcription:
        if sample is not None or clip is None:
            raise VoiceError(422)
        data = await self._post(
            "speech-to-text",
            files={"file": ("clip.wav", clip, "audio/wav")},
            data={"language_code": CODES[language], "model": STT_MODEL, "mode": "transcribe"},
        )
        try:
            result = Transcription.model_validate(data)
        except ValueError:
            raise VoiceError(502) from None
        if (
            result.language_code != CODES[language]
            or self._key.get_secret_value() in result.transcript
        ):
            raise VoiceError(502)
        return result

    async def synthesize(self, request: SpeechRequest) -> bytes:
        return await self._synthesize(request, original=False)

    async def synthesize_original(self, request: SpeechRequest) -> bytes:
        """For offline asset authoring. Preserve the validated provider WAV byte for byte."""
        return await self._synthesize(request, original=True)

    async def _synthesize(self, request: SpeechRequest, *, original: bool) -> bytes:
        data = await self._post(
            "text-to-speech",
            json={
                "text": request.text,
                "language_code": CODES[request.language],
                "model": self.settings.model,
                "speaker": self.settings.speaker,
                "speech_sample_rate": RATE,
                "output_audio_codec": "wav",
            },
        )
        items = data.get("audios")
        if not isinstance(items, list) or len(items) != 1 or not isinstance(items[0], str):
            raise VoiceError(502)
        try:
            audio = base64.b64decode(items[0], validate=True)
            if self._key.get_secret_value().encode() in audio:
                raise ValueError()
            canonical = validate_wav(audio, recording=False)
            return audio if original else canonical
        except ValueError:
            raise VoiceError(502) from None
