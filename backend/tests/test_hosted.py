import json
import logging
import re
import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import demo
from app.hosted import COOKIE, VISITOR_COOKIE, Hosted, create_service
from app.ledger import (
    OPERATIONS,
    Denied,
    Ledger,
    TemporaryLedger,
    digest,
    dub_allowance,
    initialize,
)
from app.main import create_app
from app.mock import MockCoach
from app.voice import MockVoice

HOST = "review.example"
ROOT = "https://" + HOST
ORIGIN = {"origin": ROOT}
CHAT = {"mode": "live", "language": "en", "question": "How can I improve my squat form?"}


class Injected:
    mode = "live"
    calls = 0

    async def answer(self, request):
        self.calls += 1
        if self.calls == 1:
            raise TimeoutError("PRIVATE ERROR")
        return "Try a slow squat."

    async def call(self, ws, language, frames):
        await ws.send_text("listening")


@pytest.fixture
def assets(tmp_path, monkeypatch):
    monkeypatch.setattr(demo, "DIST", tmp_path)
    monkeypatch.setenv("REPSENSE_HOST", HOST)
    monkeypatch.setenv("REPSENSE_ACCESS", "demo")
    for p in (
        "index.html",
        "voice-capture.js",
        "companion-capture.js",
        "mark.svg",
        "sprint.webp",
        "squat.webp",
        "models/pose_lite_v1.task",
        "mediapipe/vision_wasm_module_internal.wasm",
        "mediapipe/vision_wasm_internal.wasm",
        "assets/index-12345678.js",
        "private.wav",
    ):
        target = tmp_path / p
        target.parent.mkdir(exist_ok=True)
        target.write_text("<head></head>")
    return tmp_path


@pytest.fixture
def service(assets):
    db = assets / "review.db"
    initialize(db)
    ledger = Ledger(db, 1000, {k: 10 for k in OPERATIONS})
    coach = Injected()
    api = create_app(coach, hosted_host=HOST, companion=coach)
    return Hosted(api, HOST, ledger, {digest("a" * 64): "one", digest("b" * 64): "two"}), coach


def login(client, c):
    r = client.post(
        "/login", data={"invite": c * 64, "consent": "yes"}, headers=ORIGIN, follow_redirects=False
    )
    assert r.status_code == 303
    assert all(
        x in r.headers["set-cookie"]
        for x in ("Secure", "HttpOnly", "SameSite=strict", "Max-Age=1200", COOKIE)
    )
    view = re.search('name="repsense-hosted" content="([a-f0-9]{32})"', client.get("/").text)[1]
    return {**ORIGIN, "x-repsense-view": view}


def test_public_build_is_fixed_mock(assets, monkeypatch):
    with TestClient(create_service(), base_url=ROOT) as c:
        assert 'content="demo"' in c.get("/").text
        assert c.get("/readyz").status_code == c.get("/healthz").status_code == 204
        assert "immutable" in c.get("/assets/index-12345678.js").headers["cache-control"]
        assert (
            c.get("/mediapipe/vision_wasm_internal.wasm").headers["content-type"]
            == "application/wasm"
        )
        assert c.get("/models/pose_lite_v1.task").is_success
        for path in ["/private.wav", "/api/not-a-route", "/openapi.json", "/api/coach/"]:
            assert c.get(path).status_code == 404
        assert c.get("/", headers={"host": "other.example"}).status_code == 400
        assert c.get("/api/health").json()["mode"] == "mock"
        assert len(c.get("/api/academy/source/press").content) == 32044
        assert c.post("/api/coach", json=CHAT, headers=ORIGIN).status_code == 409
        assert c.post("/api/coach", json={**CHAT, "mode": "mock"}, headers=ORIGIN).is_success
        assert c.post("/api/coach", json=CHAT).status_code == 403
    monkeypatch.setenv("REPSENSE_ACCESS", "reviewer")
    with pytest.raises(RuntimeError):
        create_service()


@pytest.mark.parametrize("path", ["/", "/index.html"])
def test_public_navigation_ignores_tags(assets, caplog, path):
    caplog.set_level(logging.INFO, logger="repsense.events")
    with TestClient(create_service(), base_url=ROOT) as c:
        clean = c.get(path)
        for query in (
            "utm_source=chatgpt.com",
            "utm_medium=link&utm_campaign=sample%20label&utm_content=A+B"
            "&utm_term=abc%2Dxyz&utm_id=1_2~3&utm_source=private-marker",
        ):
            r = c.get(path + "?" + query, headers={"sec-fetch-site": "cross-site"})
            assert r.status_code == clean.status_code == 200
            assert r.content == clean.content
            assert r.headers["referrer-policy"] == "no-referrer"
            assert r.headers["cache-control"] == "no-store"
            assert "private-marker" not in str(r.headers)
        assert "private-marker" not in caplog.text


