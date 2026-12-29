"""Same-origin ASGI boundary. One process per service, one exact externally TLS-only host."""

import asyncio
import json
import logging
import os
import re
import secrets
import time
from pathlib import Path
from urllib.parse import parse_qs, unquote_to_bytes

from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from starlette.websockets import WebSocket

from . import demo
from .ledger import (
    LIFETIME,
    OPERATIONS,
    AccessRepository,
    Denied,
    Ledger,
    TemporaryLedger,
    Visitor,
    digest,
)
from .main import RateLimit, create_app, demo_visitor, reservation_state
from .mock import MockCoach
from .voice import MockVoice
from .weekly_connector import WeeklyBridge, unique

COOKIE = "__Host-repsense"
VISITOR_COOKIE = COOKIE + "-visitor"
PUBLIC_TAGS = {
    b"utm_source",
    b"utm_medium",
    b"utm_campaign",
    b"utm_content",
    b"utm_term",
    b"utm_id",
}
HOST = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}")
READ = {
    "/api/health",
    "/api/voice",
    "/api/features/usage",
    "/api/import/example",
    "/api/jobs/status",
    "/api/jobs/audio",
    *("/api/academy/source/" + key for key in ("roll", "press", "heel")),
}
LOGIN = """<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RepSense AI | Private review</title>
<main><h1>RepSense AI</h1><h2>Private live review</h2>
<p>Use a private browser window. This session expires after 20 minutes. Requests can spend credits. No browser saves.</p>
<form action="/login" method="post" autocomplete="off">
<label>Reviewer invitation <input type="password" name="invite" required maxlength="64" autocomplete="off"></label>
<label><input name="consent" type="checkbox" value="yes" required>I authorize live processing for actions I request.</label>
<button>Start live session</button></form></main></html>"""
log = logging.getLogger("repsense.events")


def public_tags(query: bytes) -> bool:
    """Accept literal, unique UTM keys and short ASCII labels only."""
    if len(query) > 512 or query.count(b"&") >= len(PUBLIC_TAGS):
        return False
    seen = set()
    for field in query.split(b"&"):
        key, _, raw = field.partition(b"=")
        if (
            key not in PUBLIC_TAGS
            or key in seen
            or not re.fullmatch(rb"(?:[A-Za-z0-9._~+-]|%[0-9a-fA-F]{2}){1,96}", raw)
        ):
            return False
        label = unquote_to_bytes(raw.replace(b"+", b" "))
        if not label.strip() or not re.fullmatch(rb"[A-Za-z0-9._~ -]+", label):
            return False
        seen.add(key)
    return True


def event(rid, kind, status, elapsed):
    log.info(
        json.dumps({"request_id": rid, "event": kind, "status": status, "ms": int(elapsed * 1000)})
    )


def category(status):
    return {
        401: "authentication",
        403: "authorization",
        429: "limit",
        502: "upstream",
        503: "unavailable",
        504: "timeout",
    }.get(status, "error" if status >= 400 else "request")


def cookie(response, value, max_age, name=COOKIE):
    response.set_cookie(
        name, value, secure=True, httponly=True, samesite="strict", path="/", max_age=max_age
    )


def secure(message, rid, host, path, review):
    headers = MutableHeaders(scope=message)
    headers["X-Request-ID"] = rid
    headers["Cache-Control"] = (
        "public,max-age=31536000,immutable"
        if message["status"] == 200
        and re.fullmatch(r"/assets/[\w.-]+-[\w-]{8,}\.(js|css|woff2?)", path)
        else "no-store"
    )
    headers["Strict-Transport-Security"] = "max-age=31536000"
    headers["Referrer-Policy"] = (
        "same-origin"
        if review
        and path in ("/", "/index.html", "/review")
        and headers.get("content-type", "").startswith("text/html")
        else "no-referrer"
    )
    headers["X-Content-Type-Options"] = "nosniff"
    headers["X-Frame-Options"] = "DENY"
    headers["Cross-Origin-Resource-Policy"] = "same-origin"
    headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
    headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; "
        f"connect-src 'self' wss://{host}; worker-src 'self'; img-src 'self' data:; "
        "media-src 'self' blob:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; "
        "form-action 'self'; object-src 'none'"
    )


