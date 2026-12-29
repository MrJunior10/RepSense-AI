"""Constrained weekly recommendations. Optional consented activity uses bounded fields only."""

import asyncio
import json
import re
from pathlib import Path
from typing import Literal, Protocol, Self

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

from .models import Language, Mode
from .sarvam import DEADLINE, ENDPOINT, MAX_TOKENS, ProviderError, _parse_answer

TRANSLATE = "https://api.sarvam.ai/translate"
MODEL = "sarvam-translate:v1"
# One reviewed source of English cues shared with the offline planner.
CATALOG = json.loads(
    (Path(__file__).resolve().parents[2] / "frontend/src/planner/catalog.json").read_text(
        encoding="utf-8"
    )
)
LIBRARY = json.loads(
    (Path(__file__).resolve().parents[2] / "frontend/src/planner/library.json").read_text(
        encoding="utf-8"
    )
)
type Move = Literal[
    "squat", "heel", "step", "march", "press", "roll", "curl", "reach", "squeeze", "hammer", "hinge"
]


def eligible(move: Move, level: str, equipment: str) -> bool:
    info = LIBRARY[move]
    return (info["equipment"] == "none" or info["equipment"] == equipment) and (
        info["level"] == "beginner" or level == "regular"
    )


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Activity(Strict):
    model_config = ConfigDict(extra="forbid", strict=True)
    completedThisWeek: int = Field(ge=0, le=7)
    lastMinutes: int = Field(ge=1, le=180)
    lastMoves: list[Move] = Field(min_length=2, max_length=2)
    nextSlot: int = Field(ge=1, le=3)


class Preferences(Strict):
    activity: Activity | None = None
    mode: Mode
    goal: Literal["strength", "mobility", "habit"]
    level: Literal["beginner", "regular"]
    minutes: Literal[10, 15, 20]
    equipment: Literal["none", "dumbbells"]
    days: Literal[2, 3]


class Selection(Strict):
    moves: list[Move] = Field(min_length=4, max_length=4)

    @model_validator(mode="after")
    def balanced(self) -> Self:
        if len(set(self.moves)) != 4 or any(
            (LIBRARY[m]["region"] == "upper") != (i % 2 == 1) for i, m in enumerate(self.moves)
        ):
            raise ValueError("Choose a lower and upper movement for each day")
        return self


class Plan(Selection):
    mode: Mode


class TranslationRequest(Plan):
    language: Language

    @model_validator(mode="after")
    def target(self) -> Self:
        if self.language == Language.English:
            raise ValueError("Select a translation language")
        return self

    def english_cues(self) -> list[str]:
        return [CATALOG[k] for k in ["intro", *self.moves, "finish"]]


class Translation(TranslationRequest):
    lines: list[str] = Field(min_length=6, max_length=6)


class Planner(Protocol):
    mode: Mode

    async def recommend(self, p: Preferences) -> Selection: ...
    async def translate(self, p: TranslationRequest) -> list[str]: ...