@pytest.mark.parametrize(
    "query",
    [
        "utm_source=x&utm_source=y",
        "utm_source=a&next=b",
        "utm_Source=x",
        "utm%5fsource=x",
        "utm_source",
        "utm_source=",
        "utm_source=+%20",
        "utm_source=x&",
        "utm_source=a=b",
        "utm_source=%",
        "utm_source=%2G",
        "utm_source=%ff",
        "utm_source=%00",
        "utm_source=%0D%0A",
        "utm_source=%3Cscript%3E",
        "utm_source=%252f",
        "utm_source=a%26id%3Db",
        "utm_source=https://other.example",
        "utm_source=" + "a" * 97,
        "utm_id=1&" * 6 + "utm_term=x",
        "utm_id=" + "%41" * 96 + "&utm_source=" + "%42" * 96,
    ],
)
def test_public_navigation_rejects_bad_tags(assets, query):
    with TestClient(create_service(), base_url=ROOT) as c:
        r = c.get("/?" + query)
        assert r.status_code == 400
        assert r.json() == {"detail": "Request unavailable."}


def test_tags_do_not_extend_public_routes(assets):
    tag = "?utm_source=chatgpt.com"
    with TestClient(create_service(), base_url=ROOT) as c:
        for path in ("/api/health", "/readyz", "/healthz", "/mark.svg", "/%69ndex.html"):
            assert c.get(path + tag).status_code == 400
        for path in ("/", "/api/coach", "/login", "/logout"):
            assert c.post(path + tag, headers=ORIGIN).status_code == 400
        assert c.head("/" + tag).status_code == 400
        assert c.get("/" + tag, headers={"host": "other.example"}).status_code == 400
        assert c.get("/" + tag, headers={"origin": "https://other.example"}).status_code == 403


def test_tags_never_reach_reviewer_or_spend(service, assets):
    app, coach = service
    tag = "?utm_source=chatgpt.com"
    with TestClient(app, base_url=ROOT) as c:
        assert c.get("/" + tag).status_code == 400
        assert c.post("/login" + tag, headers=ORIGIN).status_code == 400
        headers = login(c, "a")
        assert c.get("/index.html" + tag).status_code == 400
        assert c.post("/api/coach" + tag, json=CHAT, headers=headers).status_code == 400
        assert c.post("/logout" + tag, headers=ORIGIN).status_code == 400
        with pytest.raises(WebSocketDisconnect) as denied:
            with c.websocket_connect(
                "wss://" + HOST + "/api/companion/stream" + tag, headers=headers
            ):
                pytest.fail("Unexpected socket")
        assert denied.value.code == 1008
        assert coach.calls == 0
        with closing(sqlite3.connect(assets / "review.db")) as db:
            assert db.execute("SELECT count(*) FROM usage").fetchone() == (0,)


def test_all_routes_auth_csrf_and_expiry(service):
    app, coach = service
    with TestClient(app, base_url=ROOT) as c:
        assert "Private live review" in c.get("/").text
        for route in app.api.routes:
            if route.path.startswith("/api/"):
                for method in getattr(route, "methods", []):
                    assert (
                        c.request(
                            method, route.path.replace("{lesson}", "press"), headers=ORIGIN
                        ).status_code
                        == 401
                    )
        assert c.post("/login", data={"invite": "a" * 64}, headers=ORIGIN).status_code == 403
        assert (
            c.post(
                "/login", data={"invite": "x" * 64, "consent": "yes"}, headers=ORIGIN
            ).status_code
            == 401
        )
        h = login(c, "a")
        for headers in (
            ORIGIN,
            {},
            {**h, "origin": "https://other.example"},
            {**h, "sec-fetch-site": "cross-site"},
        ):
            assert c.post("/api/coach", json=CHAT, headers=headers).status_code == 403
        assert c.post("/api/coach/", json=CHAT, headers=h).status_code == 404
        assert c.post("/api/%63oach", json=CHAT, headers=h).status_code == 400
        assert c.get("/api/health").headers["cache-control"] == "no-store"
        assert c.get("/api/health").headers.get("access-control-allow-origin") is None
        assert c.post("/logout", headers=ORIGIN, follow_redirects=False).status_code == 303
        assert c.get("/api/health").status_code == 401
        login(c, "a")
        app.store.clock = lambda: 10**10
        assert c.get("/api/health").status_code == 401
        assert coach.calls == 0


def test_timeout_is_not_refunded_and_storage_failure_blocks(service, assets, caplog):
    app, coach = service
    caplog.set_level(logging.INFO, logger="repsense.events")
    with TestClient(app, base_url=ROOT) as c:
        h = login(c, "a")
        r = c.post("/api/coach", json=CHAT, headers=h)
        assert r.status_code in (502, 504) and "PRIVATE" not in r.text
        assert r.headers["x-request-id"] in caplog.text
        assert not any(v in caplog.text for v in (CHAT["question"], "PRIVATE", c.cookies[COOKIE]))
        assert c.post("/api/coach", json=CHAT, headers=h).is_success
        with closing(sqlite3.connect(assets / "review.db")) as db, db:
            assert db.execute("SELECT sum(amount),sum(until) FROM usage").fetchone() == (20, 0)
            db.execute("UPDATE control SET enabled=0")
        assert c.get("/readyz").status_code == 503
        assert c.post("/api/coach", json=CHAT, headers=h).status_code == 503
        assert coach.calls == 2


