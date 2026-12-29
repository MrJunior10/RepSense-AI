import json
from email import policy
from email.parser import BytesParser
from unittest.mock import Mock

import httpx
import pytest
from pydantic import SecretStr

from app.adaptation import CRITERIA
from app.feature_client import FeatureClient
from app.main import create_app
from app.mock import MockCoach
from app.planning import LIBRARY
from app.sarvam import SarvamCoach
from app.voice import SarvamVoice, VoiceSettings, wav

pytestmark = pytest.mark.anyio
FAKE = "unit-test-only"
SEARCH = "/api/exercises/search"
ADAPT = "/api/plan/adapt"
DICTATE = "/api/journal/dictate"
USAGE = "/api/features/usage"
Q = {
    "mode": "live",
    "query": "a short home session",
    "equipment": "none",
    "level": "beginner",
    "moves": ["squat", "press", "heel", "roll"],
}
HEADERS = {"content-type": "audio/wav", "X-RepSense-Mode": "live", "X-RepSense-Language": "or"}
PCM = wav(bytes(16000))


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    monkeypatch.setenv("REPSENSE_MODE", "mock")
    monkeypatch.setenv("REPSENSE_VOICE", "on")
    monkeypatch.setattr(
        httpx.AsyncHTTPTransport,
        "handle_async_request",
        Mock(side_effect=AssertionError("network blocked")),
    )


def client(handler=None, voice=True):
    if handler is None:
        app = create_app(MockCoach())
    else:
        transport = httpx.MockTransport(handler)
        key = SecretStr(FAKE)
        app = create_app(
            SarvamCoach(key, transport=transport),
            features=FeatureClient(key, transport),
            voice=SarvamVoice(key, VoiceSettings(), transport=transport) if voice else None,
        )
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://localhost")


def batch(n, top="reach"):
    rows = []
    for i in range(n):
        vector = [0.0] * 768
        vector[list(LIBRARY).index(top) if i == n - 1 else i] = 1
        rows.append({"object": "embedding", "index": i, "embedding": vector})
    return {
        "object": "list",
        "model": "embeddinggemma-2",
        "data": rows[::-1],
        "usage": {"prompt_tokens": 20},
    }


async def test_embeddings_index_alignment_static_cache_and_eligibility():
    calls = []

    def handle(req):
        body = json.loads(req.content)
        calls.append((req.url, body, req.headers.get("api-subscription-key") == FAKE))
        return httpx.Response(
            200, json=batch(len(body["input"]), "reach" if len(calls) == 1 else "squeeze")
        )

    async with client(handle) as c:
        for top in ["reach", "squeeze"]:
            r = await c.post(SEARCH, json={**Q, "replace": "press"})
            assert r.status_code == 200 and r.json()["results"][0] == top
            assert set(r.json()["results"]) == {"reach", "squeeze"}
        stats = (await c.get(USAGE)).json()
        assert stats["catalog_cached"] and stats["reported_tokens"]["embeddings"] == 40
        assert stats["features"]["search"]["attempts"] == 2
        assert Q["query"] not in str(stats)
    assert len(calls) == 2
    for url, p, authenticated in calls:
        assert str(url) == "https://api.sarvam.ai/v2/embeddings" and authenticated
        assert p["model"] == "embeddinggemma-2" and p["encoding_format"] == "float"
        assert p["input"][-1] == "task: search result | query: " + Q["query"]
    assert len(calls[0][1]["input"]) == len(LIBRARY) + 1 and len(calls[1][1]["input"]) == 1
    assert all(x.startswith("title: none | text: ") for x in calls[0][1]["input"][:-1])


@pytest.mark.parametrize("error", ["index", "norm", "size", "model", "type"])
async def test_unsafe_vectors_never_cached(error):
    data = batch(len(LIBRARY) + 1)
    row = data["data"][0]
    if error == "index":
        row["index"] = 0
    if error == "norm":
        row["embedding"] = [0] * 768
    if error == "size":
        row["embedding"].pop()
    if error == "model":
        data["model"] = "other"
    if error == "type":
        row["embedding"][0] = "0"
    async with client(lambda _: httpx.Response(200, json=data)) as c:
        assert (await c.post(SEARCH, json=Q)).status_code == 502
        assert not (await c.get(USAGE)).json()["catalog_cached"]


async def test_mock_constraints_and_missing_gear():
    async with client() as c:
        q = {**Q, "mode": "mock", "query": "upper body with dumbbells"}
        assert (await c.post(SEARCH, json=q)).json()["results"] == []
        assert (await c.post(SEARCH, json={**q, "equipment": "dumbbells"})).json()["results"] == [
            "curl"
        ]
        assert (await c.post(SEARCH, json={**q, "replace": "not-an-id"})).status_code == 422
        assert (await c.post(SEARCH, json={**q, "query": "x" * 201})).status_code == 422
        assert (await c.post(SEARCH, json={**q, "query": "alternatives to push-ups"})).json()[
            "results"
        ][0] == "press"


def decision(prob=0.88):
    ps = {k: (prob if k == "time" else (1 - prob) / (len(CRITERIA) - 1)) for k in CRITERIA}
    return {
        "model": "sarvam-prism",
        "answers": {
            "change": {"type": "choice", "choice": "time", "probabilities": ps, "confidence": 0.65}
        },
        "usage": {"input_tokens": 51, "output_tokens": 0},
    }