class SamplePlanner:
    mode: Literal["mock"] = "mock"

    async def recommend(self, p: Preferences) -> Selection:
        lower = {
            "strength": ["squat", "heel"],
            "mobility": ["step", "heel"],
            "habit": ["march", "step"],
        }[p.goal]
        upper = ["press", "curl" if p.equipment == "dumbbells" else "roll"]
        if p.goal != "strength":
            upper.reverse()
        return Selection(moves=[lower[0], upper[0], lower[1], upper[1]])

    async def translate(self, p: TranslationRequest) -> list[str]:
        if p.language != Language.Hindi:
            raise HTTPException(422, "Choose Hindi for the local translation sample.")
        samples = {
            "squeeze": "सीधे खड़े होकर कंधों को धीरे पीछे की ओर पास लाएँ। धीरे से छोड़ें।",
            "reach": "दोनों बाँहों को आरामदायक ऊँचाई पर आगे बढ़ाएँ और वापस लाएँ।",
            "hammer": "हथेलियाँ अंदर की ओर रखें। कोहनियाँ शरीर के पास रखकर हल्के डम्बल उठाएँ और धीरे नीचे लाएँ।",
            "hinge": "घुटने थोड़े मोड़ें और पीठ सीधी रखकर कूल्हे पीछे ले जाएँ। फिर सीधे खड़े हों।",
            "intro": "हल्की चाल से शुरुआत करें। सेट के बीच आराम करें और दर्द होने पर रुकें।",
            "squat": "घुटने थोड़े मोड़ें, कूल्हे पीछे ले जाएँ और धीरे से खड़े हों।",
            "heel": "मजबूत सहारा पकड़ें, दोनों एड़ियाँ धीरे उठाएँ और नीचे लाएँ।",
            "step": "बगल में कदम रखें और दोनों पैर मिलाएँ। बारी-बारी से दिशा बदलें।",
            "march": "एक बार में एक पैर उठाते हुए अपनी जगह पर धीरे चलें।",
            "press": "हथेलियाँ मजबूत दीवार पर रखें। कोहनियाँ मोड़ें और हल्का धक्का देकर पीछे आएँ।",
            "roll": "बाँहें ढीली रखें और दोनों कंधे धीरे पीछे घुमाएँ।",
            "curl": "कोहनियाँ शरीर के पास रखें। हल्के डम्बल उठाएँ और धीरे नीचे लाएँ।",
            "finish": "धीरे चलकर शरीर को शांत करें। कसरत के बीच एक दिन आराम करें।",
        }
        return [samples[k] for k in ["intro", *p.moves, "finish"]]


class Upstream(BaseModel):
    translated_text: str = Field(min_length=1, max_length=4000)
    source_language_code: Literal["en-IN"]


def parse_lines(text: str, language: Language) -> list[str]:
    # Reject a merged, reordered or renumbered response. Never render model-supplied doses.
    scripts = {
        "hi": "ऀ-ॿ",
        "mr": "ऀ-ॿ",
        "bn": "ঀ-৿",
        "ta": "஀-௿",
        "te": "ఀ-౿",
        "gu": "઀-૿",
        "kn": "ಀ-೿",
        "ml": "ഀ-ൿ",
        "pa": "਀-੿",
        "or": "଀-୿",
    }
    lines = []
    for index, line in enumerate(text.strip().splitlines(), 1):
        marker = f"[{index}]"
        value = line.strip().removeprefix(marker).strip()
        if (
            not line.strip().startswith(marker)
            or len(value) > 450
            or not re.search(f"[{scripts[language]}]", value)
            or any(
                c.isnumeric() or c in "[]<>" or (not c.isprintable() and c not in "\u200c\u200d")
                for c in value
            )
        ):
            raise ValueError("Invalid cue")
        lines.append(value)
    if len(lines) != 6 or len(set(lines)) != 6:
        raise ValueError("Missing or duplicate cue")
    return lines