def test_dub_limit_and_ledger_budget(monkeypatch):
    monkeypatch.delenv("REPSENSE_DUB_MAX_JOBS", raising=False)
    assert dub_allowance() == 3
    for invalid in ("", "-1", "0", "6", "1.5", "unlimited"):
        monkeypatch.setenv("REPSENSE_DUB_MAX_JOBS", invalid)
        with pytest.raises(ValueError):
            dub_allowance()
    for ceiling, budget in [(2, 40000), (5, 16000)]:
        monkeypatch.setenv("REPSENSE_DUB_MAX_JOBS", str(ceiling))
        ledger = TemporaryLedger(budget, {"academy/dub": 8000}, time.time() + 600)
        try:
            for name in ("one", "two"):
                session = ledger.lookup(ledger.login(name))
                ledger.finish(ledger.reserve(session, "academy/dub"))
            with pytest.raises(Denied):
                ledger.reserve(ledger.lookup(ledger.login("three")), "academy/dub")
        finally:
            ledger.directory.cleanup()


def test_owner_bound_jobs(assets):
    db = assets / "review.db"
    initialize(db)
    api = create_app(MockCoach(), hosted_host=HOST, voice=MockVoice(), public_demo=True)
    # Exercise an injected, deterministic job in the same private ASGI gate.
    app = Hosted(
        api,
        HOST,
        Ledger(db, 1000, {"academy/dub": 100}),
        {digest("a" * 64): "one", digest("b" * 64): "two"},
    )
    with TestClient(app, base_url=ROOT) as c:
        a = login(c, "a")
        token = {"x-repsense-job": "1" * 64}
        h = {**a, **token, "x-repsense-mode": "mock", "x-repsense-confirm": "yes"}
        assert (
            c.post(
                "/api/academy/dub", json={"lesson": "press", "target": "hi-IN"}, headers=h
            ).status_code
            == 202
        )
        owner = c.cookies[COOKIE]
        assert c.get("/api/jobs/status", headers=h).status_code == 200
        other = login(c, "b")
        assert c.get("/api/jobs/status", headers=h).status_code == 403
        for path in ("status", "audio"):
            assert c.get("/api/jobs/" + path, headers={**other, **token}).status_code == 404
        c.delete("/api/jobs", headers={**other, **token})
        c.cookies.clear()
        c.cookies.set(COOKIE, owner)
        assert c.get("/api/jobs/status", headers=h).status_code == 200
        assert c.delete("/api/jobs", headers=h).status_code == 204
    assert not api.state.jobs.active


def test_socket_owner_and_origin(service):
    app, _ = service
    stream = "wss://" + HOST + "/api/companion/stream"
    with TestClient(app, base_url=ROOT) as c:
        with pytest.raises(WebSocketDisconnect), c.websocket_connect(stream, headers=ORIGIN.copy()):
            pass
        a = login(c, "a")
        ticket = c.post(
            "/api/companion/session",
            headers={**a, "x-repsense-start": "conversation"},
            json={"mode": "live", "confirmed": True, "language": "Hindi"},
        ).json()["ticket"]
        owner = c.cookies[COOKIE]
        with (
            pytest.raises(WebSocketDisconnect),
            c.websocket_connect(stream, headers={"origin": "https://other.example"}),
        ):
            pass
        login(c, "b")
        with c.websocket_connect(
            stream, headers={**ORIGIN, "cookie": COOKIE + "=" + c.cookies[COOKIE]}
        ) as ws:
            ws.send_text(ticket)
            assert ws.receive()["code"] == 1008
        c.cookies.clear()
        c.cookies.set(COOKIE, owner)
        with c.websocket_connect(
            stream, headers={**ORIGIN, "cookie": COOKIE + "=" + c.cookies[COOKIE]}
        ) as ws:
            ws.send_text(ticket)
            assert ws.receive_text() == "listening"
        with pytest.raises(WebSocketDisconnect), c.websocket_connect(stream, headers=ORIGIN.copy()):
            pass


def test_atomic_restart_and_expiry(tmp_path):
    db = tmp_path / "usage.db"
    now = [10000]

    def connect():
        return Ledger(db, 30, {"coach": 10, "import": 10}, lambda: now[0])

    with pytest.raises(Denied):
        connect().ready()
    assert not db.exists()
    initialize(db)
    s = connect()
    sessions = [s.lookup(s.login(str(i))) for i in range(4)]

    def accept(person):
        try:
            return connect().reserve(person, "coach")
        except Denied:
            return None

    with ThreadPoolExecutor(8) as pool:
        ids = list(filter(None, pool.map(accept, sessions * 2)))
    assert len(ids) == 2
    assert not accept(sessions[2])
    now[0] += 241
    lease = connect().reserve(sessions[0], "import")
    connect().finish(lease)
    assert not accept(sessions[0])
    with pytest.raises(FileExistsError):
        initialize(db)


