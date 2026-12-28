import logging
import re
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app import demo
from app.hosted import COOKIE, Hosted, create_service
from app.ledger import OPERATIONS, Denied, Ledger, digest, initialize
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
