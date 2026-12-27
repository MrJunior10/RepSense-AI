import json
import re
from unittest.mock import Mock

import httpx
import pytest
from pydantic import SecretStr

import smoke_live
from app.main import REQUESTS_PER_MINUTE, configured_coach, create_app
from app.mock import CUES, MockCoach
from app.models import CoachRequest, Language
from app.sarvam import DEADLINE, SarvamCoach

pytestmark = pytest.mark.anyio
SYNTHETIC = "test-only-fake-value"
QUESTION = {"question": "How can I improve my squat form?", "language": "hi"}


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
def isolate_runtime(monkeypatch):
    monkeypatch.setenv("REPSENSE_MODE", "mock")
    monkeypatch.setenv("SARVAM_API_KEY", "")
    monkeypatch.setattr(
        httpx.AsyncHTTPTransport,
        "handle_async_request",
        Mock(side_effect=AssertionError("Network access forbidden")),
    )


def client_for(coach):
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=create_app(coach)), base_url="http://127.0.0.1"
    )


@pytest.fixture
async def client():
    async with client_for(MockCoach()) as client:
        yield client


def test_default_and_explicit_live(monkeypatch):
    monkeypatch.delenv("REPSENSE_MODE")
    monkeypatch.setenv("SARVAM_API_KEY", SYNTHETIC)
    assert isinstance(configured_coach(), MockCoach)
    monkeypatch.setenv("REPSENSE_MODE", "live")
    live = configured_coach()
    assert isinstance(live, SarvamCoach)
    assert SYNTHETIC not in repr(live)


@pytest.mark.parametrize("key", ["", "  ", "replace-with-backend-runtime-secret", "bad\nvalue"])
def test_live_configuration_fails_closed(monkeypatch, key):
    monkeypatch.setenv("REPSENSE_MODE", "live")
    monkeypatch.setenv("SARVAM_API_KEY", key)
    with pytest.raises(RuntimeError, match="SARVAM_API_KEY"):
        create_app()
    monkeypatch.setenv("REPSENSE_MODE", "test")
    with pytest.raises(RuntimeError, match="REPSENSE_MODE"):
        create_app()


async def test_health_and_repeatable_mock(client):
    assert (await client.get("/api/health")).json() == {"mode": "mock", "status": "ok"}
    first = await client.post("/api/coach", json=QUESTION)
    second = await client.post("/api/coach", json=QUESTION)
    assert first.status_code == 200
    assert first.headers["cache-control"] == "no-store"
    assert (
        first.json()
        == second.json()
        == {
            "answer": CUES["hi"].squat,
            "language": "hi",
            "mode": "mock",
        }
    )


@pytest.mark.parametrize("language", list(Language))
async def test_all_locales(language):
    coach = MockCoach()
    cues = CUES[language]
    assert len(set(cues)) == 5
    for question, answer in [
        ("squats", cues.squat),
        ("warm up", cues.warm),
        ("cool down", cues.cool),
        ("knee pain during squats", cues.caution),
        ("hello", cues.general),
    ]:
        assert await coach.answer(CoachRequest(question=question, language=language)) == answer


@pytest.mark.parametrize(
    "fields",
    [
        {"question": ""},
        {"question": " \t "},
        {"question": "x" * 501},
        {"question": "\u200d"},
        {"question": "Hi\x00"},
        {"question": 2},
        {"question": None},
        {"language": "xx"},
        {"mode": "auto"},
        {"max_tokens": 5000},
        {"system": SYNTHETIC},
    ],
)
async def test_input_rejected_without_echo(client, fields):
    response = await client.post("/api/coach", json=QUESTION | fields)
    assert response.status_code == 422
    assert SYNTHETIC not in response.text
    assert "input" not in response.text