class Hosted:
    def __init__(
        self,
        api,
        host: str,
        repository: AccessRepository | None = None,
        reviewers=None,
        *,
        public=None,
        bridge=None,
    ):
        if not HOST.fullmatch(host) or bool(repository) != bool(reviewers):
            raise RuntimeError("Check the exact HTTPS host and access configuration.")
        self.public = public
        self.public_live = bool(public and repository.public_live)
        self.bridge = bridge
        self.cowork_demo_limit = RateLimit(60)
        self.roots = ("/review",) if public else ("/", "/index.html")
        self.cookie_name = COOKIE
        if public:
            public.cookie_name = COOKIE + "-demo"
        self.api = api
        self.host = host
        self.store = repository
        self.reviewers = reviewers or {}
        self.build = demo.Build(directory=demo.DIST)
        self.index = (demo.DIST / "index.html").read_text(encoding="utf8")
        if "<head>" not in self.index:
            raise RuntimeError("Production index missing.")
        self.ready()

    def ready(self):
        if self.store:
            self.store.ready()

    async def sign_in(self, req):
        h = req.headers
        if (
            h.get("content-type") != "application/x-www-form-urlencoded"
            or "transfer-encoding" in h
            or not re.fullmatch(r"[0-9]{1,3}", h.get("content-length", ""))
        ):
            raise Denied(400)
        raw = await req.body()
        if len(raw) > 150 or not raw.isascii():
            raise Denied(400)
        try:
            fields = parse_qs(raw.decode("ascii"), max_num_fields=2, strict_parsing=True)
        except ValueError:
            raise Denied(400) from None
        code = fields.get("invite", [""])[0]
        if fields.get("consent") != ["yes"]:
            raise Denied(403)
        subject = self.reviewers.get(digest(code)) if re.fullmatch("[a-f0-9]{64}", code) else None
        token = self.store.login(subject)
        reply = RedirectResponse(self.roots[0], 303)
        cookie(reply, token, LIFETIME)
        return reply

    async def dispatch(self, scope, receive, send, rid):
        path = scope["path"]
        socket = scope["type"] == "websocket"
        method = scope.get("method", "WS")
        headers = Headers(scope=scope)
        visitor = self.public_live and (path in ("/", "/index.html") or path.startswith("/api/"))
        if headers.getlist("host") != [self.host]:
            raise Denied(400)
        if query := scope.get("query_string"):
            if (
                (self.store is not None and not visitor)
                or socket
                or method != "GET"
                or path not in ("/", "/index.html")
                or not public_tags(query)
            ):
                raise Denied(400)
            scope = {**scope, "query_string": b""}
        if scope.get("raw_path", path.encode()) != path.encode() or any(
            len(headers.getlist(h)) > 1
            for h in ("cookie", "content-type", "content-length", "x-repsense-view", "origin")
        ):
            raise Denied(400)
        if self.public and (
            visitor
            or path in ("/review", "/login", "/mcp")
            or path.startswith("/review/api/")
            or socket
        ):
            self.store.check_window()
            if path == "/mcp" and self.bridge and not socket:
                return await self.bridge.external(Request(scope, receive))
            if path.startswith("/review/api/"):
                path = path.removeprefix("/review")
                scope = {**scope, "path": path, "raw_path": path.encode()}
        if (method not in ("GET", "HEAD") or "origin" in headers) and headers.get(
            "origin"
        ) != "https://" + self.host:
            raise Denied(403)
        if headers.get("sec-fetch-site") == "cross-site" and (
            path.startswith("/api/") or method != "GET"
        ):
            raise Denied(403)
        if socket and (not self.store or path != "/api/companion/stream"):
            raise Denied(403)
        # Fixed public example only. Never resolve a visitor, private grant or provider.
        if path == "/api/cowork/demo" and (visitor or not self.store):
            if method != "GET":
                return Response(status_code=405, headers={"Allow": "GET"})
            if "transfer-encoding" in headers or headers.get("content-length", "0") != "0":
                raise Denied(400)
            try:
                self.cowork_demo_limit.acquire()
            except HTTPException as exc:
                raise Denied(exc.status_code) from None
            return JSONResponse(
                {
                    "schema": "repsense.week.v1",
                    "fictional": True,
                    "currentPlannedSessions": 3,
                    "loggedSessions": 2,
                    "loggedMinutes": 27,
                }
            )
        state = scope.setdefault("state", {})
        if method in ("GET", "HEAD"):
            if path in ("/healthz", "/readyz"):
                if path == "/readyz":
                    self.ready()
                return Response(status_code=204)
            if path not in ("/", "/index.html") and demo.ASSET.fullmatch(path[1:]):
                try:
                    return await self.build.get_response(path[1:], scope)
                except HTTPException:
                    raise Denied(404) from None
        req = WebSocket(scope, receive, send) if socket else Request(scope, receive)
        session = None
        token = req.cookies.get(VISITOR_COOKIE if visitor else self.cookie_name, "")
        if visitor:
            # The public cookie isolates jobs and quotas without a reviewer login.
            # Derive the same view after a free-service cold start.
            if not re.fullmatch("[a-f0-9]{64}", token):
                if method != "GET" or path not in ("/", "/index.html", "/api/health"):
                    raise Denied(403)
                token = secrets.token_hex(32)
            session = Visitor(
                "visitor:" + digest(token), digest("view:" + token)[:32], self.store.until
            )
            state["owner"] = session.view
        elif self.store:
            if method == "POST" and path == "/login":
                return await self.sign_in(req)
            try:
                session = self.store.lookup(token)
            except Denied as exc:
                if exc.status == 401 and method == "GET" and path in self.roots:
                    return HTMLResponse(LOGIN)
                raise
            if session.subject not in self.reviewers.values():
                self.store.logout(token)
                raise Denied(401)
            state["owner"] = session.view
            if method == "POST" and path == "/logout":
                self.store.logout(token)
                if self.bridge:
                    self.bridge.revoke(session.subject)
                reply = RedirectResponse(
                    "/", 303, headers={"Clear-Site-Data": '"cache", "storage"'}
                )
                cookie(reply, "", 0)
                return reply
        if method == "GET" and (path in self.roots or (visitor and path in ("/", "/index.html"))):
            view = session.view if session else "demo"
            ttl = max(0, session.expires - int(time.time())) if session else 0
            flags = ""
            if visitor:
                flags = ' data-public="on"'
            elif self.public:
                ttl = min(ttl, max(0, self.store.until - int(time.time())))
                flags = ' data-prefix="/review"'
                if self.bridge and session.subject in self.bridge.keys.values():
                    flags += ' data-cowork="on"'
            meta = f'<meta name="repsense-hosted" content="{view}" data-ttl="{ttl}"{flags}>'
            reply = HTMLResponse(self.index.replace("<head>", "<head>" + meta, 1))
            if visitor:
                cookie(reply, token, ttl, VISITOR_COOKIE)
            if not session and not re.fullmatch("[a-f0-9]{64}", token):
                cookie(reply, secrets.token_hex(32), 86400, self.cookie_name)
            return reply
        if not session and path in (
            "/api/import",
            "/api/academy/dub",
            "/api/jobs",
            "/api/jobs/status",
            "/api/jobs/audio",
        ):
            if not re.fullmatch("[a-f0-9]{64}", token):
                raise Denied(403)
            state["owner"] = digest(token)
        if session and not socket and (method != "GET" or path.startswith("/api/jobs")):
            if headers.get("x-repsense-view") != session.view:
                raise Denied(403)
        if session and not visitor and self.bridge and not socket and path == "/api/week":
            return await self.bridge.authorize(req, session)
        operation = path.removeprefix("/api/")
        if socket:

            def begin_stream():
                state["reservation"] = self.store.reserve(session, "companion/session")

            async def check_stream():
                while True:
                    await asyncio.sleep(2)
                    self.store.ready()
                    if self.public:
                        self.store.check_window()
                    if not visitor and self.store.lookup(token) != session:
                        raise Denied(401)

            state["check_stream"] = check_stream
            state["begin_stream"] = begin_stream
        elif method == "POST" and path.startswith("/api/") and operation in OPERATIONS:
            if self.store and operation != "companion/session":
                state["reservation"] = self.store.reserve(session, operation)
        elif not (
            (method == "POST" and path == "/api/plan/intent")
            or (method == "GET" and path in READ)
            or (method == "DELETE" and path == "/api/jobs")
            or (not session and method == "POST" and path == "/api/journal/sample")
        ):
            raise Denied(404)
        identity = ""
        if visitor or not session:
            identity = digest(token) if re.fullmatch("[a-f0-9]{64}", token) else "anonymous"
        context = demo_visitor.set(identity)
        marker = reservation_state.set(state if not socket and "reservation" in state else None)
        try:
            await self.api(scope, receive, send)
        finally:
            reservation_state.reset(marker)
            demo_visitor.reset(context)

    def release(self, state, rid):
        key = state.get("reservation")
        if not key:
            return

        def finish(task=None):
            try:
                self.store.finish(
                    key, rejected=state.get("local_rejection", False) and task is None
                )
            except Denied:
                event(rid, "lease_cleanup", 503, 0)

        task = state.get("accepted_task")
        if task:
            task.add_done_callback(finish)
        else:
            finish()

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":

            async def lifespan(message):
                if message["type"] == "lifespan.shutdown.complete":
                    tasks = []
                    for service in [self, self.public] if self.public else [self]:
                        jobs = service.api.state.jobs
                        tasks.extend(j.task for j in jobs.active.values() if j.task)
                        for key in list(jobs.active):
                            jobs.discard(key)
                    await asyncio.gather(*tasks, return_exceptions=True)
                    if self.public:
                        self.store.directory.cleanup()
                await send(message)

            return await self.api(scope, receive, lifespan)
        if (
            self.public
            and scope["type"] == "http"
            and (scope["path"] in ("/", "/index.html") or scope["path"].startswith("/api/"))
            and (not self.public_live or self.store.clock() >= self.store.until)
        ):
            return await self.public(scope, receive, send)
        scope.setdefault("state", {})
        rid = secrets.token_hex(12)
        started = time.monotonic()
        socket = scope["type"] == "websocket"
        status = 500
        sent = False
        limit = None

        async def output(message):
            nonlocal status, sent
            if message["type"] == "http.response.start":
                sent = True
                status = message["status"]
                state = scope["state"]
                if (
                    "reservation" in state
                    and not state.get("passed_gate")
                    and status in (400, 403, 404, 409, 411, 413, 415, 422, 429)
                ):
                    state["local_rejection"] = True
                secure(message, rid, self.host, scope["path"], bool(self.store))
            elif message["type"] == "websocket.close":
                sent = True
                status = 200 if message.get("code") == 1000 else 403
            await send(message)

        try:
            try:
                async with asyncio.timeout(55 if socket else 35):
                    result = await self.dispatch(scope, receive, output, rid)
                    if result is not None:
                        await result(scope, receive, output)
                    return
            except Denied as exc:
                status = exc.status
                limit = exc.limit
            except TimeoutError:
                status = 504
            except Exception:
                status = 500
            if not sent:
                if socket:
                    await send({"type": "websocket.close", "code": 1008})
                else:
                    detail = {
                        401: "Sign in again.",
                        429: "Request allowance reached.",
                        403: "Access denied.",
                        404: "Unavailable.",
                    }.get(status, "Request unavailable.")
                    headers = {"X-RepSense-Limit": limit} if limit else {}
                    await JSONResponse({"detail": detail}, status_code=status, headers=headers)(
                        scope, receive, output
                    )
        finally:
            self.release(scope.get("state", {}), rid)
            event(rid, category(status), status, time.monotonic() - started)


