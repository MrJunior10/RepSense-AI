import asyncio
import base64
import inspect
import json
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from starlette.websockets import WebSocketDisconnect
from websockets.exceptions import ConnectionClosedError, InvalidStatus
from websockets.frames import Close

import companion_host
import start_companion as launcher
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


@pytest.mark.parametrize(
    "language", ["Assamese", "Konkani", "hi-IN", "or", "english", "Hindi ", "", None]
)
def test_reject_unconfigured_companion_language_before_authorization(language):
    with app(lambda _: pytest.fail("unexpected provider request"), object()) as client:
        assert (
            client.post(AUTH, json=dict(OPTIONS, language=language), headers=HEADERS).status_code
            == 422
        )
        assert client.post(AUTH, json=OPTIONS, headers=HEADERS).status_code == 200


@pytest.mark.parametrize(
    "language",
    [
        "English",
        "Hindi",
        "Bengali",
        "Gujarati",
        "Kannada",
        "Malayalam",
        "Marathi",
        "Odia",
        "Punjabi",
        "Tamil",
        "Telugu",
    ],
)
def test_real_sdk_frames_with_synthetic_transports_and_ticket_replay(language):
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
        r = client.post(AUTH, json=dict(OPTIONS, language=language), headers=HEADERS)
        assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
        assert r.json()["seconds"] == 45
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
        assert remote.events[0]["initial_language_name"] == language
        if language == "English":
            compare_sdk_send(remote.events)
        assert ticket not in json.dumps(remote.events)
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(STREAM, headers=HEADERS):
                pass
        assert client.post(AUTH, json=OPTIONS, headers=HEADERS).status_code == 429


def compare_sdk_send(events):
    import sarvam_conv_ai_sdk as sdk
    from sarvam_conv_ai_sdk.messages.types import UserIdentifierType
    from websockets.protocol import State

    agent = sdk.AsyncSamvaadAgent(
        api_key=FAKE,
        config=sdk.InteractionConfig(
            org_id="org",
            workspace_id="workspace",
            app_id="app",
            version=3,
            user_identifier="anon",
            user_identifier_type=UserIdentifierType.CUSTOM,
            interaction_type=sdk.InteractionType.CALL,
            sample_rate=16000,
            initial_language_name=sdk.SarvamToolLanguageName("English"),
        ),
    )
    remote = Remote()
    agent._ws = SimpleNamespace(state=State.OPEN, send=remote.send)
    asyncio.run(agent._send_interaction_start())
    asyncio.run(agent.send_audio(bytes(1280)))
    remote.events.append(agent._websocket_send_queue.get_nowait().model_dump(mode="json"))
    assert len(events) == len(remote.events) == 2
    for actual, expected in zip(events, remote.events, strict=True):
        assert dict(actual, timestamp=0) == dict(expected, timestamp=0)


@pytest.mark.parametrize(
    "url",
    [
        "ws://runtime.sarvam.ai/x?a=b",
        "wss://runtime.sarvam.ai.attacker.example/x?a=b",
        "wss://runtime.sarvam.ai@localhost/x?a=b",
        "wss://runtime.sarvam.ai/x",
        "wss://runtime.sarvam.ai/x?sig=a&sig=b",
        "wss://runtime.sarvam.ai/x?sig=",
        "wss://runtime.sarvam.ai/x?sig=a#fragment",
        "wss://runtime.sarvam.ai:8443/x?a=b",
    ],
)
def test_signed_destination(url):
    provider = Samvaad(
        SETTINGS,
        FAKE,
        httpx.MockTransport(
            lambda r: httpx.Response(200, json={"url": url, "reference_id": "test"})
        ),
    )
    with pytest.raises(ValueError):
        asyncio.run(provider.signed("anon"))
    err = ValueError()
    assert DirectSocket.process_redirect(None, err) is err


