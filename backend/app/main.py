import math
import os
import time
from collections import deque
from collections.abc import Callable
from contextvars import ContextVar
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import SecretStr
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .academy import mock_preview_only
from .coach_policy import blocked, fallback, prepare
from .companion import Samvaad, Settings, register_companion
from .diagnostics import Diagnostic
from .feature_client import FeatureClient
from .feature_routes import register_features
from .jobs import Gateway, Jobs, register_jobs
from .ledger import dub_allowance
from .mock import MockCoach
from .models import Coach, CoachingRequest, CoachRequest, CoachResponse, Health
from .planning import Planner, SamplePlanner, SarvamPlanner, register_planning
from .proposal import register_proposal
from .review import Gemma, register_review
from .sarvam import ProviderError, SarvamCoach
from .sheets import MAX_SHEET
from .voice import MAX_CLIP, MAX_DISCUSSION, MockVoice, SarvamVoice, VoiceProvider, VoiceSettings
from .voice_routes import register_voice

REQUESTS_PER_MINUTE = 8
MAX_BODY_BYTES = 8192


def configured_coach() -> Coach:
    mode = os.getenv("REPSENSE_MODE", "mock")
    if mode == "mock":
        return MockCoach()
    if mode != "live":
        raise RuntimeError("REPSENSE_MODE must be mock or live.")
    return SarvamCoach(_live_key())


def _live_key(*, hosted_agent: bool = False) -> SecretStr:
    if hosted_agent and os.getenv("REPSENSE_KEY_SOURCE") != "mount":
        raise RuntimeError("Hosted Voice Agents requires a dedicated secret file.")
    if os.getenv("REPSENSE_KEY_SOURCE") == "mount":
        filename = "SARVAM_VOICE_AGENTS_API_KEY" if hosted_agent else "SARVAM_API_KEY"
        try:
            with (Path("/etc/secrets") / filename).open("rb") as file:
                key = file.read(1025).decode("ascii").strip()
            if len(key) > 1023:
                raise ValueError
        except (OSError, ValueError):
            raise RuntimeError(f"Check the {filename} runtime mount.") from None
    else:
        key = os.getenv("SARVAM_API_KEY", "").strip()
    if (
        not key
        or key == "replace-with-backend-runtime-secret"
        or not all(33 <= ord(char) <= 126 for char in key)
    ):
        if hosted_agent:
            raise RuntimeError("Check the dedicated Voice Agents secret file.")
        raise RuntimeError("Live mode requires SARVAM_API_KEY in the backend runtime.")
    if hosted_agent and SecretStr(key) == _live_key():
        raise RuntimeError("Voice Agents and Models require separate mounted keys.")
    return SecretStr(key)


def configured_voice(coach: Coach, injected: bool) -> VoiceProvider | None:
    switch = os.getenv("REPSENSE_VOICE", "on" if coach.mode == "mock" else "off")
    if switch == "off":
        return None
    if switch != "on":
        raise RuntimeError("REPSENSE_VOICE must be on or off.")
    if coach.mode == "mock":
        return MockVoice()
    if injected:
        return None
    settings = VoiceSettings.checked(
        os.getenv("REPSENSE_TTS_MODEL", "bulbul:v4-flash"), os.getenv("REPSENSE_TTS_SPEAKER")
    )
    return SarvamVoice(_live_key(), settings)


demo_visitor = ContextVar("demo_visitor", default="")
reservation_state: ContextVar[dict | None] = ContextVar("reservation_state", default=None)