async def test_transport_guards(client):
    headers = {"Content-Type": "application/json"}
    assert (await client.post("/api/coach", content="{}", headers={})).status_code == 415
    too_big = await client.post("/api/coach", content="x" * 8193, headers=headers)
    assert too_big.status_code == 413
    invalid = await client.post("/api/coach", content="{", headers=headers)
    assert invalid.status_code == 422
    assert (await client.get("/api/health", headers={"host": "foreign.test"})).status_code == 400
    assert (await client.post("/api/coach", json=QUESTION | {"question": "a" * 500})).is_success


async def test_rate_limit_and_expiry(client, monkeypatch):
    clock = Mock(return_value=0)
    monkeypatch.setattr("app.main.time", Mock(monotonic=clock))
    for _ in range(REQUESTS_PER_MINUTE):
        assert (await client.post("/api/coach", json=QUESTION)).status_code == 200
    limited = await client.post("/api/coach", json=QUESTION)
    assert limited.status_code == 429
    assert limited.headers["retry-after"] == "60"
    assert (await client.get("/api/health")).is_success
    clock.return_value = 60
    assert (await client.post("/api/coach", json=QUESTION)).is_success


def live_client(handler):
    return client_for(SarvamCoach(SecretStr(SYNTHETIC), transport=httpx.MockTransport(handler)))


def completion(answer, reason="stop"):
    return {
        "choices": [
            {
                "finish_reason": reason,
                "message": {"content": answer, "reasoning_content": "private"},
            }
        ]
    }


SUMMARY = {
    "exercise": "bodyweight_squat",
    "reps": 4,
    "target": 10,
    "active_ms": 12530,
    "interruptions": 1,
    "mean_rep_ms": 1550,
    "mean_knee_bend_deg": 67,
}
WORKOUT = {"workout": SUMMARY, "language": "bn", "mode": "mock"}

NEW_EXERCISES = [
    ("push_up", "mean_elbow_bend_deg", 71, "Floor push-up", "side view"),
    ("bicep_curl", "mean_elbow_bend_deg", 86, "Single-arm bicep curl", "working arm"),
    ("alternating_side_lunge", "mean_hip_shift_pct", 20, "Alternating side lunge", "front view"),
]


def movement_summary(exercise, field, value):
    totals = {key: val for key, val in SUMMARY.items() if key != "mean_knee_bend_deg"}
    return totals | {"exercise": exercise, field: value}


@pytest.mark.parametrize("language", list(Language))
async def test_exercise_specific_mock_cues(client, language):
    replies = set()
    for exercise, field, value, *_ in NEW_EXERCISES:
        workout = movement_summary(exercise, field, value)
        payload = WORKOUT | {"language": language, "workout": workout}
        result = await client.post("/api/coach", json=payload)
        assert result.is_success
        answer = result.json()["answer"]
        assert "4/10" in answer and result.json()["language"] == language
        replies.add(answer)
        empty = workout | {"reps": 0, "interruptions": 0, field: None, "mean_rep_ms": None}
        rest = await client.post("/api/coach", json=payload | {"workout": empty})
        assert "0/10" in rest.json()["answer"]
        assert rest.json()["answer"].split("0/10")[1] != answer.split("4/10")[1]
    assert len(replies) == len(NEW_EXERCISES)


@pytest.mark.parametrize("exercise,field,value,activity,view", NEW_EXERCISES)
async def test_exercise_serialization(exercise, field, value, activity, view, caplog):
    workout = movement_summary(exercise, field, value)
    payload = WORKOUT | {"mode": "live", "workout": workout}
    handler = Mock(return_value=httpx.Response(200, json=completion("বিশ্রাম নিন।")))
    async with live_client(handler) as client:
        assert (await client.post("/api/coach", json=payload)).is_success
    handler.assert_called_once()
    request = handler.call_args.args[0]
    assert str(request.url) == "https://api.sarvam.ai/v2/chat/completions"
    assert request.headers["api-subscription-key"] == SYNTHETIC
    body = json.loads(request.content)
    assert body["model"] == "sarvam-105b"
    assert body["reasoning_effort"] == "none" and body["max_tokens"] == 1024
    system, user = body["messages"]
    assert json.loads(user["content"]) == workout
    cue = system["content"]
    for text in (activity, view, "Bengali", "measured estimate", "injury risk", "general tip"):
        assert text in cue
    assert "bodyweight squat" not in cue.lower()
    assert field not in caplog.text and SYNTHETIC not in caplog.text