@pytest.mark.parametrize(
    ("target", "failure"),
    [
        ("wss://Runtime.sarvam.ai:443?sig=private&sample_rate=", None),
        ("wss://runtime.sarvam.ai/x?sig=", "empty_query_value"),
        ("wss://runtime.sarvam.ai/x?sig=a&sig=b", "duplicate_query_name"),
        ("wss://runtime.sarvam.ai/x?sample_rate=16000", "missing_signing_parameters"),
        ("wss://nested.runtime.sarvam.ai/x?sig=private", "hostname_not_single_label"),
        ("wss://runtime.sarvam.ai/x?sig=private&bad", "malformed_query"),
    ],
)
def test_signing_diagnostic(target, failure):
    def handler(request):
        assert request.method == "GET" and request.url.host == "apps.sarvam.ai"
        return httpx.Response(
            200, json={"url": target, "reference_id": "private", "private": "private"}
        )

    transport = httpx.MockTransport(handler)
    result = asyncio.run(companion_host.lookup("org", "ws", "app", FAKE, transport=transport))
    assert result["http_status"] == 200 and result["failure"] == failure
    assert result["fields"] == ["reference_id", "url", "[redacted]"]
    assert "private" not in json.dumps(result)
    assert FAKE.get_secret_value() not in json.dumps(result)
    provider = Samvaad(SETTINGS, FAKE, transport)
    if failure:
        with pytest.raises(ValueError, match=failure):
            asyncio.run(provider.signed("anon"))
    else:
        parsed = urlsplit(asyncio.run(provider.signed("anon")))
        assert parsed.netloc == result["hostname"] == SETTINGS.host
        assert "sample_rate=16000" in parsed.query and "sig=private" in parsed.query


def test_queryless_signing_matches_installed_sdk(monkeypatch):
    import sarvam_conv_ai_sdk as sdk
    from sarvam_conv_ai_sdk import conversation
    from sarvam_conv_ai_sdk.messages.types import UserIdentifierType

    settings = Settings("org", "workspace", "app", 1, "apps.sarvam.ai")
    payload = {
        "url": "wss://apps.sarvam.ai/synthetic/opaque.test-value_42",
        "reference_id": "synthetic-reference",
        "expires_at": "2030-01-01T00:00:00Z",
    }

    def handler(request):
        assert request.method == "GET" and request.url.scheme == "https"
        assert request.url.host == settings.host
        assert request.url.path == "/api/app-runtime/orgs/org/workspaces/workspace/apps/app/url"
        assert request.headers["X-API-Key"] == FAKE.get_secret_value()
        return httpx.Response(200, json=payload)

    transport = httpx.MockTransport(handler)
    report = asyncio.run(
        companion_host.lookup("org", "workspace", "app", FAKE, transport=transport)
    )
    assert report == {
        "http_status": 200,
        "fields": ["expires_at", "reference_id", "url"],
        "hostname": settings.host,
        "failure": None,
    }
    monkeypatch.setattr(
        conversation,
        "httpx",
        SimpleNamespace(AsyncClient=lambda: httpx.AsyncClient(transport=transport)),
    )
    agent = sdk.AsyncSamvaadAgent(
        api_key=FAKE,
        config=sdk.InteractionConfig(
            org_id=settings.org,
            workspace_id=settings.workspace,
            app_id=settings.app,
            version=1,
            user_identifier="anon",
            user_identifier_type=UserIdentifierType.CUSTOM,
            interaction_type=sdk.InteractionType.CALL,
            sample_rate=16000,
        ),
    )
    signed, _ = asyncio.run(agent._get_signed_url())
    target = asyncio.run(Samvaad(settings, FAKE, transport).signed("anon"))
    assert target == agent._augment_ws_url_with_params(signed)
    assert target.startswith(payload["url"] + "?") and FAKE.get_secret_value() not in target
    with pytest.raises(ValueError, match="hostname_pin_mismatch"):
        asyncio.run(Samvaad(SETTINGS, FAKE, transport).signed("anon"))