class SarvamPlanner:
    mode: Literal["live"] = "live"

    def __init__(self, key: SecretStr, transport: httpx.AsyncBaseTransport | None = None):
        self.key = key
        self.transport = transport

    async def _post(self, url: str, body: dict) -> httpx.Response:
        async with (
            asyncio.timeout(DEADLINE),
            httpx.AsyncClient(
                transport=self.transport,
                timeout=httpx.Timeout(12, connect=4),
                follow_redirects=False,
                trust_env=False,
            ) as client,
        ):
            async with client.stream(
                "POST",
                url,
                json=body,
                headers={
                    "api-subscription-key": self.key.get_secret_value(),
                    "accept-encoding": "identity",
                },
            ) as response:
                if response.status_code in (401, 402, 403, 429):
                    raise HTTPException(503, "Check Sarvam access, credits and rate limits.")
                if (
                    response.status_code != 200
                    or response.headers.get("content-encoding", "identity") != "identity"
                ):
                    raise HTTPException(502, "Sarvam could not complete this request.")
                data = bytearray()
                async for block in response.aiter_bytes(8192):
                    if len(data) + len(block) > 65536:
                        raise ValueError("Response too large")
                    data.extend(block)
                return httpx.Response(200, content=bytes(data))

    async def recommend(self, p: Preferences) -> Selection:
        allowed = [k for k in LIBRARY if eligible(k, p.level, p.equipment)]
        prompt = (
            "Select two gentle exercise pairs for a repeating weekly routine. Match the goal, experience, time and equipment. "
            'Return ONLY JSON {"moves":["lowerID","upperID","lowerID","upperID"]}. Four distinct IDs, no markup. '
            "Lower choices are squat, heel, step, march, hinge. Other choices are upper. "
            "Use only these approved IDs and cues: " + json.dumps({k: CATALOG[k] for k in allowed})
        )
        if p.activity:
            prompt += (
                " For nextSlot 1 prioritize pair one, for 2 pair two, for 3 the second lower and first upper. "
                "Prefer different movements from lastMoves for that slot when possible. "
                "If lastMinutes was short or several sessions are complete, favor simpler options. "
                "Do not infer fitness or increase intensity from attendance."
            )
        response = await self._post(
            ENDPOINT,
            {
                "model": "sarvam-105b",
                "max_tokens": MAX_TOKENS,
                "reasoning_effort": "none",
                "messages": [
                    {"role": "system", "content": prompt},
                    {
                        "role": "user",
                        "content": p.model_dump_json(exclude={"mode"}, exclude_none=True),
                    },
                ],
            },
        )
        return Selection.model_validate_json(
            _parse_answer(response, self.key.get_secret_value(), None)
        )

    async def translate(self, p: TranslationRequest) -> list[str]:
        text = "\n".join(f"[{i}] {line}" for i, line in enumerate(p.english_cues(), 1))
        if len(text) > 2000:
            raise ValueError("Input too long")
        code = "od" if p.language == Language.Odia else p.language.value
        response = await self._post(
            TRANSLATE,
            {
                "model": MODEL,
                "input": text,
                "source_language_code": "en-IN",
                "target_language_code": f"{code}-IN",
                "mode": "formal",
                "numerals_format": "international",
            },
        )
        answer = Upstream.model_validate_json(response.content).translated_text
        if self.key.get_secret_value() in answer:
            raise ValueError("Rejected output")
        return parse_lines(answer, p.language)


def register_planning(api: FastAPI, planner: Planner | None, mode: Mode, limit):
    def guard(requested: Mode) -> Planner:
        if requested != mode:
            raise HTTPException(409, "Reload to confirm the current provider.")
        if planner is None or planner.mode != mode:
            raise HTTPException(503, "Planning is unavailable.")
        limit.acquire()
        return planner

    @api.post("/api/plan")
    async def plan(p: Preferences) -> Plan:
        provider = guard(p.mode)
        try:
            result = await provider.recommend(p)
            if not all(eligible(m, p.level, p.equipment) for m in result.moves):
                raise ValueError("Equipment mismatch")
            return Plan(mode=mode, moves=result.moves)
        except (TimeoutError, httpx.TimeoutException):
            raise HTTPException(
                504, "Request timed out. Check usage before trying again."
            ) from None
        except HTTPException:
            raise
        except ProviderError:
            raise HTTPException(502, "Incomplete plan. Keep your current plan.") from None
        except Exception:
            raise HTTPException(502, "Plan unavailable. Keep your current plan.") from None

    @api.post("/api/plan/translate")
    async def translate(p: TranslationRequest) -> Translation:
        provider = guard(p.mode)
        try:
            return Translation(**p.model_dump(), lines=await provider.translate(p))
        except (TimeoutError, httpx.TimeoutException):
            raise HTTPException(
                504, "Request timed out. Check usage before trying again."
            ) from None
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(
                502, "Could not verify translation. Use the English instructions."
            ) from None