@pytest.mark.parametrize("exercise,field,value", [entry[:3] for entry in NEW_EXERCISES])
async def test_exercise_observation_must_match_and_be_bounded(exercise, field, value):
    handler = Mock()
    workout = movement_summary(exercise, field, value)
    wrong = "mean_hip_shift_pct" if field == "mean_elbow_bend_deg" else "mean_elbow_bend_deg"
    missing = {key: val for key, val in workout.items() if key != field}
    async with live_client(handler) as client:
        for invalid in [
            missing,
            missing | {wrong: 10},
            workout | {wrong: None},
            workout | {"mean_knee_bend_deg": 67},
            workout | {"exercise": "bodyweight_squat"},
            workout | {field: 0},
            workout | {field: 101 if wrong == "mean_elbow_bend_deg" else 181},
            workout | {field: None},
            workout | {field: True},
            workout | {field: "15"},
            workout | {"reps": 0, "mean_rep_ms": None},
            workout | {"landmarks": SYNTHETIC},
        ]:
            payload = WORKOUT | {"mode": "live", "workout": invalid}
            response = await client.post("/api/coach", json=payload)
            assert response.status_code == 422
            assert SYNTHETIC not in response.text
    handler.assert_not_called()


@pytest.mark.parametrize("language", list(Language))
async def test_session_mock_counts_and_tracking_tip(client, language):
    payload = WORKOUT | {"language": language}
    response = await client.post("/api/coach", json=payload)
    assert response.is_success
    data = response.json()
    assert data["mode"] == "mock" and data["language"] == language
    assert "4/10" in data["answer"]
    second = await client.post(
        "/api/coach", json=payload | {"workout": SUMMARY | {"interruptions": 0}}
    )
    assert second.json()["answer"] != data["answer"]


@pytest.mark.parametrize(
    "change",
    [
        {"exercise": "other"},
        {"reps": True},
        {"reps": "4"},
        {"reps": 1.5},
        {"reps": 11},
        {"reps": 0},
        {"target": 0},
        {"target": 51},
        {"active_ms": 300},
        {"active_ms": 86_400_001},
        {"mean_knee_bend_deg": None},
        {"mean_knee_bend_deg": 181},
        {"mean_rep_ms": None},
        {"mean_rep_ms": 649},
        {"interruptions": -1},
        {"frame": SYNTHETIC},
        {"landmarks": [SYNTHETIC]},
        {"video": SYNTHETIC},
    ],
)
async def test_strict_session_boundary(client, change):
    response = await client.post("/api/coach", json=WORKOUT | {"workout": SUMMARY | change})
    assert response.status_code == 422
    assert SYNTHETIC not in response.text


async def test_session_shared_budget_and_empty_summary(client):
    for extra in ({"question": "hi"}, {"image": SYNTHETIC}, {"language": "xx"}):
        assert (await client.post("/api/coach", json=WORKOUT | extra)).status_code == 422
    empty = SUMMARY | {"reps": 0, "mean_rep_ms": None, "mean_knee_bend_deg": None}
    result = await client.post("/api/coach", json=WORKOUT | {"workout": empty})
    assert "0/10" in result.json()["answer"]
    for _ in range(REQUESTS_PER_MINUTE - 1):
        assert (await client.post("/api/coach", json=QUESTION)).is_success
    assert (await client.post("/api/coach", json=WORKOUT)).status_code == 429