@pytest.mark.parametrize(
    ("failure", "stage", "status", "category"),
    [
        ("handshake", "provider_handshake", 403, "InvalidStatus"),
        ("early_close", "await_interaction", 101, "ConnectionClosedError"),
        ("bad_audio", "audio_schema", 101, "ValidationError"),
        ("7999", "audio_sample_rate", 101, "ValueError"),
        ("96001", "audio_sample_rate", 101, "ValueError"),
        ("timeout", "await_interaction", 101, "TimeoutError"),
    ],
)
def test_voice_bridge_private_failure(caplog, failure, stage, status, category):
    class Reject(Remote):
        async def __aenter__(self):
            if failure == "handshake":
                raise InvalidStatus(SimpleNamespace(status_code=403, body=b"private-example"))
            return self

        async def recv(self):
            if failure == "early_close":
                raise ConnectionClosedError(Close(4001, "private-example"), None)
            if failure == "timeout":
                raise TimeoutError("private-example")
            if failure.isdigit():
                return json.dumps(
                    dict(
                        type="server.media.audio_chunk",
                        timestamp=1.0,
                        format="audio/wav",
                        audio_base64="AQA=",
                        sample_rate=int(failure),
                        status="pending",
                    )
                )
            return json.dumps(
                {"type": "server.media.audio_chunk", "audio_base64": "private-example"}
            )

    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(
            200,
            json={
                "url": "wss://runtime.sarvam.ai/stream?sig=private-example",
                "reference_id": "private-example",
            },
        )

    provider = Samvaad(SETTINGS, FAKE, httpx.MockTransport(handler), Reject())
    with app(handler, provider) as client:
        ticket = client.post(AUTH, json=OPTIONS, headers=HEADERS).json()["ticket"]
        with client.websocket_connect(STREAM, headers=HEADERS) as socket:
            socket.send_text(ticket)
            if failure != "handshake":
                assert socket.receive_text() == "listening"
            close = socket.receive()
            assert close["code"] == 1011 and not close.get("reason")
        assert client.post(AUTH, json=OPTIONS, headers=HEADERS).status_code == 429
    assert len(calls) == 1
    messages = [r.getMessage() for r in caplog.records if r.name == "repsense.companion"]
    assert len(messages) == 1
    report = json.loads(messages[0].removeprefix("Voice Companion "))
    assert report["stage"] == stage and report["category"] == category
    assert report["handshake_http"] == status and report["signing_http"] == 200
    assert report["provider_close"] == (4001 if failure == "early_close" else None)
    assert report["browser_close"] == 1011
    for forbidden in (ticket, "private-example", FAKE.get_secret_value(), "wss://"):
        assert forbidden not in caplog.text


def test_pre_ack_mic_and_interruption_boundaries(caplog):
    def pcm(data, status="pending"):
        return dict(
            type="server.media.audio_chunk",
            timestamp=1,
            format="audio/wav",
            status=status,
            sample_rate=24000,
            audio_base64=base64.b64encode(data).decode(),
        )

    packets = iter(
        [
            pcm(b"hi"),
            {"type": "server.event.user_speech_start"},
            pcm(b"tail"),
            {"type": "server.event.user_interrupt"},
            pcm(b"tail", "completed"),
            pcm(b"tail"),
            {"type": "server.event.user_speech_end"},
            pcm(b"ok"),
            {"type": "server.event.user_interrupt"},
            pcm(b"tail"),
            pcm(b"", "completed"),
            pcm(b"go"),
            {"type": "server.action.interaction_end"},
        ]
    )

    class WaitForInput(Remote):
        async def recv(self):
            await asyncio.wait_for(self.received.wait(), 1)
            return json.dumps(next(packets))

    def handler(_):
        return httpx.Response(
            200, json={"url": "wss://runtime.sarvam.ai/socket?sig=test", "reference_id": "ref"}
        )

    remote = WaitForInput()
    provider = Samvaad(SETTINGS, FAKE, httpx.MockTransport(handler), remote)
    with app(handler, provider) as client:
        ticket = client.post(AUTH, json=OPTIONS, headers=HEADERS).json()["ticket"]
        with client.websocket_connect(STREAM, headers=HEADERS) as socket:
            socket.send_text(ticket)
            assert socket.receive_text() == "listening"
            socket.send_bytes(bytes(1280))
            assert socket.receive_text() == "pcm:24000"
            assert socket.receive_bytes() == b"hi"
            assert socket.receive_text() == "interrupt"
            assert socket.receive_text() == "interrupt"
            assert socket.receive_bytes() == b"ok"
            assert socket.receive_text() == "interrupt"
            assert socket.receive_bytes() == b"go"
            assert socket.receive_text() == "ended"
            assert socket.receive()["code"] == 1000
    reports = [r.getMessage() for r in caplog.records if r.name == "repsense.companion"]
    assert len(reports) == 1
    report = json.loads(reports[0].removeprefix("Voice Companion "))
    assert report["discarded_chunks"] == 4
    timing = report["timing_ms"]
    order = [
        "authorized",
        "signing_start",
        "signed",
        "ws_open",
        "start_sent",
        "first_mic_sent",
        "first_event",
        "first_provider_audio",
        "first_forwarded",
        "speech_start",
        "interrupt",
        "speech_end",
        "end",
    ]
    assert [timing[k] for k in order] == sorted(timing.values())
    assert ticket not in reports[0] and "tail" not in reports[0]


