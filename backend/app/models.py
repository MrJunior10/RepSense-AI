from enum import StrEnum
from typing import Literal, Protocol, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

type Mode = Literal["mock", "live"]


class Language(StrEnum):
    English = "en"
    Hindi = "hi"
    Bengali = "bn"
    Tamil = "ta"
    Telugu = "te"
    Marathi = "mr"
    Gujarati = "gu"
    Kannada = "kn"
    Malayalam = "ml"
    Punjabi = "pa"
    Odia = "or"


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    question: str = Field(min_length=1, max_length=500)

    @field_validator("question", "answer", check_fields=False)
    @classmethod
    def validate_text(cls, value: str) -> str:
        if any(not char.isprintable() and char not in "\n\r\t\u200c\u200d" for char in value):
            raise ValueError("Unsupported control characters")
        if not any(char.isalnum() for char in value):
            raise ValueError("Please include text")
        return value


class Exchange(Question):
    """Completed pairs only. Provider roles are assigned exclusively on the server."""

    model_config = ConfigDict(extra="forbid", strict=True, str_strip_whitespace=True)
    answer: str = Field(min_length=1, max_length=4000)


class CoachRequest(Question):
    language: Language
    # A stale client that saw mock mode can never trigger a paid call.
    mode: Mode = "mock"

    history: list[Exchange] = Field(default_factory=list, max_length=4)


class SessionTotals(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    reps: int = Field(ge=0, le=50)
    target: int = Field(ge=1, le=50)
    active_ms: int = Field(ge=0, le=86_400_000)
    interruptions: int = Field(ge=0, le=144_001)
    mean_rep_ms: int | None = Field(ge=650, le=86_400_000)

    @property
    def observation(self) -> int | None:
        raise NotImplementedError

    @model_validator(mode="after")
    def consistent(self) -> Self:
        if self.reps > self.target:
            raise ValueError("Count exceeds target")
        for observation in (self.mean_rep_ms, self.observation):
            if (observation is None) != (self.reps == 0):
                raise ValueError("Averages require completed repetitions")
        # Allow rounding of the mean and accumulated active intervals.
        if self.mean_rep_ms and self.reps * self.mean_rep_ms > self.active_ms + self.reps:
            raise ValueError("Rep times exceed workout duration")
        return self


class SquatSummary(SessionTotals):
    exercise: Literal["bodyweight_squat"]
    mean_knee_bend_deg: int | None = Field(ge=1, le=180)

    @property
    def observation(self) -> int | None:
        return self.mean_knee_bend_deg


class ArmSummary(SessionTotals):
    exercise: Literal["push_up", "bicep_curl"]
    mean_elbow_bend_deg: int | None = Field(ge=1, le=180)

    @property
    def observation(self) -> int | None:
        return self.mean_elbow_bend_deg


class LungeSummary(SessionTotals):
    exercise: Literal["alternating_side_lunge"]
    mean_hip_shift_pct: int | None = Field(ge=1, le=100)

    @property
    def observation(self) -> int | None:
        return self.mean_hip_shift_pct


type WorkoutSummary = SquatSummary | ArmSummary | LungeSummary


class WorkoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    workout: WorkoutSummary = Field(discriminator="exercise")
    language: Language
    mode: Mode


type CoachingRequest = CoachRequest | WorkoutRequest


class CoachResponse(BaseModel):
    answer: str
    language: Language
    mode: Mode


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    mode: Mode


class Coach(Protocol):
    @property
    def mode(self) -> Mode: ...

    async def answer(self, request: CoachingRequest) -> str: ...
