import asyncio
import base64
import json
from pathlib import Path
from urllib.parse import urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from starlette.websockets import WebSocketDisconnect

from app.companion import DirectSocket, Samvaad, Settings
from app.main import create_app
from app.mock import MockCoach
from app.review import Gemma
from app.sarvam import SarvamCoach
from app.weekly_tool import Weekly, WeeklyGrant

FAKE = SecretStr("test-key-synthetic")
REVIEW = "/api/plan/review"
AUTH = "/api/companion/session"
STREAM = "ws://localhost/api/companion/stream"
OPTIONS = {"mode": "live", "language": "Hindi", "confirmed": True}
HEADERS = {"origin": "http://127.0.0.1:5173", "x-repsense-start": "conversation"}
SETTINGS = Settings("org", "workspace", "app", 3, "runtime.sarvam.ai")


def template():
    sessions = [
        {
            "weekday": i,
            "moves": [dict(exercise=m, sets=2, reps=6, rest=45, sheetCue=True) for m in pair],
        }
        for i, pair in [(0, ["squat", "roll"]), (3, ["heel", "press"])]
    ]
    return dict(
        mode="live",
        goal="habit",
        equipment="none",
        level="beginner",
        minutes=15,
        days=2,
        sessions=sessions,
    )


def app(handler, companion=None):
    transport = httpx.MockTransport(handler)
    return TestClient(
        create_app(
            SarvamCoach(FAKE, transport=transport),
            gemma=Gemma(FAKE, transport),
            companion=companion,
        ),
        base_url="http://localhost",
    )


def reply(content, reason="stop"):
    return httpx.Response(
        200,
        json={
            "model": "gemma4",
            "choices": [
                {
                    "finish_reason": reason,
                    "message": {"role": "assistant", "content": json.dumps(content)},
                }
            ],
        },
    )


def test_review_contract_and_quota():
    seen = []

    def handle(req):
        seen.append(req)
        return reply(dict(strength="spacing", concerns=["time"], priority="pace"))

    with app(handle) as client:
        assert client.get("/api/health").headers["x-repsense-review"] == "on"
        body = template()
        assert client.post(REVIEW, json=dict(body, mode="mock")).status_code == 409
        assert client.post(REVIEW, json=dict(body, journal="private")).status_code == 422
        assert not seen
        r = client.post(REVIEW, json=body)
        assert r.status_code == 200 and "time budget" in r.json()["issues"][0]
        assert client.post(REVIEW, json=body).status_code == 429
        assert len(seen) == 1
        req = seen[0]
        assert req.method == "POST" and str(req.url) == "https://api.sarvam.ai/v2/chat/completions"
        assert req.headers["api-subscription-key"] == FAKE.get_secret_value()
        payload = json.loads(req.content)
        assert payload["model"] == "gemma4" and payload["max_tokens"] == 384
        assert "reasoning_effort" not in payload and not payload["stream"]
        assert payload["response_format"]["json_schema"]["strict"] is True
        assert "private" not in req.content.decode()
        assert len(payload["messages"]) == 2


def test_all_seven_checks_mock():
    with TestClient(create_app(MockCoach()), base_url="http://localhost") as client:
        body = template()
        body["mode"] = "mock"
        body["sessions"][1]["weekday"] = 6
        for s in body["sessions"]:
            for m in s["moves"]:
                m.update(sets=3, reps=12, rest=180, sheetCue=False)
            s["moves"][1]["exercise"] = "hammer"
        r = client.post(REVIEW, json=body)
        assert r.status_code == 200 and len(r.json()["issues"]) == 7
        assert "Hammer curl" in str(r.json()["issues"])
        for bad in [dict(reps=True), dict(exercise="typo"), dict(note="personal"), dict(rest=400)]:
            b = template()
            b["sessions"][0]["moves"][0].update(bad)
            assert client.post(REVIEW, json=b).status_code == 422
        assert client.post(AUTH, json=OPTIONS, headers=HEADERS).status_code == 503