def test_sdk_greeting_before_ack_and_variable_playback_rate():
    from sarvam_conv_ai_sdk.messages import parse_client_message, parse_server_message

    def greeting(rate):
        return dict(
            type="server.media.audio_chunk",
            timestamp=1.0,
            format="audio/wav",
            audio_base64="AQA=",
            sample_rate=rate,
            status="pending",
        )

    packets = iter(
        [
            dict(type="server.system.ping", timestamp=1.0, event_id=7),
            dict(greeting(0), audio_base64="", status="completed"),
            greeting(24000),
            dict(
                type="server.action.interaction_connected",
                reference_id="ref",
                interaction_id="id",
                timestamp=1.0,
            ),
            greeting(8000),
            greeting(22050),
            greeting(44100),
            greeting(48000),
            greeting(96000),
            greeting(None),
            dict(type="server.action.interaction_end", timestamp=1.0),
        ]
    )

    class Greeting(Remote):
        async def recv(self):
            return parse_server_message(next(packets)).model_dump_json()

    def handler(request):
        return httpx.Response(
            200, json={"url": "wss://runtime.sarvam.ai/socket?sig=test", "reference_id": "ref"}
        )

    remote = Greeting()
    provider = Samvaad(SETTINGS, FAKE, httpx.MockTransport(handler), remote)
    with app(handler, provider) as client:
        ticket = client.post(AUTH, json=dict(OPTIONS, language="English"), headers=HEADERS).json()[
            "ticket"
        ]
        with client.websocket_connect(STREAM, headers=HEADERS) as socket:
            socket.send_text(ticket)
            assert socket.receive_text() == "listening"
            for rate in (24000, 8000, 22050, 44100, 48000, 96000, 16000):
                assert socket.receive_text() == f"pcm:{rate}"
                assert socket.receive_bytes() == b"\x01\x00"
            assert socket.receive_text() == "ended"
    start, pong = map(parse_client_message, remote.events)
    assert start.initial_language_name == "English" and pong.event_id == 7


@pytest.mark.parametrize(
    "path",
    [
        "",
        "/",
        "//other",
        "/./abc",
        "/%2e%2e/abc",
        "/a%2Fb",
        "/a%5Cb",
        "/a%0ab",
        "/%252e%252e/abc",
        "/%74est-key-synthetic",
        "/private#fragment",
    ],
)
def test_queryless_unsafe_endpoint(path):
    payload = {"url": "wss://apps.sarvam.ai" + path, "reference_id": "synthetic"}
    transport = httpx.MockTransport(lambda r: httpx.Response(200, json=payload))
    result = asyncio.run(companion_host.lookup("org", "ws", "app", FAKE, transport=transport))
    assert result["failure"] and "synthetic" not in json.dumps(result)
    settings = Settings("org", "ws", "app", 1, "apps.sarvam.ai")
    with pytest.raises(ValueError, match=result["failure"]):
        asyncio.run(Samvaad(settings, FAKE, transport).signed("anon"))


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


@pytest.mark.parametrize("policy", ["fitness-v1:2", "fitness-v1:3"])
def test_companion_launcher_offline(monkeypatch, capsys, policy):
    tty = SimpleNamespace(isatty=lambda: True)
    monkeypatch.setattr(
        launcher,
        "sys",
        SimpleNamespace(argv=["start_companion.py"], stdin=tty, stdout=tty, stderr=tty),
    )
    monkeypatch.setattr(launcher.os, "environ", {})
    answers = iter(["org", "workspace", "app", "3", SETTINGS.host, "synthetic-owner-key"])
    monkeypatch.setattr(launcher.getpass, "getpass", lambda prompt: next(answers))
    monkeypatch.setattr("builtins.input", lambda prompt: policy)
    started = []
    signature = inspect.signature(launcher.uvicorn.run)

    def local(api, **kwargs):
        signature.bind(api, **kwargs)
        assert kwargs["host"] == "127.0.0.1" and kwargs["port"] == 8000
        assert not kwargs["proxy_headers"] and not kwargs["access_log"]
        with TestClient(api, base_url="http://localhost") as c:
            health = c.get("/api/health")
            assert health.headers["x-repsense-companion"] == "on"
            assert health.headers["x-repsense-dubbing"] == "off"
        started.append(True)

    monkeypatch.setattr(launcher.uvicorn, "run", local)
    if policy == "fitness-v1:3":
        assert launcher.main() == 0 and started == [True]
    else:
        assert launcher.main() == 2 and not started
        assert next(answers) == "synthetic-owner-key"
    assert "synthetic-owner-key" not in capsys.readouterr().out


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
        return httpx.Response(
            200,
            json={"url": "wss://runtime.sarvam.ai/socket?sig=synthetic", "reference_id": "test"},
        )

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