class RateLimit:
    """Existing local/live ceilings. Hosted samples also isolate visitor counters."""

    def __init__(self, per_minute: int = REQUESTS_PER_MINUTE, ceiling: int | None = None):
        self.calls: deque[float] = deque()
        self.per_minute = per_minute
        self.ceiling = ceiling
        self._total = 0
        self.visitors: dict[str, tuple[float, RateLimit]] = {}

    @property
    def total(self):
        visitor = demo_visitor.get()
        if not visitor:
            return self._total
        return self.visitors[visitor][1]._total if visitor in self.visitors else 0

    def acquire(self) -> None:
        now = time.monotonic()
        while self.calls and now - self.calls[0] >= 60:
            self.calls.popleft()
        visitor = demo_visitor.get()
        if visitor:
            if len(self.calls) >= self.per_minute * 16:
                raise HTTPException(
                    429, "Demo busy. Try again later.", {"X-RepSense-Limit": "minute"}
                )
            self.visitors = {k: v for k, v in self.visitors.items() if now - v[0] < 1200}
            if visitor not in self.visitors:
                if len(self.visitors) >= 256:
                    raise HTTPException(
                        429, "Demo session limit reached.", {"X-RepSense-Limit": "visitors"}
                    )
                self.visitors[visitor] = (now, RateLimit(self.per_minute, self.ceiling))
            counter = self.visitors[visitor][1]
            self.visitors[visitor] = (now, counter)
            counter._take(now)
            self.calls.append(now)
            return
        self._take(now)

    def _take(self, now):
        while self.calls and now - self.calls[0] >= 60:
            self.calls.popleft()
        if self.ceiling is not None and self._total >= self.ceiling:
            raise HTTPException(
                429, "Local request allowance reached.", {"X-RepSense-Limit": "feature-total"}
            )
        if len(self.calls) >= self.per_minute:
            wait = math.ceil(60 - (now - self.calls[0]))
            raise HTTPException(
                429,
                "Too many coaching requests.",
                {"Retry-After": str(wait), "X-RepSense-Limit": "feature-minute"},
            )
        # All metered HTTP handlers pass this gate before provider work can start.
        state = reservation_state.get()
        if state is not None:
            state["passed_gate"] = True
        self.calls.append(now)
        self._total += 1