def create_service():
    host = os.environ.get("REPSENSE_HOST", "")
    profile = os.environ.get("REPSENSE_ACCESS", "demo")
    mode = os.environ.get("REPSENSE_MODE", "mock")
    required = (
        "index.html",
        "mark.svg",
        "sprint.webp",
        "squat.webp",
        "voice-capture.js",
        "companion-capture.js",
        "models/pose_lite_v1.task",
        "mediapipe/vision_wasm_module_internal.wasm",
        "mediapipe/vision_wasm_internal.wasm",
    )
    if not all((demo.DIST / name).is_file() for name in required):
        raise RuntimeError("Build the production frontend and vision assets first.")
    if not HOST.fullmatch(host):
        raise RuntimeError("Set REPSENSE_HOST to one exact DNS hostname.")

    def public_service():
        return Hosted(
            create_app(MockCoach(), voice=MockVoice(), hosted_host=host, public_demo=True), host
        )

    if profile == "demo" and mode == "mock":
        return public_service()
    public_live = profile == "public-live"
    if public_live and os.getenv("REPSENSE_KEY_SOURCE") != "mount":
        raise RuntimeError("Public live access requires mounted keys.")
    temporary = profile == "hackathon" or public_live
    if (not temporary and profile != "reviewer") or mode != "live":
        raise RuntimeError("Use demo with mock or reviewer/hackathon/public-live with live.")
    try:
        reviewers = json.loads(os.environ["REPSENSE_REVIEWERS"], object_pairs_hook=unique)
        if not (
            isinstance(reviewers, dict)
            and 1 <= len(reviewers) <= 10
            and all(
                re.fullmatch("[a-f0-9]{64}", k) and re.fullmatch("[a-z][a-z0-9_-]{1,31}", v)
                for k, v in reviewers.items()
            )
        ):
            raise ValueError
        budget = int(os.environ["REPSENSE_BUDGET_MILLI"])
        costs = json.loads(os.environ["REPSENSE_COSTS_MILLI"], object_pairs_hook=unique)
        bridge = None
        if temporary:
            if os.environ["REPSENSE_EPHEMERAL"] != "accept-reset" or len(
                set(reviewers.values())
            ) != len(reviewers):
                raise ValueError
            until = int(os.environ["REPSENSE_UNTIL"])
            if until <= time.time():
                return public_service()
            ledger = TemporaryLedger(budget, costs, until, public_live=public_live)
            if "REPSENSE_COWORK_KEYS" in os.environ:
                keys = json.loads(os.environ["REPSENSE_COWORK_KEYS"], object_pairs_hook=unique)
                if not (
                    isinstance(keys, dict)
                    and keys
                    and len(keys) == len(set(keys.values()))
                    and all(
                        re.fullmatch("[a-f0-9]{64}", k)
                        and k not in reviewers
                        and v in reviewers.values()
                        for k, v in keys.items()
                    )
                ):
                    raise ValueError
                bridge = WeeklyBridge(keys, ledger)
        else:
            ledger = Ledger(Path("/data/review.db"), budget, costs)
        ledger.ready()
    except Exception:
        raise RuntimeError(
            "Check reviewer hashes, reviewed spending caps, window and ledger configuration."
        ) from None
    lessons = None
    if os.getenv("REPSENSE_DUBBING") == "on":
        from .academy import storage_host_allowed

        storage = os.getenv("REPSENSE_DUB_STORAGE_HOST", "")
        if not storage_host_allowed(storage) and not (temporary and storage == "api.sarvam.ai"):
            raise RuntimeError("Confirm the exact authorized Dubbing storage host first.")
    if os.getenv("REPSENSE_DUBBING") == "on" or os.getenv("REPSENSE_PRIVATE_AUDIO") in (
        "on",
        "mount",
    ):
        from package_academy import installed, mounted

        try:
            if temporary and os.getenv("REPSENSE_PRIVATE_AUDIO") == "mount":
                lessons = mounted()
            else:
                installed()
        except Exception:
            raise RuntimeError("Restore the authorized private Academy edition first.") from None
    return Hosted(
        create_app(hosted_host=host, lessons=lessons, public_live=public_live),
        host,
        ledger,
        reviewers,
        public=public_service() if temporary else None,
        bridge=bridge,
    )
