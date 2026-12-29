import json

import httpx
import pytest
from pydantic import SecretStr

from app.main import create_app
from app.mock import MockCoach
from app.planning import SarvamPlanner
from app.sarvam import SarvamCoach

pytestmark = pytest.mark.anyio
PREFS = dict(goal="strength", level="beginner", days=3, equipment="none", minutes=10, mode="live")
MOVES = ["squat", "press", "heel", "roll"]
TRANSLATION = {"mode": "live", "moves": MOVES, "language": "or"}
PLAN = "/api/plan"
TRANSLATE = PLAN + "/translate"
FAKE = "offline-test-only"


@pytest.fixture
def anyio_backend():
    return "asyncio"


def client(handler=None):
    if handler:
        transport = httpx.MockTransport(handler)
        key = SecretStr(FAKE)
        api = create_app(
            SarvamCoach(key, transport=transport), planner=SarvamPlanner(key, transport)
        )
    else:
        api = create_app(MockCoach())
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=api), base_url="http://localhost")


async def test_samples_and_mode_lock():
    async with client() as c:
        assert (await c.post(PLAN, json=PREFS)).status_code == 409
        r = await c.post(PLAN, json={**PREFS, "mode": "mock"})
        assert r.json() == {"mode": "mock", "moves": MOVES}
        r = await c.post(TRANSLATE, json={**r.json(), "language": "hi"})
        assert r.status_code == 200 and "घुटने" in r.json()["lines"][1]
        assert r.headers["cache-control"] == "no-store"


async def test_live_serialized_contract_and_no_history():
    calls = []

    def handle(req):
        calls.append((str(req.url), json.loads(req.content)))
        if req.url.path == "/translate":
            return httpx.Response(
                200,
                json={
                    "source_language_code": "en-IN",
                    "translated_text": "\n".join(
                        f"[{i}] ଭଲ {ch}" for i, ch in enumerate("abcdef", 1)
                    ),
                },
            )
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": json.dumps({"moves": MOVES})}, "finish_reason": "stop"}
                ]
            },
        )

    async with client(handle) as c:
        assert (await c.post(PLAN, json=PREFS)).json() == {"mode": "live", "moves": MOVES}
        r = await c.post(TRANSLATE, json=TRANSLATION)
        assert r.status_code == 200 and r.json()["moves"] == MOVES and len(r.json()["lines"]) == 6
    assert len(calls) == 2
    (url, p), (url2, t) = calls
    assert url == "https://api.sarvam.ai/v2/chat/completions"
    assert (
        p["model"] == "sarvam-105b" and p["reasoning_effort"] == "none" and p["max_tokens"] == 1024
    )
    assert json.loads(p["messages"][1]["content"]) == {
        k: v for k, v in PREFS.items() if k != "mode"
    }
    assert url2 == "https://api.sarvam.ai/translate"
    text = t.pop("input")
    assert t == dict(
        model="sarvam-translate:v1",
        source_language_code="en-IN",
        target_language_code="od-IN",
        mode="formal",
        numerals_format="international",
    )
    assert len(text) < 2000 and len(text.splitlines()) == 6 and "sets ×" not in text
    assert "Dumbbell" not in text and "10" not in text


@pytest.mark.parametrize(
    "path,data",
    [
        (PLAN, {"days": 4}),
        (PLAN, {"minutes": True}),
        (PLAN, {"history": "private"}),
        (TRANSLATE, {"language": "en"}),
        (TRANSLATE, {"moves": MOVES[::-1]}),
        (TRANSLATE, {"input": "private"}),
    ],
)
async def test_invalid(path, data):
    calls = []
    async with client(calls.append) as c:
        r = await c.post(path, json={**(PREFS if path == PLAN else TRANSLATION), **data})
        assert r.status_code == 422 and "private" not in r.text
    assert not calls


@pytest.mark.parametrize(
    "path,response,status",
    [
        (
            PLAN,
            httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "content": json.dumps({"moves": ["squat", "curl", "heel", "roll"]})
                            },
                            "finish_reason": "stop",
                        }
                    ]
                },
            ),
            502,
        ),
        (
            PLAN,
            httpx.Response(
                200, json={"choices": [{"message": {"content": "{}"}, "finish_reason": "length"}]}
            ),
            502,
        ),
        (
            TRANSLATE,
            httpx.Response(
                200, json={"source_language_code": "en-IN", "translated_text": "[2] ଭଲ 100"}
            ),
            502,
        ),
        (TRANSLATE, httpx.Response(200, content=b"x" * 70000), 502),
        (TRANSLATE, httpx.Response(429, text=FAKE), 503),
        (TRANSLATE, httpx.Response(302, headers={"location": "https://example.invalid/"}), 502),
        (TRANSLATE, httpx.ReadTimeout(FAKE), 504),
    ],
)
async def test_fail_closed(path, response, status):
    calls = []

    def handle(req):
        calls.append(req.url.path)
        if isinstance(response, Exception):
            raise response
        return response

    async with client(handle) as c:
        r = await c.post(path, json=PREFS if path == PLAN else TRANSLATION)
        assert r.status_code == status and FAKE not in r.text
    assert len(calls) == 1


async def test_shared_budget_and_mode():
    calls = []

    def handle(req):
        calls.append(req.url.path)
        return httpx.Response(500)

    async with client(handle) as c:
        assert (await c.post(TRANSLATE, json={**TRANSLATION, "mode": "mock"})).status_code == 409
        for _ in range(4):
            await c.post(PLAN, json=PREFS)
        assert (await c.post(TRANSLATE, json=TRANSLATION)).status_code == 429
    assert len(calls) == 4


async def test_opt_in_activity_has_no_free_text_or_history():
    sent = []

    def answer(request):
        sent.append(json.loads(request.content)["messages"])
        return httpx.Response(
            200,
            json={
                "choices": [
                    {"message": {"content": json.dumps({"moves": MOVES})}, "finish_reason": "stop"}
                ]
            },
        )

    activity = dict(completedThisWeek=1, lastMoves=["march", "roll"], lastMinutes=10, nextSlot=2)
    async with client(answer) as c:
        for field in (dict(note="private"), dict(lastMinutes=181), dict(lastMoves=["x", "heel"])):
            assert (
                await c.post(PLAN, json=dict(PREFS, activity=activity | field))
            ).status_code == 422
        assert (await c.post(PLAN, json=dict(PREFS, activity=activity))).status_code == 200
    assert len(sent) == 1 and "lastMoves" in sent[0][0]["content"]
    assert json.loads(sent[0][1]["content"])["activity"] == activity
