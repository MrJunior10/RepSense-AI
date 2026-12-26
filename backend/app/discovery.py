"""Rank only reviewed, eligible IDs. Cache static catalog vectors in memory."""

import asyncio
import math
import re
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator

from .feature_client import FeatureClient
from .models import Mode
from .planning import CATALOG, LIBRARY, Move, Plan, Strict, eligible


class Query(Strict):
    mode: Mode
    query: str = Field(min_length=1, max_length=200)

    @field_validator("query")
    @classmethod
    def readable(cls, value):
        if not any(c.isalnum() for c in value) or any(
            not c.isprintable() and c not in "\u200c\u200d" for c in value
        ):
            raise ValueError("Invalid query")
        return value.strip()


class Search(Query, Plan):
    level: Literal["beginner", "regular"]
    equipment: Literal["none", "dumbbells"]
    replace: Move | None = None

    @model_validator(mode="after")
    def suitable(self):
        if (self.replace and self.replace not in self.moves) or not all(
            eligible(m, self.level, self.equipment) for m in self.moves
        ):
            raise ValueError("Invalid plan")
        return self


class Ranked(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["mock", "live"]
    results: list[Move] = Field(max_length=5)


class Vector(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False)
    object: Literal["embedding"]
    index: StrictInt = Field(ge=0)
    embedding: list[float] = Field(min_length=768, max_length=768)


class Usage(BaseModel):
    prompt_tokens: Annotated[StrictInt, Field(ge=0, le=200000)]


class Batch(BaseModel):
    object: Literal["list"]
    model: Literal["embeddinggemma-2"]
    data: list[Vector] = Field(min_length=1, max_length=len(LIBRARY) + 1)
    usage: Usage


def document(move):
    item = LIBRARY[move]
    return " ".join(
        [item[k] for k in ("name", "muscles", "region", "category", "level", "equipment", "tags")]
        + ["short low impact home workout", CATALOG[move]]
    )


def candidates(s: Search):
    level = "beginner" if re.search(r"\bbeginner", s.query, re.I) else s.level
    none = re.search(
        r"\b(?:no|without) (?:any )?(?:equipment|weights|dumbbells)\b|bodyweight", s.query, re.I
    )
    for k, item in LIBRARY.items():
        if not eligible(k, level, "none" if none else s.equipment):
            continue
        if s.replace and (k in s.moves or k not in LIBRARY[s.replace]["alternatives"]):
            continue
        if re.search(r"\bupper[ -]body", s.query, re.I) and item["region"] != "upper":
            continue
        if re.search(r"\blower[ -]body", s.query, re.I) and item["region"] != "lower":
            continue
        if (
            not none
            and re.search(r"\bwith (?:light )?dumbbells?\b", s.query, re.I)
            and item["equipment"] != "dumbbells"
        ):
            continue
        yield k


def unit(v):
    length = math.sqrt(math.fsum(x * x for x in v))
    if not 0.98 <= length <= 1.02:
        raise ValueError("Invalid norm")
    return [x / length for x in v]


class Discovery:
    def __init__(self):
        self.library = None
        self.lock = asyncio.Lock()

    async def rank(self, s: Search, client: FeatureClient | None) -> Ranked:
        options = list(candidates(s))
        if not options:
            return Ranked(mode=s.mode, results=[])
        if not client:
            words = set(re.findall(r"\w+", s.query.lower()))
            scores = {
                m: len(words.intersection(re.findall(r"\w+", document(m).lower()))) for m in options
            }
        else:
            async with self.lock:
                # Batch the first query with the reviewed corpus. Drop its vector after scoring.
                texts = (
                    [] if self.library else ["title: none | text: " + document(m) for m in LIBRARY]
                )
                texts.append("task: search result | query: " + s.query)
                raw = await client.post(
                    "embeddings",
                    {"model": "embeddinggemma-2", "input": texts, "encoding_format": "float"},
                )
                batch = Batch.model_validate_json(raw)
                if sorted(row.index for row in batch.data) != list(range(len(texts))):
                    raise ValueError("Unexpected vector index")
                vectors = [unit(row.embedding) for row in sorted(batch.data, key=lambda r: r.index)]
                query = vectors.pop()
                if self.library is None:
                    self.library = dict(zip(LIBRARY, vectors, strict=True))
                scores = {m: math.sumprod(query, self.library[m]) for m in options}
                client.tokens["embeddings"] += batch.usage.prompt_tokens
        return Ranked(mode=s.mode, results=sorted(options, key=scores.get, reverse=True)[:5])