async def test_session_contract_and_no_fallback(caplog):
    handler = Mock(
        side_effect=[
            httpx.Response(200, json=completion("বিশ্রাম নিন।")),
            httpx.Response(502, text=SYNTHETIC),
        ]
    )
    async with live_client(handler) as client:
        assert (await client.post("/api/coach", json=WORKOUT)).status_code == 409
        handler.assert_not_called()
        payload = WORKOUT | {"mode": "live"}
        result = await client.post("/api/coach", json=payload)
        assert result.json() == {"language": "bn", "answer": "বিশ্রাম নিন।", "mode": "live"}
        handler.assert_called_once()
        request = handler.call_args.args[0]
        body = json.loads(request.content)
        assert str(request.url) == "https://api.sarvam.ai/v2/chat/completions"
        assert request.headers["api-subscription-key"] == SYNTHETIC
        assert body["reasoning_effort"] == "none" and body["max_tokens"] == 1024
        assert body["model"] == "sarvam-105b"
        system, user = body["messages"]
        assert "Bengali" in system["content"] and "measured estimate" in system["content"]
        assert "Never infer fatigue" in system["content"]
        assert json.loads(user["content"]) == SUMMARY
        failure = await client.post("/api/coach", json=payload)
        assert failure.status_code == 502 and handler.call_count == 2
        for private in (SYNTHETIC, "mean_knee_bend_deg", "12530"):
            assert private not in failure.text + caplog.text


async def test_live_contract_and_stale_client(caplog):
    body = completion(" धीरे उठें। ") | {"usage": {"total_tokens": 321}}
    handler = Mock(return_value=httpx.Response(200, json=body))
    async with live_client(handler) as client:
        health = await client.get("/api/health")
        assert health.json() == {"status": "ok", "mode": "live"}
        assert (await client.post("/api/coach", json=QUESTION)).status_code == 409
        handler.assert_not_called()
        result = await client.post("/api/coach", json=QUESTION | {"mode": "live"})

    assert result.json() == {"answer": "धीरे उठें।", "language": "hi", "mode": "live"}
    handler.assert_called_once()
    request = handler.call_args.args[0]
    assert request.method == "POST"
    assert str(request.url) == "https://api.sarvam.ai/v2/chat/completions"
    assert request.headers["api-subscription-key"] == SYNTHETIC
    assert request.extensions["timeout"] == {"connect": 4, "read": 12, "write": 12, "pool": 12}
    assert DEADLINE == 15
    assert request.headers["content-type"] == "application/json"
    # Verify the literal string at the HTTPX transport boundary.
    assert re.search(rb'"reasoning_effort"\s*:\s*"none"\s*[,}]', request.content)
    body = json.loads(request.content)
    assert set(body) == {"model", "messages", "max_tokens", "reasoning_effort"}
    assert body["model"] == "sarvam-105b"
    assert body["reasoning_effort"] == "none"
    assert body["max_tokens"] == 1024
    system, user = body["messages"]
    assert system["role"] == "system" and "Hindi" in system["content"]
    assert "gradual progression" in system["content"] and "heavy weights" in system["content"]
    assert "concise, complete answer" in system["content"] and "55 words" in system["content"]
    assert user == {"role": "user", "content": QUESTION["question"]}
    for private in [SYNTHETIC, QUESTION["question"], "private", "total_tokens"]:
        assert private not in caplog.text + result.text + health.text


@pytest.mark.parametrize(
    ("outcome", "status"),
    [
        (httpx.ReadTimeout(SYNTHETIC), 504),
        (TimeoutError(SYNTHETIC), 504),
        (httpx.ConnectError(SYNTHETIC), 502),
        (RuntimeError(SYNTHETIC), 502),
        (httpx.Response(403, text=SYNTHETIC), 503),
        (httpx.Response(429, text=SYNTHETIC), 503),
        (httpx.Response(500, text=SYNTHETIC), 502),
        (httpx.Response(307, headers={"location": "https://example.invalid"}), 502),
        (httpx.Response(200, text=SYNTHETIC), 502),
        (httpx.Response(200, json={"choices": []}), 502),
        (httpx.Response(200, json=completion("   ")), 502),
        (httpx.Response(200, json=completion(None)), 502),
        (httpx.Response(200, json=completion("cut off", "length")), 502),
        (httpx.Response(200, json=completion(SYNTHETIC)), 502),
    ],
)
async def test_live_failures_never_retry_leak_or_fall_back(outcome, status, caplog):
    handler = Mock(side_effect=[outcome])
    async with live_client(handler) as client:
        result = await client.post("/api/coach", json=QUESTION | {"mode": "live"})
    handler.assert_called_once()
    assert result.status_code == status
    assert list(result.json()) == ["detail"]
    assert SYNTHETIC not in result.text + caplog.text
    assert QUESTION["question"] not in result.text + caplog.text