@pytest.mark.parametrize(
    "case", ["length", "private", "invalid", "wrong", "oversize", "timeout", "redirect"]
)
def test_review_rejects_and_never_retries(case):
    calls = []

    def handle(req):
        calls.append(req)
        data = dict(strength="variety", concerns=[], priority="goal")
        if case == "timeout":
            raise httpx.ReadTimeout("private")
        if case == "oversize":
            return httpx.Response(200, content=b" " * 40000)
        if case == "redirect":
            return httpx.Response(307, headers={"location": "https://example.org"})
        if case == "private":
            data["note"] = "private"
        if case == "invalid":
            data["priority"] = "<b>unsafe</b>"
        if case == "wrong":
            data["concerns"] = ["recovery"]
        return reply(data, "length" if case == "length" else "stop")

    with app(handle) as client:
        r = client.post(REVIEW, json=template())
        assert r.status_code == (504 if case == "timeout" else 502)
        assert len(calls) == 1 and "private" not in r.text and "unsafe" not in r.text


def test_live_defaults_disabled_and_no_upstream():
    def forbidden(request):
        raise AssertionError("Unexpected request")

    with TestClient(
        create_app(SarvamCoach(FAKE, transport=httpx.MockTransport(forbidden))),
        base_url="http://localhost",
    ) as client:
        headers = client.get("/api/health").headers
        assert headers["x-repsense-review"] == headers["x-repsense-companion"] == "off"
        assert client.post(REVIEW, json=template()).status_code == 503
        assert client.post(AUTH, json=OPTIONS, headers=HEADERS).status_code == 503


class Remote:
    def __init__(self):
        self.events = []
        self.closed = False
        self.received = asyncio.Event()

    def __call__(self, url, **kwargs):
        assert urlsplit(url).netloc == SETTINGS.host and FAKE.get_secret_value() not in url
        assert kwargs["proxy"] is None and "additional_headers" not in kwargs
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        self.closed = True

    async def send(self, data):
        packet = json.loads(data)
        self.events.append(packet)
        if packet["type"] == "client.media.audio_chunk":
            self.received.set()

    async def recv(self):
        if not hasattr(self, "ready"):
            self.ready = True
            return json.dumps(dict(type="server.action.interaction_connected"))
        if not hasattr(self, "sent"):
            self.sent = True
            await self.received.wait()
            return json.dumps(
                dict(
                    type="server.media.audio_chunk",
                    timestamp=1.0,
                    format="audio/wav",
                    sample_rate=16000,
                    status="pending",
                    audio_base64=base64.b64encode(b"\x01\x00" * 640).decode(),
                )
            )
        return json.dumps(dict(type="server.action.interaction_end"))


def test_real_sdk_frames_with_synthetic_transports_and_ticket_replay():
    remote = Remote()
    calls = []

    def handler(r):
        calls.append(r)
        return httpx.Response(
            200,
            json={"url": "wss://runtime.sarvam.ai/socket?sig=synthetic", "reference_id": "test"},
        )

    provider = Samvaad(SETTINGS, FAKE, httpx.MockTransport(handler), remote)
    with app(handler, provider) as client:
        assert client.post(AUTH, json=OPTIONS).status_code == 403
        assert (
            client.post(AUTH, json=dict(OPTIONS, confirmed=False), headers=HEADERS).status_code
            == 403
        )
        r = client.post(AUTH, json=OPTIONS, headers=HEADERS)
        assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
        ticket = r.json()["ticket"]
        assert client.post(AUTH, json=OPTIONS, headers=HEADERS).status_code == 429
        with client.websocket_connect(STREAM, headers=HEADERS) as socket:
            socket.send_text("wrong")
            assert socket.receive()["code"] == 1008
        assert not calls
        with client.websocket_connect(STREAM, headers=HEADERS) as socket:
            socket.send_text(ticket)
            assert socket.receive_text() == "listening"
            socket.send_bytes(b"\x00" * 1280)
            assert socket.receive_bytes() == b"\x01\x00" * 640
            assert socket.receive_text() == "ended"
            assert socket.receive()["code"] == 1000
        assert remote.closed and len(calls) == 1
        assert calls[0].headers["X-API-Key"] == FAKE.get_secret_value()
        assert calls[0].url.path == "/api/app-runtime/orgs/org/workspaces/workspace/apps/app/url"
        assert calls[0].url.params["version"] == "3"
        assert remote.events[0]["type"] == "client.action.interaction_start"
        assert "Hindi" in json.dumps(remote.events[0]) and ticket not in json.dumps(remote.events)
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(STREAM, headers=HEADERS):
                pass
        assert client.post(AUTH, json=OPTIONS, headers=HEADERS).status_code == 429