def test_caps_and_closed_operation_set(tmp_path):
    db = tmp_path / "usage.db"
    initialize(db)
    ledger = Ledger(db, 200000, {"coach": 30000, "import": 1})
    a, b, c, d = (ledger.lookup(ledger.login(x)) for x in "abcd")
    for user in (a, b, c):
        ledger.finish(ledger.reserve(user, "coach"))
    for person, op in [(a, "plan"), (a, "coach"), (d, "coach")]:
        with pytest.raises(Denied):
            ledger.reserve(person, op)
    ledger.finish(ledger.reserve(a, "import"))
    with pytest.raises(Denied):
        ledger.reserve(b, "import")


def test_public_planner_sessions_are_independent(assets):
    service = create_service()
    body = dict(goal="habit", level="beginner", days=2, minutes=15, equipment="none", mode="mock")
    with TestClient(service, base_url=ROOT) as c:
        for _ in range(2):
            c.cookies.clear()
            c.get("/")
            for i in range(5):
                assert c.post("/api/plan", json=body, headers=ORIGIN).status_code == (
                    429 if i == 4 else 200
                )


@pytest.fixture
def sprint(assets, monkeypatch):
    from app import hosted

    provider = Injected()

    def injected(*args, **kwargs):
        return create_app(*args, **kwargs) if args else create_app(provider, **kwargs)

    monkeypatch.setattr(hosted, "create_app", injected)
    for key, value in {
        "ACCESS": "hackathon",
        "MODE": "live",
        "EPHEMERAL": "accept-reset",
        "UNTIL": str(int(time.time()) + 600),
        "REVIEWERS": json.dumps({digest("a" * 64): "judge", digest("b" * 64): "other"}),
        "COWORK_KEYS": json.dumps({digest("c" * 64): "judge", digest("d" * 64): "other"}),
        "BUDGET_MILLI": "100",
        "COSTS_MILLI": '{"coach":50}',
    }.items():
        monkeypatch.setenv("REPSENSE_" + key, value)
    return provider


def review(c):
    r = c.post("/login", data={"invite": "a" * 64, "consent": "yes"}, headers=ORIGIN)
    assert r.url.path == "/review" and 'data-prefix="/review"' in r.text
    return {**ORIGIN, "x-repsense-view": re.search('content="([a-f0-9]{32})"', r.text)[1]}


def test_split_profile(sprint):
    service = create_service()
    with TestClient(service, base_url=ROOT) as c:
        assert 'content="demo"' in c.get("/?utm_source=event").text
        assert "Private live review" in c.get("/review").text
        assert c.get("/review?utm_source=event").status_code == 400
        assert c.get("/review/api/health").status_code == 401
        h = review(c)
        assert c.get("/review/api/health", headers=h).json()["mode"] == "live"
        assert c.get("/api/health", headers=h).json()["mode"] == "mock"
        assert 'content="demo"' in c.get("/").text
        assert c.post("/api/coach", headers=h, json=CHAT).status_code == 409
        url = "/review/api/coach"
        assert c.post(url, headers=ORIGIN, json=CHAT).status_code == 403
        assert (
            c.post(url, headers={**h, "origin": "https://evil.example"}, json=CHAT).status_code
            == 403
        )
        assert c.post(url, headers={**h, "host": "evil.example"}, json=CHAT).status_code == 400
        assert sprint.calls == 0
        assert c.post(url, headers=h, json=CHAT).status_code == 502
        assert c.post(url, headers=h, json=CHAT).status_code == 200
        assert c.post(url, headers=h, json=CHAT).status_code == 429
        assert sprint.calls == 2
        service.store.until = 0
        assert c.post(url, headers=h, json=CHAT).status_code == 403
        assert c.get("/api/health").json()["mode"] == "mock"
    assert not Path(service.store.directory.name).exists()


@pytest.mark.parametrize(
    ("key", "value"),
    [
        ("EPHEMERAL", "off"),
        ("BUDGET_MILLI", "100001"),
        ("UNTIL", "9999999999"),
        ("COWORK_KEYS", json.dumps({digest("a" * 64): "judge"})),
        ("COWORK_KEYS", json.dumps({digest("e" * 64): "outsider"})),
        ("COSTS_MILLI", '{"coach":0}'),
    ],
)
def test_closed_sprint(sprint, monkeypatch, key, value):
    monkeypatch.setenv("REPSENSE_" + key, value)
    with pytest.raises(RuntimeError):
        create_service()


def test_restarted_window(sprint, monkeypatch):
    with TestClient(create_service(), base_url=ROOT) as c:
        review(c)
        old = c.cookies[COOKIE]
    with TestClient(create_service(), base_url=ROOT) as c:
        c.cookies.set(COOKIE, old)
        assert c.get("/review/api/health").status_code == 401
    monkeypatch.setenv("REPSENSE_UNTIL", "1")
    assert create_service().store is None