async def test_manual_check_guards_and_single_request(monkeypatch, capsys):
    usage = {
        "prompt_tokens": 135,
        "completion_tokens": 17,
        "total_tokens": 152,
        "completion_tokens_details": {"reasoning_tokens": 0, "private": SYNTHETIC},
    }
    body = completion("धीरे चलें।") | {"usage": usage}
    handler = Mock(return_value=httpx.Response(200, json=body))
    fake = SarvamCoach(SecretStr(SYNTHETIC), transport=httpx.MockTransport(handler))
    monkeypatch.setattr("app.main.configured_coach", lambda: fake)
    assert await smoke_live.smoke() == 2
    handler.assert_not_called()
    monkeypatch.setenv("REPSENSE_MODE", "live")
    assert await smoke_live.smoke() == 0
    handler.assert_called_once()
    output = capsys.readouterr().out
    assert "PASS live" in output
    assert "prompt_tokens = 135" in output
    assert "completion_tokens = 17" in output
    assert "total_tokens = 152" in output
    assert "reasoning_tokens = 0" in output
    assert "private" not in output
    assert "धीरे" not in output
    assert SYNTHETIC not in output


@pytest.fixture
def failed_smoke(monkeypatch, capsys, caplog):
    monkeypatch.setenv("REPSENSE_MODE", "live")

    async def run(outcome):
        handler = Mock(side_effect=[outcome])
        fake = SarvamCoach(SecretStr(SYNTHETIC), transport=httpx.MockTransport(handler))
        monkeypatch.setattr("app.main.configured_coach", lambda: fake)
        assert await smoke_live.smoke() == 1
        handler.assert_called_once()
        captured = capsys.readouterr()
        for private in (SYNTHETIC, "Give me one short warm-up cue", "private", "raw-body"):
            assert private not in captured.out + captured.err + caplog.text
        return captured.out

    return run


@pytest.mark.parametrize(
    ("upstream", "code", "local"),
    [
        (400, "invalid_request_error", 502),
        (402, "insufficient_quota_error", 502),
        (403, "invalid_api_key_error", 503),
        (404, "not_found_error", 502),
        (429, "rate_limit_exceeded_error", 503),
        (502, "model_call_failed", 502),
        (503, "model_overloaded", 502),
    ],
)
async def test_smoke_preserves_upstream_details_only_in_cli(failed_smoke, upstream, code, local):
    error = {"code": code, "message": "Model backend unavailable.", "request_id": "req-123"}
    body = {"error": error, "extra": "raw-body"}
    output = await failed_smoke(
        httpx.Response(upstream, json=body, headers={"x-request-id": "other"})
    )
    assert f"RepSense HTTP {local}" in output
    assert f"Upstream HTTP = {upstream}" in output
    assert "Source = upstream HTTP response" in output
    assert f"Error code = {code}" in output
    assert "Message = Model backend unavailable." in output
    assert "Request ID = req-123" in output

    handler = Mock(return_value=httpx.Response(upstream, json=body))
    async with live_client(handler) as client:
        response = await client.post("/api/coach", json=QUESTION | {"mode": "live"})
    assert response.status_code == local
    for value in error.values():
        assert value not in response.text + str(response.headers)