@pytest.mark.parametrize("prob,status", [(0.88, "review"), (0.5, "uncertain")])
async def test_decision_probability_not_rescaled_confidence(prob, status):
    calls = []

    def handle(r):
        calls.append((str(r.url), json.loads(r.content)))
        return httpx.Response(200, json=decision(prob))

    async with client(handle) as c:
        q = "I only have 15 minutes today"
        r = await c.post(ADAPT, json={"mode": "live", "query": q})
        assert r.json() == dict(
            mode="live",
            status=status,
            minutes=15 if status == "review" else None,
            intent="time",
            probability=prob,
        )
        for symptom in ["dizziness", "pain", "injury", "my knees hurt", "चोट"]:
            r = await c.post(ADAPT, json={"mode": "live", "query": symptom})
            assert r.json()["status"] == "safety"
    assert len(calls) == 1
    url, body = calls[0]
    assert (
        url == "https://api.sarvam.ai/v2/systemone"
        and body["state"] == q
        and body["model"] == "sarvam-prism"
    )
    assert (
        body["questions"]["change"]["type"] == "choice"
        and body["questions"]["change"]["criteria"] == CRITERIA
    )


@pytest.mark.parametrize("invalid", ["unknown", "distribution", "choice", "extra"])
async def test_reject_untrusted_decision(invalid):
    d = decision()
    a = d["answers"]["change"]
    if invalid == "unknown":
        a["choice"] = "execute"
    if invalid == "distribution":
        a["probabilities"]["other"] = 0.8
    if invalid == "choice":
        a["choice"] = "upper"
    if invalid == "extra":
        a["action"] = "apply"
    async with client(lambda _: httpx.Response(200, json=d)) as c:
        r = await c.post(ADAPT, json={"mode": "live", "query": "private request"})
        assert r.status_code == 502 and "private" not in r.text


@pytest.mark.parametrize(
    "text,intent",
    [
        ("Take a recovery day", "rest"),
        ("no dumbbells", "equipment"),
        ("Make it easier", "easier"),
        ("Simplify the instructions", "simplify"),
        ("more upper body", "upper"),
        ("replace this", "replace"),
        ("tell me a joke", "other"),
        ("rest and replace", "other"),
    ],
)
async def test_mock_intents(text, intent):
    async with client() as c:
        r = await c.post(ADAPT, json={"mode": "mock", "query": text})
        assert r.json()["intent"] == intent and r.json()["probability"] is None


def dictated():
    return dict(
        request_id="mock",
        model="dictate-v1-2026-11-04",
        language_code="or-IN",
        transcript="raw words",
        text="Edited reflection",
        corrections=[],
        degraded=None,
        usage={"audio_duration_s": 0.5},
    )


async def test_multipart_dictation_is_separate_and_gated():
    calls = []

    def handle(req):
        calls.append(req)
        return httpx.Response(200, json=dictated())

    async with client(handle) as c:
        for clip in [b"bad", wav(bytes(500)), PCM + b"padding"]:
            assert (await c.post(DICTATE, headers=HEADERS, content=clip)).status_code == 422
        assert (await c.post(DICTATE, headers=HEADERS, content=bytes(192045))).status_code == 413
        assert (
            await c.post(DICTATE, headers={**HEADERS, "X-RepSense-Mode": "mock"}, content=PCM)
        ).status_code == 409
        r = await c.post(DICTATE, headers=HEADERS, content=PCM)
        assert r.json() == dict(mode="live", language="or", text="Edited reflection")
        assert r.headers["cache-control"] == "no-store"
        assert (await c.get(USAGE)).json()["reported_audio_ms"] == 500
    assert len(calls) == 1
    req = calls[0]
    assert str(req.url) == "https://api.sarvam.ai/v2/dictate"
    msg = BytesParser(policy=policy.default).parsebytes(
        b"Content-Type: " + req.headers["content-type"].encode() + b"\r\n\r\n" + req.content
    )
    parts = {
        part.get_param("name", header="content-disposition"): part.get_payload(decode=True)
        for part in msg.iter_parts()
    }
    assert (
        parts["file"] == PCM
        and parts["language_code"] == b"or-IN"
        and parts["model"] == b"dictate-v1"
    )
    assert json.loads(parts["context"])["text"] and json.loads(parts["style"]) == {
        "preset": "clean"
    }
    assert {"word": "squats"} in json.loads(parts["vocabulary"])


@pytest.mark.parametrize(
    "changes", [{"degraded": "llm_timeout"}, {"text": FAKE}, {"text": ""}, {"text": "x" * 1201}]
)
async def test_never_expose_degraded_or_invalid_draft(changes):
    async with client(lambda _: httpx.Response(200, json={**dictated(), **changes})) as c:
        r = await c.post(DICTATE, headers=HEADERS, content=PCM)
        assert r.status_code == 502 and FAKE not in r.text and "raw words" not in r.text


async def test_live_isolation_and_limits(monkeypatch):
    calls = []

    def timeout(req):
        calls.append(req.url.path)
        raise httpx.ReadTimeout(FAKE)

    async with client(timeout, False) as c:
        assert (await c.post(DICTATE, headers=HEADERS, content=PCM)).status_code == 503
        assert (await c.post(SEARCH, json={**Q, "mode": "mock"})).status_code == 409
        assert not calls
        for _ in range(5):
            r = await c.post(ADAPT, json={"mode": "live", "query": "rest"})
            assert r.status_code == 504 and FAKE not in r.text
        assert (await c.post(ADAPT, json={"mode": "live", "query": "rest"})).status_code == 429
        assert len(calls) == 5
        assert (await c.post(SEARCH, json=Q)).status_code == 504
    async with client(timeout) as c:
        from app import main

        clock = Mock()
        clock.monotonic.side_effect = range(0, 1100, 80)
        monkeypatch.setattr(main, "time", clock)
        for _ in range(10):
            assert (await c.post(DICTATE, headers=HEADERS, content=PCM)).status_code == 504
        assert (await c.post(DICTATE, headers=HEADERS, content=PCM)).status_code == 429
        assert len(calls) == 16
