"""Independent review of a validated weekly template. No journal, sheet text or plan writes."""

import asyncio
import json
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

from .models import Mode
from .planning import CATALOG, LIBRARY, Move, Preferences
from .sarvam import ENDPOINT, _parse_answer


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Dose(Strict):
    exercise: Move
    sets: int = Field(ge=1, le=3)
    reps: int = Field(ge=1, le=12)
    rest: int | None = Field(ge=15, le=180)
    sheetCue: bool | None


class Session(Strict):
    weekday: int = Field(ge=0, le=6)
    moves: list[Dose] = Field(min_length=2, max_length=2)


class ReviewRequest(Preferences):
    model_config = ConfigDict(extra="forbid", strict=True)
    sessions: list[Session] = Field(min_length=2, max_length=3)

    @model_validator(mode="after")
    def consistent(self):
        days = [s.weekday for s in self.sessions]
        if len(days) != self.days or days != sorted(set(days)):
            raise ValueError("Invalid week")
        return self


class Assessment(Strict):
    strength: Literal["balance", "equipment", "spacing", "cues", "variety", "none"]
    concerns: list[
        Literal[
            "equipment", "experience", "time", "volume", "duplication", "recovery", "instructions"
        ]
    ] = Field(max_length=7)
    priority: Literal["pace", "setup", "variety", "practice", "goal", "rest"]


class Report(Strict):
    mode: Mode
    strengths: list[str]
    issues: list[str]
    suggestions: list[str]


STRENGTHS = {
    "balance": "Each session pairs an upper and lower movement.",
    "equipment": "Catalog equipment matches your preferences.",
    "spacing": "The weekly schedule leaves a day between sessions.",
    "cues": "Every movement has a catalog cue.",
    "variety": "No movement repeats across the week.",
}
ISSUES = {
    "equipment": (
        "A movement needs equipment outside your preferences.",
        "Check equipment or swap for a compatible movement.",
    ),
    "experience": (
        "A movement is above the selected experience level.",
        "Review beginner options in Find exercises.",
    ),
    "time": (
        "The time budget looks tight for the scheduled work.",
        "Check time for rest, warm-up and cool-down before deciding on sets.",
    ),
    "volume": (
        "The planned workload merits a closer look.",
        "Review set and rep totals before adding more work.",
    ),
    "duplication": (
        "A movement repeats in the schedule.",
        "Check whether the repeated exercise is intentional.",
    ),
    "recovery": (
        "Two sessions fall on consecutive days, counting the week boundary.",
        "Consider leaving a rest day between sessions.",
    ),
    "instructions": (
        "At least one cue or rest detail is missing.",
        "Check the catalog cue and confirm any missing sheet details.",
    ),
}
PRIORITIES = {
    "pace": "Compare your available time with a comfortable pace, including breaks.",
    "setup": "Check space and stable supports for the selected movements.",
    "variety": "Review overlapping muscle groups when choosing alternatives.",
    "practice": "Read each exercise cue before starting a new movement.",
    "goal": "Compare the movement mix with your chosen goal before keeping the week.",
    "rest": "Review rest intervals and the gap before the next session.",
}


def checks(p: ReviewRequest):
    good = set(STRENGTHS)
    issues: dict[str, str] = {}
    weekdays = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
    days = [s.weekday for s in p.sessions]
    for a, b in zip(days, days[1:] + [days[0] + 7], strict=True):
        if b - a < 2:
            issues.setdefault("recovery", f"{weekdays[a]} and {weekdays[b % 7]}")
            good.discard("spacing")
    # The third template session deliberately combines the first two pairs.
    planned_mix = p.days == 3 and [m.exercise for m in p.sessions[2].moves] == [
        p.sessions[1].moves[0].exercise,
        p.sessions[0].moves[1].exercise,
    ]
    seen = set()
    for s in p.sessions:
        day = weekdays[s.weekday]
        regions = set()
        # A planning estimate, not an observed duration or medical threshold.
        seconds = (4 if p.minutes == 10 else 5) * 60
        reps = 0
        for m in s.moves:
            info = LIBRARY[m.exercise]
            at = f"{day} · {info['name']}"
            regions.add(info["region"])
            if m.exercise in seen:
                if not (planned_mix and s is p.sessions[2]):
                    issues.setdefault("duplication", at)
                good.discard("variety")
            seen.add(m.exercise)
            if info["equipment"] not in ("none", p.equipment):
                issues.setdefault("equipment", at)
                good.discard("equipment")
            if p.level == "beginner" and info["level"] != "beginner":
                issues.setdefault("experience", at)
            if (
                not CATALOG.get(m.exercise)
                or m.sheetCue is False
                or (m.sheetCue is not None and m.rest is None)
            ):
                issues.setdefault("instructions", at)
                good.discard("cues")
            reps += m.sets * m.reps
            seconds += 3 * m.sets * m.reps + (m.sets - 1) * (m.rest or 0)
        if len(regions) < 2:
            good.discard("balance")
        if seconds > p.minutes * 60:
            issues.setdefault(
                "time", f"{day} · estimated {seconds / 60:.1f} min for {p.minutes} min available"
            )
        if reps > (36 if p.level == "beginner" else 60):
            issues.setdefault("volume", f"{day} · {reps} planned reps")
    return good, issues