@pytest.mark.parametrize(
    ("outcome", "local", "source", "message"),
    [
        (httpx.ConnectError(SYNTHETIC), 502, "transport", "Connection failed"),
        (httpx.ReadTimeout(SYNTHETIC), 504, "timeout", "Read timeout"),
        (httpx.ConnectTimeout(SYNTHETIC), 504, "timeout", "Connection timeout"),
        (TimeoutError(SYNTHETIC), 504, "timeout", "Total request deadline"),
        (RuntimeError(SYNTHETIC), 502, "RepSense application", "Upstream HTTP = unknown"),
    ],
)
async def test_smoke_without_response(failed_smoke, outcome, local, source, message):
    output = await failed_smoke(outcome)
    assert f"RepSense HTTP {local}" in output
    assert f"Source = {source}" in output
    assert message in output
    if source != "RepSense application":
        assert "Upstream HTTP = no complete response" in output


@pytest.mark.parametrize(
    ("body", "reason"),
    [
        ({"choices": []}, "unexpected completion schema"),
        (completion(None, "length"), "token limit"),
        (completion("private", "content_filter"), "content filter"),
        (completion("private", SYNTHETIC), "Unexpected completion finish reason"),
        (completion(None), "no visible text"),
        (completion(SYNTHETIC), "privacy check"),
    ],
)
async def test_smoke_distinguishes_invalid_success(failed_smoke, body, reason):
    output = await failed_smoke(
        httpx.Response(200, json=body, headers={"x-request-id": "test_456"})
    )
    assert "RepSense HTTP 502" in output
    assert "Upstream HTTP = 200" in output
    assert "Source = RepSense response validation" in output
    assert "Request ID = test_456" in output
    assert reason in output


async def test_smoke_reports_usage_before_rejecting_truncation(failed_smoke):
    usage = {
        "prompt_tokens": 140,
        "completion_tokens": 1024,
        "total_tokens": 1164,
        "completion_tokens_details": {"reasoning_tokens": 992},
    }
    body = completion("private", "length") | {"usage": usage}
    output = await failed_smoke(httpx.Response(200, json=body))
    assert "RepSense HTTP 502" in output and "finish_reason=length" in output
    assert "Upstream HTTP = 200" in output
    assert "completion_tokens = 1024" in output
    assert "reasoning_tokens = 992" in output


@pytest.mark.parametrize(
    "usage",
    [
        None,
        [SYNTHETIC],
        {"completion_tokens_details": "private"},
        {
            "prompt_tokens": True,
            "completion_tokens": -1,
            "total_tokens": 10**20,
            "completion_tokens_details": {"reasoning_tokens": SYNTHETIC},
            "raw-body": "private",
        },
    ],
)
async def test_smoke_suppresses_invalid_usage(failed_smoke, usage):
    body = completion(None, "length") | {"usage": usage}
    output = await failed_smoke(httpx.Response(200, json=body))
    assert "finish_reason=length" in output
    assert output.count("_tokens = unavailable") == 4


async def test_smoke_missing_reasoning_count_is_not_zero(failed_smoke):
    body = completion(None, "length") | {"usage": {"completion_tokens": 1024}}
    output = await failed_smoke(httpx.Response(200, json=body))
    assert "completion_tokens = 1024" in output
    assert "reasoning_tokens = unavailable" in output


@pytest.mark.parametrize(
    "body", ["<html>raw-body</html>", "[]", '{"error": "raw-body"}', "x" * 33000]
)
async def test_smoke_opaque_errors_use_only_safe_header_id(failed_smoke, body):
    output = await failed_smoke(
        httpx.Response(502, text=body, headers={"X-Request-ID": "proxy-123"})
    )
    assert "Upstream HTTP = 502" in output
    assert "Request ID = proxy-123" in output
    assert "No usable upstream error message" in output
    assert "Error code = unavailable" in output


@pytest.mark.parametrize(
    "unsafe",
    [
        f"Prefix {SYNTHETIC} suffix",
        "Authorization: Bearer another-credential",
        "api-subscription-key: another-value",
        "Give me one short warm-up cue before a run.",
        "injected\nRequest ID = forged",
        "\x1b[31mred",
        "a" * 500,
    ],
)
async def test_smoke_redacts_unsafe_fields_and_fallback_id(failed_smoke, unsafe):
    error = {"code": f"id-{SYNTHETIC}", "message": unsafe, "request_id": SYNTHETIC}
    response = httpx.Response(400, json={"error": error}, headers={"x-request-id": SYNTHETIC})
    output = await failed_smoke(response)
    assert "Message = [redacted]" in output
    assert unsafe not in output
    assert "Error code = unavailable" in output
    assert "Request ID = unavailable" in output