def create_app(
    coach: Coach | None = None,
    *,
    on_provider_error: Callable[[Diagnostic], None] | None = None,
    voice: VoiceProvider | None = None,
    planner: Planner | None = None,
    features: FeatureClient | None = None,
    jobs: Jobs | None = None,
    gemma: Gemma | None = None,
    companion: Samvaad | None = None,
    hosted_host: str | None = None,
    public_demo: bool = False,
    public_live: bool = False,
    lessons: dict[str, bytes] | None = None,
) -> FastAPI:
    provider = coach if coach is not None else configured_coach()
    # Public deployments enforce shared daily ceilings in the hosted ledger.
    single_attempt = 1 if provider.mode == "live" and not public_live else None
    limit = RateLimit()
    api = FastAPI(title="RepSense AI", version="0.1.0", docs_url=None, redoc_url=None)
    api.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=[hosted_host] if hosted_host else ["127.0.0.1", "localhost", "[::1]"],
    )

    @api.middleware("http")
    async def guard_request(request: Request, call_next):
        if request.method == "POST":
            headers = request.headers
            discussion = request.scope["path"].rstrip("/") == "/api/voice/discussion"
            clip = discussion or request.scope["path"].rstrip("/") in (
                "/api/voice/transcribe",
                "/api/journal/dictate",
            )
            expected = "audio/wav" if clip else "application/json"
            sheet = request.scope["path"].rstrip("/") == "/api/import"
            allowed = ("application/pdf", "image/png") if sheet else (expected,)
            if headers.get("content-type", "").split(";")[0].strip().lower() not in allowed:
                return JSONResponse({"detail": "Unsupported content type."}, status_code=415)
            # Only fixed-length documents and short microphone uploads may exceed the JSON cap.
            size = headers.get("content-length", "")
            if "transfer-encoding" in headers or not size.isdecimal():
                return JSONResponse({"detail": "Content length required."}, status_code=411)
            if len(size) > 6 or int(size) > (
                MAX_SHEET
                if sheet
                else MAX_DISCUSSION
                if discussion
                else MAX_CLIP
                if clip
                else MAX_BODY_BYTES
            ):
                return JSONResponse({"detail": "Request too large."}, status_code=413)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @api.exception_handler(RequestValidationError)
    async def invalid_input(request: Request, exc: RequestValidationError):
        # Never reflect raw user input or validation internals.
        return JSONResponse({"detail": "Check the request."}, status_code=422)

    @api.get("/api/health")
    async def health(response: Response) -> Health:
        if provider.mode == "live":
            response.headers["X-RepSense-Review"] = "on" if gemma else "off"
            response.headers["X-RepSense-Companion"] = companion_status
            response.headers["X-RepSense-Dubbing"] = jobs.dub_readiness()
        elif public_demo or mock_preview_only():
            response.headers["X-RepSense-Academy"] = "tone"
        return Health(mode=provider.mode)

    @api.post("/api/coach")
    async def coach_answer(body: CoachingRequest, response: Response) -> CoachResponse:
        if body.mode != provider.mode:
            raise HTTPException(409, "Provider mode changed. Reload before submitting.")
        limit.acquire()
        if isinstance(body, CoachRequest):
            body, local = prepare(body)
            if local:
                response.headers["X-RepSense-Guidance"] = "local"
                return CoachResponse(answer=local, language=body.language, mode=provider.mode)
        try:
            answer = await provider.answer(body)
            if isinstance(body, CoachRequest) and (reason := blocked(answer)):
                response.headers["X-RepSense-Guidance"] = "local"
                answer = fallback(reason, body.language)
        except ProviderError as exc:
            # Only the one-shot, in-process smoke check supplies this observer.
            if on_provider_error is not None:
                on_provider_error(exc.diagnostic)
            raise HTTPException(exc.status, str(exc)) from None
        except Exception:
            # Prevent an unexpected transport error from logging headers or user text.
            raise HTTPException(502, "Coaching failed. Check the backend.") from None
        return CoachResponse(answer=answer, language=body.language, mode=provider.mode)

    speech = voice if voice is not None else configured_voice(provider, coach is not None)
    register_voice(api, provider.mode, speech, limit, RateLimit)
    if planner is None:
        if provider.mode == "mock":
            planner = SamplePlanner()
        elif coach is None:
            planner = SarvamPlanner(_live_key())
    register_proposal(api, RateLimit(15))
    register_planning(
        api, planner, provider.mode, RateLimit(4, 20 if provider.mode == "live" else None)
    )
    if features is None and provider.mode == "live" and coach is None:
        features = FeatureClient(_live_key())
    register_features(api, provider.mode, features, speech is not None, RateLimit)
    if jobs is None:
        gateways = {}
        if coach is None and provider.mode == "live" and os.getenv("REPSENSE_DOCUMENT_AI") == "on":
            gateways["sheet"] = Gateway(_live_key())
        if coach is None and provider.mode == "live" and os.getenv("REPSENSE_DUBBING") == "on":
            storage = os.getenv("REPSENSE_DUB_STORAGE_HOST", "")
            gateways["dub"] = Gateway(
                _live_key(), host="" if storage == "api.sarvam.ai" else storage
            )
        jobs = Jobs(
            provider.mode,
            {
                "sheet": RateLimit(4, single_attempt),
                "dub": RateLimit(4, dub_allowance() if "dub" in gateways else None),
            },
            gateways,
        )
    api.state.jobs = jobs
    register_jobs(api, jobs, tone_only=public_demo, lessons=lessons)
    if (
        gemma is None
        and coach is None
        and provider.mode == "live"
        and os.getenv("REPSENSE_GEMMA") == "on"
    ):
        gemma = Gemma(_live_key())
    register_review(api, provider.mode, gemma, RateLimit(3, single_attempt))
    if (
        companion is None
        and coach is None
        and provider.mode == "live"
        and os.getenv("REPSENSE_VOICE") == "on"
        and os.getenv("REPSENSE_COMPANION") == "on"
    ):
        settings = Settings.configured()
        if settings:
            companion = Samvaad(
                settings, _live_key(hosted_agent=True) if hosted_host else _live_key()
            )
    companion_status = "on" if companion else "off"
    if (
        provider.mode == "live"
        and coach is None
        and companion is None
        and os.getenv("REPSENSE_COMPANION") == "on"
    ):
        companion_status = "check-voice" if speech is None else "check-settings"
    register_companion(
        api,
        companion if provider.mode == "live" else None,
        RateLimit(3),
        hosted_host,
        repeatable=public_live,
    )
    return api