@pytest.mark.parametrize(
    "url",
    [
        "ws://runtime.sarvam.ai/x?a=b",
        "wss://runtime.sarvam.ai.attacker.example/x?a=b",
        "wss://runtime.sarvam.ai@localhost/x?a=b",
        "wss://runtime.sarvam.ai/x",
        "wss://runtime.sarvam.ai:8443/x?a=b",
    ],
)
def test_signed_destination(url):
    provider = Samvaad(
        SETTINGS, FAKE, httpx.MockTransport(lambda r: httpx.Response(200, json={"url": url}))
    )
    with pytest.raises(ValueError):
        asyncio.run(provider.signed("anon"))
    err = ValueError()
    assert DirectSocket.process_redirect(None, err) is err


def test_unregistered_tool_bound_to_subject_and_explicit_snapshot():
    sample = Path(__file__).parents[2] / "frontend/src/planner/cowork/fictional.json"
    snapshot = Weekly.model_validate_json(sample.read_bytes())
    with pytest.raises(ValidationError):
        Weekly.model_validate(dict(snapshot.model_dump(by_alias=True), loggedMinutes=999))

    async def run():
        with pytest.raises(PermissionError):
            WeeklyGrant(b"test", snapshot, confirmed=False)
        grant = WeeklyGrant(b"test", snapshot, confirmed=True)
        with pytest.raises(PermissionError):
            grant.call(b"other", "reviewed_week", {})
        with pytest.raises(PermissionError):
            grant.call(b"test", "reviewed_week", {"filter": "all"})
        assert grant.call(b"test", "reviewed_week", {})["structuredContent"]["loggedMinutes"] == 27
        with pytest.raises(PermissionError):
            grant.call(b"test", "reviewed_week", {})

    asyncio.run(run())


def test_intentional_third_pair_does_not_trigger_duplication():
    from app.review import ReviewRequest, checks

    p = template()
    p["days"] = 3
    a, b = p["sessions"]
    p["sessions"].append({"weekday": 5, "moves": [b["moves"][0], a["moves"][1]]})
    good, issues = checks(ReviewRequest.model_validate(p))
    assert "duplication" not in issues
    assert "variety" not in good


def test_managed_agent_policy_tracks_exact_version(monkeypatch):
    for k, v in dict(
        ORG="org", WORKSPACE="workspace", APP="app", VERSION="3", WS_HOST="runtime.sarvam.ai"
    ).items():
        monkeypatch.setenv("REPSENSE_AGENT_" + k, v)
    monkeypatch.delenv("REPSENSE_AGENT_POLICY", raising=False)
    assert Settings.configured() is None
    monkeypatch.setenv("REPSENSE_AGENT_POLICY", "fitness-v1:2")
    assert Settings.configured() is None
    monkeypatch.setenv("REPSENSE_AGENT_POLICY", "fitness-v1:3")
    assert Settings.configured() == SETTINGS


@pytest.mark.parametrize("role", ["bot", "user"])
def test_managed_transcript_interrupts_blocked_topic(role):
    class OffTopic(Remote):
        async def recv(self):
            if not hasattr(self, "ready"):
                return await super().recv()
            return json.dumps(
                dict(
                    type="server.event.transcription",
                    timestamp=1.0,
                    role=role,
                    content="Write Python code",
                )
            )

    def handler(_):
        return httpx.Response(200, json={"url": "wss://runtime.sarvam.ai/socket?sig=synthetic"})

    remote = OffTopic()
    provider = Samvaad(SETTINGS, FAKE, httpx.MockTransport(handler), remote)
    with app(handler, provider) as client:
        ticket = client.post(AUTH, json=OPTIONS, headers=HEADERS).json()["ticket"]
        with client.websocket_connect(STREAM, headers=HEADERS) as socket:
            socket.send_text(ticket)
            assert socket.receive_text() == "listening"
            assert socket.receive_text() == "interrupt"
            assert socket.receive()["code"] == 1011
    assert remote.closed