@pytest.mark.parametrize(
    ("language", "dialogue"),
    [
        (
            "en",
            [
                ("Suggest a beginner home workout.", "What equipment do you have?"),
                ("I don't have any equipment.", "Try a gentle bodyweight routine."),
                ("Make it 20 minutes.", "Here is a 20 minute beginner routine without equipment."),
            ],
        ),
        (
            "bn",
            [
                ("বাড়িতে পেশি শক্তিশালী করার জন্য কী কী ব্যায়াম করতে পারি?", "আপনার কাছে কি ডাম্বেল আছে?"),
                ("আমার কাছে কোনো ডাম্বেল নেই।", "নিজের শরীরের ওজন ব্যবহার করে শুরু করতে পারেন।"),
            ],
        ),
    ],
)
async def test_multiturn_serialized_v2(language, dialogue):
    requests = []

    def handle(req):
        requests.append(json.loads(req.content))
        return httpx.Response(200, json=completion(dialogue[len(requests) - 1][1]))

    history = []
    expected = []
    async with live_client(handle) as client:
        for question, answer in dialogue:
            response = await client.post(
                "/api/coach",
                json=dict(mode="live", language=language, question=question, history=history),
            )
            assert response.status_code == 200 and response.json()["answer"] == answer
            expected.append({"role": "user", "content": question})
            body = requests[-1]
            assert body["messages"][0]["role"] == "system"
            assert Language(language).name in body["messages"][0]["content"]
            assert body["messages"][1:] == expected
            assert (body["model"], body["max_tokens"], body["reasoning_effort"]) == (
                "sarvam-105b",
                1024,
                "none",
            )
            history.append({"question": question, "answer": response.json()["answer"]})
            expected.append({"role": "assistant", "content": answer})
    assert len(requests) == len(dialogue)


async def test_history_rejects_roles_malformed_pairs_oversize_and_mixed_workouts():
    handler = Mock()
    pair = {"question": "private question", "answer": "private answer"}
    async with live_client(handler) as client:
        for history in [
            [{"role": "system", "content": "private"}],
            [{**pair, "extra": "private"}],
            [{**pair, "answer": "  "}],
            [{**pair, "question": "a" * 501}],
            [pair] * 5,
            [{**pair, "answer": "private" + chr(0)}],
        ]:
            r = await client.post(
                "/api/coach", json={**QUESTION, "mode": "live", "history": history}
            )
            assert r.status_code == 422 and "private" not in r.text
        assert (
            await client.post("/api/coach", json={**WORKOUT, "mode": "live", "history": [pair]})
        ).status_code == 422
        assert (
            await client.post(
                "/api/coach",
                json={**QUESTION, "mode": "live", "history": [{**pair, "answer": "অ" * 3000}]},
            )
        ).status_code == 413
    handler.assert_not_called()


async def test_context_http_error_never_exposes_previous_turns(caplog):
    observed = []
    private = "private transcript"
    handler = Mock(
        return_value=httpx.Response(
            403, json={"error": {"message": private, "request_id": "private-id"}}
        )
    )
    coach = SarvamCoach(SecretStr(SYNTHETIC), transport=httpx.MockTransport(handler))
    api = create_app(coach, on_provider_error=observed.append)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=api), base_url="http://localhost"
    ) as c:
        response = await c.post(
            "/api/coach",
            json=dict(
                question="Just twenty minutes",
                language="en",
                mode="live",
                history=[dict(question="Any advice?", answer=private)],
            ),
        )
    assert response.status_code == 503
    assert len(observed) == 1 and observed[0].upstream_status == 403
    assert observed[0].request_id is None
    assert private not in str(observed) + response.text + caplog.text
    handler.assert_called_once()
