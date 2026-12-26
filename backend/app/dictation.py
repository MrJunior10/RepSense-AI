"""One explicitly submitted reflection. Transcription alone is not a journal draft."""

import json
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from .feature_client import FeatureClient
from .models import Language, Mode


class Draft(BaseModel):
    mode: Mode
    language: Language
    text: str = Field(min_length=1, max_length=1200)


class Usage(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False)
    audio_duration_s: float = Field(gt=0, le=6.1)


class Dictated(BaseModel):
    model_config = ConfigDict(strict=True)
    model: str = Field(pattern=r"^dictate-v1(-\d{4}-\d{2}-\d{2})?$")
    request_id: str = Field(min_length=1, max_length=200)
    transcript: str = Field(min_length=1, max_length=4000)
    text: str = Field(min_length=1, max_length=1200)
    language_code: str | None
    corrections: list[dict] = Field(max_length=100)
    degraded: Literal[None]
    usage: Usage


async def compose(client: FeatureClient, language: Language, clip: bytes) -> Draft:
    code = f"{language.value}-IN"
    payload = {
        "model": "dictate-v1",
        "language_code": code,
        "context": json.dumps(
            {
                "text": "A person reflecting on their fitness session, exercises, sets, reps and perceived effort."
            }
        ),
        "style": json.dumps({"preset": "clean"}),
        "vocabulary": json.dumps(
            [
                {"word": word}
                for word in (
                    "squats",
                    "push-ups",
                    "bicep curls",
                    "side lunges",
                    "dumbbells",
                    "reps",
                )
            ]
        ),
    }
    response = Dictated.model_validate_json(await client.post("dictate", payload, clip))
    text = response.text.strip()
    if (
        response.language_code not in (None, code)
        or not any(c.isalnum() for c in text)
        or any(not c.isprintable() and c not in "\n\r\t\u200c\u200d" for c in text)
        or client.private_output(text)
    ):
        raise ValueError("Unusable journal output")
    client.audio_ms += round(1000 * response.usage.audio_duration_s)
    return Draft(mode="live", language=language, text=text)