@pytest.mark.parametrize("profile", ["hackathon", "public-live"])
def test_hosted_activation_isolates_agents(assets, monkeypatch, profile):
    from io import BytesIO

    import package_academy
    from app import main

    settings = {
        "ACCESS": profile,
        "MODE": "live",
        "KEY_SOURCE": "mount",
        "EPHEMERAL": "accept-reset",
        "UNTIL": str(int(time.time()) + 7200),
        "REVIEWERS": json.dumps({digest("a" * 64): "owner"}),
        "BUDGET_MILLI": "40000",
        "COSTS_MILLI": '{"coach":1000,"companion/session":5000}',
        "VOICE": "on",
        "TTS_MODEL": "bulbul:v3",
        "TTS_SPEAKER": "shubh",
        "DISCUSSION_TURNS": "3",
        "DISCUSSION_SECONDS": "90",
        "DISCUSSION_PHRASE": "6",
        "DOCUMENT_AI": "on",
        "GEMMA": "on",
        "DUBBING": "on",
        "PRIVATE_AUDIO": "mount",
        "DUB_STORAGE_HOST": "saas-prod-studio-app.s3.amazonaws.com",
        "DUB_MAX_JOBS": "1",
        "COMPANION": "on",
        "AGENT_ORG": "org",
        "AGENT_WORKSPACE": "workspace",
        "AGENT_APP": "app",
        "AGENT_VERSION": "1",
        "AGENT_POLICY": "fitness-v1:1",
        "AGENT_WS_HOST": "apps.sarvam.ai",
    }
    for name, value in settings.items():
        monkeypatch.setenv("REPSENSE_" + name, value)
    monkeypatch.delenv("REPSENSE_COWORK_KEYS", raising=False)
    monkeypatch.setattr(package_academy, "mounted", lambda: {"press": b"fixture"})
    files = {"SARVAM_API_KEY": b"models-fixture"}
    original = Path.open

    def synthetic(path, *args, **kwargs):
        if path.parent == Path("/etc/secrets"):
            if path.name not in files:
                raise FileNotFoundError
            return BytesIO(files[path.name])
        return original(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", synthetic)
    with pytest.raises(RuntimeError, match="SARVAM_VOICE_AGENTS_API_KEY"):
        main._live_key(hosted_agent=True)
    files["SARVAM_VOICE_AGENTS_API_KEY"] = b"models-fixture"
    with pytest.raises(RuntimeError, match="separate"):
        main._live_key(hosted_agent=True)
    files["SARVAM_VOICE_AGENTS_API_KEY"] = b"agents-fixture"
    captured = []
    monkeypatch.setattr(main, "Samvaad", lambda s, key: captured.append(key) or Injected())
    with TestClient(create_service(), base_url=ROOT) as c:
        if profile == "public-live":
            page = c.get("/")
            assert "models-fixture" not in page.text and "agents-fixture" not in page.text
            health = c.get("/api/health")
            assert health.json()["mode"] == "live"
            assert health.headers["x-repsense-companion"] == "on"
            assert health.headers["x-repsense-review"] == "on"
            assert health.headers["x-repsense-dubbing"] == "pinned"
            assert c.get("/api/voice").json()["enabled"]
            assert c.get("/api/academy/source/press").content == b"fixture"
        else:
            assert c.get("/api/health").json()["mode"] == "mock"
        assert c.get("/review/api/health").status_code == 401
        headers = review(c)
        health = c.get("/review/api/health", headers=headers)
        assert health.json()["mode"] == "live"
        assert health.headers["x-repsense-companion"] == "on"
        assert health.headers["x-repsense-review"] == "on"
        assert c.get("/review/api/voice", headers=headers).json()["enabled"]
        assert c.post("/mcp", json={}).status_code != 200
        assert len(captured) == 1 and captured[0].get_secret_value() == "agents-fixture"
        assert main._live_key().get_secret_value() == "models-fixture"
        assert "fixture" not in health.text


@pytest.mark.parametrize("version", ["2025-11-25", "2025-06-18", "2025-03-26"])
def test_cowork_hosted_handshake_and_one_read(sprint, version):
    with TestClient(create_service(), base_url=ROOT) as c:
        h = review(c)
        h["x-repsense-confirm"] = "yes"
        week = dict(
            schema="repsense.week.v1",
            fictional=True,
            currentPlannedSessions=3,
            loggedSessions=2,
            loggedMinutes=27,
        )
        assert c.post("/review/api/week", headers=h, json=week).status_code == 204
        c.cookies.clear()
        headers = {"Accept": "application/json, text/event-stream"}

        def send(method, **params):
            body = {"jsonrpc": "2.0", "method": method, "params": params}
            if not method.startswith("notifications/"):
                body["id"] = "one"
            response = c.post("/mcp", json=body, headers=headers)
            assert response.headers["cache-control"] == "no-store"
            return response

        assert send("tools/list").status_code == 401
        headers["Authorization"] = "Bearer " + "c" * 64
        assert c.get("/mcp", headers=headers).status_code == 405
        init = send(
            "initialize",
            protocolVersion=version,
            capabilities={},
            clientInfo={"name": "offline", "version": "1"},
        )
        assert init.json()["result"]["protocolVersion"] == version
        headers["MCP-Protocol-Version"] = "invalid"
        assert send("tools/list").status_code == 400
        if version == "2025-03-26":
            del headers["MCP-Protocol-Version"]
        else:
            headers["MCP-Protocol-Version"] = version
        assert send("notifications/initialized").status_code == 202
        assert send("ping").json()["result"] == {}
        info = send("tools/list", _meta={"progressToken": "test"}).json()["result"]
        assert [tool["name"] for tool in info["tools"]] == ["reviewed_week"]
        assert info["tools"][0]["annotations"]["readOnlyHint"]
        assert (
            "error"
            in send("tools/call", name="reviewed_week", arguments={"subject": "other"}).json()
        )
        result = send(
            "tools/call",
            name="reviewed_week",
            arguments={},
            _meta={"progressToken": 1, "subject": "other"},
        ).json()["result"]
        assert json.loads(result["content"][0]["text"]) == week
        if version == "2025-03-26":
            assert "structuredContent" not in result
        else:
            assert result["structuredContent"] == week
        assert send("tools/call", name="reviewed_week").status_code == 401
        assert sprint.calls == 0


@pytest.mark.parametrize("profile", ["hackathon", "public-live"])
def test_private_week(sprint, monkeypatch, profile):
    from app.weekly_connector import VERSION

    monkeypatch.setenv("REPSENSE_ACCESS", profile)
    monkeypatch.setenv("REPSENSE_KEY_SOURCE", "mount")
    with TestClient(create_service(), base_url=ROOT) as c:
        h = review(c)
        url = "/review/api/week"
        week = {
            "schema": "repsense.week.v1",
            "fictional": True,
            "loggedSessions": 2,
            "loggedMinutes": 27,
        }
        assert c.post(url, headers=h, json=week).status_code == 400
        h["x-repsense-confirm"] = "yes"
        assert c.post(url, headers=h, json=dict(week, reflection="private")).status_code == 400
        assert c.post(url, headers=h, json=week).status_code == 204
        cookies = c.cookies

        def rpc(key="c", method="tools/call", **extra):
            headers = {
                "authorization": "Bearer " + key * 64,
                "MCP-Protocol-Version": VERSION,
                **extra,
            }
            body = {
                "jsonrpc": "2.0",
                "id": 1,
                "method": method,
                "params": {} if method == "tools/list" else {"name": "reviewed_week"},
            }
            return c.post("/mcp", headers=headers, json=body)

        assert rpc().status_code == 403
        token = cookies[COOKIE]
        c.cookies.clear()
        assert rpc("a").status_code == 401
        assert rpc("d").status_code == 401
        assert rpc(origin=ROOT).status_code == 403
        assert rpc().json()["result"]["structuredContent"] == week
        assert rpc().status_code == 401
        assert rpc(method="tools/list").json()["result"]["tools"][0]["name"] == "reviewed_week"
        for action in ("revoke", "logout"):
            c.cookies.set(COOKIE, token)
            assert c.post(url, headers=h, json=week).status_code == 204
            if action == "revoke":
                assert c.delete(url, headers=h).status_code == 204
            else:
                assert c.post("/logout", headers=h, follow_redirects=False).status_code == 303
            c.cookies.clear()
            assert rpc().status_code == 401


@pytest.mark.parametrize("storage", ["api.sarvam.ai", "saas-prod-studio-app.s3.amazonaws.com"])
def test_temporary_audio_mount_and_host_policy(sprint, monkeypatch, storage):
    import package_academy

    monkeypatch.setattr(package_academy, "mounted", lambda: {"press": b"private fixture"})
    monkeypatch.setenv("REPSENSE_PRIVATE_AUDIO", "mount")
    monkeypatch.setenv("REPSENSE_DUBBING", "on")
    monkeypatch.setenv("REPSENSE_DUB_STORAGE_HOST", "api.sarvam.ai.invalid")
    with pytest.raises(RuntimeError):
        create_service()
    monkeypatch.setenv("REPSENSE_DUB_STORAGE_HOST", "other.s3.amazonaws.com")
    with pytest.raises(RuntimeError):
        create_service()
    monkeypatch.setenv("REPSENSE_DUB_STORAGE_HOST", storage)
    with TestClient(create_service(), base_url=ROOT) as c:
        path = "/api/academy/source/press"
        assert c.get("/review" + path).status_code == 401
        review(c)
        assert c.get("/review" + path).content == b"private fixture"
        assert c.get(path).content != b"private fixture"


@pytest.fixture
def judging(sprint, monkeypatch):
    from app import hosted
    from app.planning import SamplePlanner
    from app.review import Assessment

    class OfflinePlan(SamplePlanner):
        mode = "live"

    class OfflineReview:
        async def assess(self, plan):
            return Assessment(strength="spacing", concerns=["time"], priority="pace")

    def injected(*args, **kwargs):
        if args:
            return create_app(*args, **kwargs)
        return create_app(
            sprint, companion=sprint, planner=OfflinePlan(), gemma=OfflineReview(), **kwargs
        )

    monkeypatch.setattr(hosted, "create_app", injected)
    for name, value in {
        "ACCESS": "public-live",
        "KEY_SOURCE": "mount",
        "UNTIL": str(int(time.time()) + 7 * 86400),
        "BUDGET_MILLI": "700000",
        "COSTS_MILLI": json.dumps({k: 1000 for k in OPERATIONS}),
        "DUB_MAX_JOBS": "5",
    }.items():
        monkeypatch.setenv("REPSENSE_" + name, value)
    return create_service()


def visit(c):
    page = c.get("/?utm_source=judging")
    assert 'data-public="on"' in page.text
    assert "data-prefix" not in page.text and "data-cowork" not in page.text
    assert COOKIE not in c.cookies
    assert all(x in page.headers["set-cookie"] for x in ("HttpOnly", "SameSite=strict", "Secure"))
    return {**ORIGIN, "x-repsense-view": re.search('content="([a-f0-9]{32})"', page.text)[1]}


def test_public_cowork_demo_is_fixed_and_isolated(judging, sprint):
    path = "/api/cowork/demo"
    with TestClient(judging, base_url=ROOT) as c:
        response = c.get(path)
        assert response.status_code == 200
        assert response.json() == {
            "schema": "repsense.week.v1",
            "fictional": True,
            "currentPlannedSessions": 3,
            "loggedSessions": 2,
            "loggedMinutes": 27,
        }
        assert not c.cookies
        assert c.get("/review/api/cowork/demo").status_code == 401
        assert c.get(path + "?user=owner").status_code == 400
        assert c.request("GET", path, content=b"{}").status_code == 400
        assert c.get(path, headers={"host": "other.example"}).status_code == 400
        for method in ("POST", "PUT", "DELETE"):
            assert c.request(method, path, headers=ORIGIN).status_code == 405
        visit(c)
        assert c.get(path).json() == response.json()
        review(c)
        assert c.get(path).json() == response.json()
        assert not judging.bridge.grants
        assert sprint.calls == 0
        judging.cowork_demo_limit.per_minute = 3
        assert c.get(path).status_code == 429
        assert c.get("/api/health").json()["mode"] == "live"
        with judging.store.transaction() as db:
            assert db.execute("SELECT count(*) FROM usage").fetchone() == (0,)


def test_public_judging_boundary(judging, sprint):
    with TestClient(judging, base_url=ROOT) as c:
        assert c.get("/api/health").json()["mode"] == "live"
        assert c.post("/api/coach", headers=ORIGIN, json=CHAT).status_code == 403
        h = visit(c)
        assert c.get("/review/api/health").status_code == 401
        assert c.post("/api/week", headers=h, json={}).status_code == 404
        assert c.post("/mcp", json={}).status_code == 403
        assert c.post("/api/coach", headers=ORIGIN, json=CHAT).status_code == 403
        evil = {**h, "origin": "https://other.example"}
        assert c.post("/api/coach", headers=evil, json=CHAT).status_code == 403
        assert c.get("/?other=test").status_code == 400
        c.cookies.clear()
        assert c.post("/mcp", json={}).status_code == 401
        other = visit(c)
        assert other != h
        assert c.post("/api/coach", headers=h, json=CHAT).status_code == 403
        assert sprint.calls == 0
        now = time.time()
        judging.store.clock = lambda: now + 1800
        assert c.post("/api/coach", headers=other, json=CHAT).status_code == 502
        assert c.post("/api/coach", headers=other, json=CHAT).status_code == 200
        judging.store.clock = lambda: now + 8 * 86400
        assert c.get("/api/health").json()["mode"] == "mock"
        assert c.post("/api/coach", headers=other, json=CHAT).status_code == 409
        assert sprint.calls == 2


def test_public_repeat_calls_and_private_socket(judging):
    with TestClient(judging, base_url=ROOT) as c:
        public = visit(c)
        private = review(c)
        for prefix, headers in (("", public), ("", public), ("/review", private)):
            r = c.post(
                prefix + "/api/companion/session",
                headers={**headers, "x-repsense-start": "conversation"},
                json={"mode": "live", "language": "Hindi", "confirmed": True},
            )
            assert r.status_code == 200 and r.json()["seconds"] == 45
            stream = "wss://" + HOST + prefix + "/api/companion/stream"
            name = COOKIE if prefix else VISITOR_COOKIE
            ws_headers = {**ORIGIN, "cookie": name + "=" + c.cookies[name]}
            with c.websocket_connect(stream, headers=ws_headers.copy()) as ws:
                ws.send_text(r.json()["ticket"])
                assert ws.receive_text() == "listening"
                assert ws.receive()["code"] == 1000
            with (
                pytest.raises(WebSocketDisconnect),
                c.websocket_connect(stream, headers=ws_headers),
            ):
                pass


def test_public_limits_and_daily_renewal(judging):
    from app.ledger import Visitor

    store = judging.store
    now = time.time()
    store.clock = lambda: now
    guest = Visitor("visitor:a", "view", store.until)
    try:
        for operation in ("import", "companion/session", "plan/review", "academy/dub"):
            for _ in range(2):
                key = store.reserve(guest, operation)
                with pytest.raises(Denied) as failure:
                    store.reserve(guest, operation)
                assert failure.value.limit == "personal-busy"
                store.finish(key)
        with pytest.raises(Denied) as failure:
            store.reserve(guest, "coach")
        assert failure.value.limit == "personal-minute"
        now += 61
        for _ in range(3):
            store.finish(store.reserve(guest, "import"))
        with pytest.raises(Denied) as failure:
            store.reserve(guest, "import")
        assert failure.value.limit == "feature-day"
        now += 86401
        store.finish(store.reserve(guest, "import"))
        assert judging.api.state.jobs.limits["sheet"].ceiling is None
    finally:
        store.directory.cleanup()


def test_local_rejections_keep_rate_only(judging):
    with TestClient(judging, base_url=ROOT) as c:
        headers = visit(c)
        for path in ("plan/translate", "plan/review"):
            assert c.post("/api/" + path, json={}, headers=headers).status_code == 422
        assert c.post("/api/plan", content=b"x", headers=headers).status_code == 415
        body = dict(mode="live", language="hi", moves=["squat", "roll", "heel", "press"])
        for _ in range(4):
            assert c.post("/api/plan/translate", json=body, headers=headers).status_code == 200
        r = c.post("/api/plan/translate", json=body, headers=headers)
        assert r.status_code == 429 and r.headers["x-repsense-limit"] == "feature-minute"
        r = c.post("/api/coach", json=CHAT, headers=headers)
        assert r.status_code == 429 and r.headers["x-repsense-limit"] == "personal-minute"
        with judging.store.transaction() as db:
            assert db.execute("SELECT count(*),sum(amount),sum(until) FROM usage").fetchone() == (
                8,
                4000,
                0,
            )


def test_dispatched_rejection_is_retained(judging, monkeypatch):
    from fastapi import HTTPException

    from app.planning import SamplePlanner

    async def refused(self, request):
        raise HTTPException(429, "Provider refused")

    monkeypatch.setattr(SamplePlanner, "translate", refused)
    with TestClient(judging, base_url=ROOT) as c:
        h = visit(c)
        body = dict(mode="live", language="hi", moves=["squat", "roll", "heel", "press"])
        r = c.post("/api/plan/translate", json=body, headers=h)
        assert r.status_code == 429 and "x-repsense-limit" not in r.headers
        with judging.store.transaction() as db:
            assert db.execute("SELECT amount,until FROM usage").fetchone() == (1000, 0)


def test_public_demo_twice_and_caps(judging):
    from app.ledger import Visitor

    store = judging.store
    now = time.time()
    store.clock = lambda: now
    store.costs.update(
        {
            "plan/translate": 5000,
            "plan/review": 2000,
            "voice/synthesize": 4000,
            "import": 5000,
            "academy/dub": 8000,
            "companion/session": 5000,
        }
    )
    with TestClient(judging, base_url=ROOT) as c:
        h = visit(c)
        visitor = Visitor(
            "visitor:" + digest(c.cookies[VISITOR_COOKIE]), h["x-repsense-view"], store.until
        )
        moves = ["squat", "roll", "heel", "press"]
        translation = dict(mode="live", language="hi", moves=moves)
        plan = dict(
            mode="live",
            goal="habit",
            equipment="none",
            level="beginner",
            minutes=15,
            days=2,
            sessions=[
                dict(
                    weekday=i * 3,
                    moves=[dict(exercise=m, sets=2, reps=6, rest=45, sheetCue=True) for m in pair],
                )
                for i, pair in enumerate((moves[:2], moves[2:]))
            ],
        )
        # Use the actual hosted planner routes and simulate the other paid reservations.
        for _ in range(2):
            for op in (
                "plan",
                "exercises/search",
                "plan/adapt",
                "voice/transcribe",
                "coach",
                "voice/synthesize",
                "journal/dictate",
                "import",
                "academy/dub",
                "companion/session",
                "plan",
            ):
                store.finish(store.reserve(visitor, op))
                now += 12
            assert c.post("/api/plan/translate", json=translation, headers=h).status_code == 200
            assert c.post("/api/plan/review", json=plan, headers=h).status_code == 200
            assert c.get("/api/cowork/demo").json()["fictional"]
            now += 61
        with store.transaction() as db:
            assert db.execute("SELECT sum(amount) FROM usage").fetchone() == (72000,)
        store.finish(store.reserve(visitor, "academy/dub"))
        r = c.post("/api/plan/review", json=plan, headers=h)
        assert r.status_code == 429 and r.headers["x-repsense-limit"] == "personal-day"
        other = Visitor("visitor:other", "other", store.until)
        for _ in range(4):
            store.finish(store.reserve(other, "plan/translate"))
        assert c.post("/api/coach", json=CHAT, headers=h).headers["x-repsense-limit"] == "day"
        now += 86401
        assert c.post("/api/plan/review", json=plan, headers=h).status_code == 200
        assert store.budget == 700000
        # Simulate older usage reaching the total cap, outside both daily limits.
        with store.transaction() as db:
            db.execute(
                "INSERT INTO usage VALUES('older','prior','coach',?,598000,0)", (int(now) - 90000,)
            )
        assert c.post("/api/coach", json=CHAT, headers=h).headers["x-repsense-limit"] == "budget"
