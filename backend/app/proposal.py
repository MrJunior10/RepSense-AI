"""Local extraction only. No provider ever sees the free-form draft or the workout log."""

import re
from typing import Literal

from fastapi import HTTPException

from .adaptation import SAFETY
from .coach_policy import blocked, normalize
from .models import Question
from .planning import Strict


class Goal(Question):
    action: Literal["propose"]


class Hints(Strict):
    action: Literal["preview"] = "preview"
    goal: Literal["strength", "mobility", "habit"] | None = None
    minutes: Literal[10, 15, 20] | None = None
    equipment: Literal["none", "dumbbells"] | None = None
    easier: bool
    language: Literal["en", "hi", "bn"] | None = None


def extract(text: str) -> Hints:
    q = normalize(text)
    if (
        blocked(text)
        or SAFETY.search(q)
        or re.search(
            r"\b(?:never|not|avoid|skip|instead|ignore|delete|stop|cancel|don t|harder|injured|medical)\b",
            q,
        )
    ):
        raise HTTPException(422, "Use coaching for safety concerns or clarify your goal.")

    def pick(patterns):
        matches = [value for value, pattern in patterns.items() if re.search(pattern, q)]
        if len(matches) > 1:
            raise HTTPException(422, "Choose one preference per field.")
        return matches[0] if matches else None

    minutes = None
    times = re.findall(r"(\d+)\s*(?:min(?:ute)?s?\b|মিনিট|मिनट)", q)
    if times:
        if len(times) != 1 or int(times[0]) not in (10, 15, 20) or len(re.findall(r"\d+", q)) > 1:
            raise HTTPException(422, "Choose one supported duration.")
        minutes = int(times[0])
    elif re.search(r"\d|hours?\b|minutes?\b|মিনিট|मिनट", q):
        raise HTTPException(422, "Specify ten, fifteen or twenty minutes with digits.")
    goal = pick(
        {
            "strength": r"\b(?:muscle|strength|stronger)\w*\b|শক্তি|ताकत",
            "mobility": r"\b(?:mobility|flexibility|stretch\w*|move more easily)\b|নমনীয়|लचीलापन",
            "habit": r"\b(?:habit|consistency|consistent)\b|অভ্যাস|आदत",
        }
    )
    if goal is None and "routine" in q:
        goal = "habit"
    no_gear = r"\b(?:no|without)(?: any)? (?:equipment|weights?|dumbbells?)\b|body ?weight|সরঞ্জাম ছাড়া|সরঞ্জাম নেই|बिना उपकरण"
    equipment = "none" if re.search(no_gear, q) else None
    if re.search(r"\bdumbbells?\b|ডাম্বেল|डम्बल", re.sub(no_gear, "", q)):
        if equipment:
            raise HTTPException(422, "Conflicting equipment.")
        equipment = "dumbbells"
    easier = bool(
        re.search(
            r"\b(?:easier|gentl\w*|lighter|too (?:hard|difficult)|less intense|fewer sets)\b|সহজ|হালকা|आसान|हल्का",
            q,
        )
    )
    lang = pick(
        {"en": r"\benglish\b", "bn": r"\b(?:bengali|bangla)\b|বাংলা", "hi": r"\bhindi\b|हिंदी|हिन्दी"}
    )
    if not (
        goal
        or easier
        or re.search(r"\b(?:workout|exercise|fitness|training|plan)\w*\b|ব্যায়াম|ওয়ার্কআউট|व्यायाम", q)
        or (minutes and equipment)
    ):
        raise HTTPException(422, "Describe a supported fitness goal.")
    return Hints(goal=goal, minutes=minutes, equipment=equipment, easier=easier, language=lang)


def register_proposal(api, limit):
    @api.post("/api/plan/intent")
    async def preview(body: Goal) -> Hints:
        limit.acquire()
        return extract(body.question)