def report(p: ReviewRequest, review: Assessment):
    good, issues = checks(p)
    if (review.strength != "none" and review.strength not in good) or len(
        set(review.concerns)
    ) != len(review.concerns):
        raise ValueError("Inconsistent review")
    # Only time and workload are judgment calls. Never suppress local findings.
    if set(review.concerns) - issues.keys() - {"time", "volume"}:
        raise ValueError("Unsupported finding")
    # A reviewer can suggest checking pace or load without asserting an overrun.
    judgment = {
        "time": "Reviewer suggests checking the time budget.",
        "volume": "Reviewer suggests checking the workload.",
    }
    order = list(dict.fromkeys([*review.concerns, *sorted(issues)]))
    positives = sorted(good, key=lambda k: (k != review.strength, k))[:2]
    return Report(
        mode=p.mode,
        strengths=[STRENGTHS[k] for k in positives],
        issues=[f"{ISSUES[k][0]} {issues[k]}" if k in issues else judgment[k] for k in order],
        suggestions=[PRIORITIES[review.priority], *[ISSUES[k][1] for k in order]],
    )


class Gemma:
    def __init__(self, key: SecretStr, transport=None):
        self.key = key
        self.transport = transport

    async def assess(self, p: ReviewRequest):
        catalog = {
            m.exercise: {
                k: LIBRARY[m.exercise][k]
                for k in ("name", "muscles", "equipment", "level", "region", "category")
            }
            | {"cue": CATALOG[m.exercise]}
            for s in p.sessions
            for m in s.moves
        }
        body = {
            "model": "gemma4",
            "temperature": 0.1,
            "max_tokens": 384,
            "stream": False,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Independently review this repeating weekly exercise plan. Return only JSON. Choose the strongest supported strength, "
                        "rank unique concerns, and select one coaching priority considering goal, movement mix and setup. "
                        "Check required equipment vs available, beginner vs regular level, time including breaks and warm up, "
                        "possible excess volume, unplanned duplicate IDs (session three intentionally reuses session two move one and session one move two), consecutive days including Sunday-Monday, "
                        "and missing instructions. Weekdays 0 Monday to 6 Sunday. Rest is seconds between sets. "
                        "sheetCue false means missing sheet cue, null means catalog-only where unspecified rest is normal. "
                        "Balance means both regions each day, variety means no repeats, spacing means no consecutive days. "
                        "Do not invent facts, diagnose, give safety certification or change the plan."
                    ),
                },
                {
                    "role": "user",
                    "content": json.dumps(
                        {"week": p.model_dump(exclude={"mode"}), "catalog": catalog},
                        separators=(",", ":"),
                    ),
                },
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "plan_review",
                    "strict": True,
                    "schema": Assessment.model_json_schema(),
                },
            },
        }
        key = self.key.get_secret_value()
        async with httpx.AsyncClient(
            transport=self.transport,
            timeout=httpx.Timeout(12, connect=4),
            trust_env=False,
            follow_redirects=False,
        ) as client:
            async with client.stream(
                "POST",
                ENDPOINT,
                json=body,
                headers={"api-subscription-key": key, "accept-encoding": "identity"},
            ) as r:
                if r.status_code in (401, 402, 403, 429):
                    raise HTTPException(503, "Check Token Factory access and allowance.")
                if (
                    r.status_code != 200
                    or r.headers.get("content-encoding", "identity") != "identity"
                ):
                    raise ValueError
                buf = bytearray()
                async for block in r.aiter_bytes(8192):
                    if len(buf) + len(block) > 32768:
                        raise ValueError
                    buf.extend(block)
                data = json.loads(buf)
                if (
                    len(data["choices"]) != 1
                    or data["choices"][0]["message"]["role"] != "assistant"
                    or data.get("model") != "gemma4"
                    or data["choices"][0]["message"].get("tool_calls")
                ):
                    raise ValueError
                text = _parse_answer(httpx.Response(200, content=bytes(buf)), key, None)
                return Assessment.model_validate_json(text)


def register_review(api: FastAPI, mode: Mode, gemma: Gemma | None, limit):
    @api.post("/api/plan/review")
    async def review(p: ReviewRequest) -> Report:
        if p.mode != mode:
            raise HTTPException(409, "Provider changed.")
        good, issues = checks(p)
        if mode == "mock":
            limit.acquire()
            return report(
                p,
                Assessment(
                    strength=next(iter(sorted(good)), "none"),
                    concerns=sorted(issues),
                    priority="pace" if "time" in issues else "practice",
                ),
            )
        if gemma is None:
            raise HTTPException(503, "Review disabled.")
        limit.acquire()
        try:
            async with asyncio.timeout(15):
                return report(p, await gemma.assess(p))
        except HTTPException:
            raise
        except (TimeoutError, httpx.TimeoutException):
            raise HTTPException(504, "Review timed out.") from None
        except Exception:
            raise HTTPException(502, "Could not verify the review.") from None
