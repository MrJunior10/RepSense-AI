import base64
import json
from unittest.mock import Mock

import httpx
import pytest
from pydantic import SecretStr

from app.main import create_app
from app.sarvam import SarvamCoach
from app.voice import CODES, MAX_CLIP, MockVoice, SarvamVoice, VoiceError, VoiceSettings, wav

pytestmark = pytest.mark.anyio
FAKE = "synthetic-test-value"
CLIP = wav(bytes(16000))
HEADERS = {"content-type": "audio/wav", "X-RepSense-Language": "or", "X-RepSense-Mode": "live"}
STT = "/api/voice/transcribe"
TTS = "/api/voice/synthesize"
BODY = {"language": "hi", "mode": "live", "text": "धीरे उठें।"}
REPLY = {"request_id": "synthetic", "audios": [base64.b64encode(CLIP).decode()]}


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    monkeypatch.setenv("REPSENSE_MODE", "mock")
    monkeypatch.setenv("SARVAM_API_KEY", "")
    monkeypatch.setenv("REPSENSE_VOICE", "on")
    monkeypatch.setenv("REPSENSE_STT_LIMIT", "12")
    monkeypatch.setenv("REPSENSE_TTS_LIMIT", "24")
    monkeypatch.setattr(
        httpx.AsyncHTTPTransport,
        "handle_async_request",
        Mock(side_effect=AssertionError("Network blocked")),
    )


def client(handler=None, settings=None):
    if handler:
        transport = httpx.MockTransport(handler)
        key = SecretStr(FAKE)
        app = create_app(
            SarvamCoach(key, transport=transport),
            voice=SarvamVoice(key, settings or VoiceSettings(), transport=transport),
        )
    else:
        app = create_app()
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1")


async def test_discussion_larger_bound_shared_quota(monkeypatch):
    monkeypatch.setenv("REPSENSE_DISCUSSION_PHRASE", "10")
    monkeypatch.setenv("REPSENSE_DISCUSSION_RPM", "1")
    handler = Mock(
        return_value=httpx.Response(200, json={"language_code": "od-IN", "transcript": "yes"})
    )
    path = "/api/voice/discussion"
    async with client(handler) as api:
        assert (await api.get("/api/voice")).json()["discussion"]["phrase"] == 10
        full = wav(bytes(320000))
        assert (await api.post(STT, headers=HEADERS, content=full)).status_code == 413
        assert (
            await api.post(path, headers=HEADERS, content=wav(bytes(384002)))
        ).status_code == 413
        assert (
            await api.post(path, headers=HEADERS, content=wav(bytes(320002)))
        ).status_code == 422
        assert (await api.post(path, headers=HEADERS, content=full)).status_code == 200
        assert (await api.post(STT, headers=HEADERS, content=CLIP)).status_code == 429
    handler.assert_called_once()


async def test_stt_exact_multipart_and_private_result(caplog):
    handler = Mock(
        return_value=httpx.Response(
            200, json={"language_code": "od-IN", "transcript": " ବନ୍ଦ କରନ୍ତୁ ", "request_id": FAKE}
        )
    )
    async with client(handler) as api:
        assert (
            await api.post(
                "/api/voice/sample", json={"mode": "mock", "language": "or", "sample": "pause"}
            )
        ).status_code == 409
        res = await api.post(STT, headers=HEADERS, content=CLIP)
        assert res.json() == {"mode": "live", "language": "or", "transcript": "ବନ୍ଦ କରନ୍ତୁ"}
        assert res.headers["cache-control"] == "no-store"
        assert (await api.get("/api/voice")).json()["attempts"] == {"stt": 1, "tts": 0, "llm": 0}
    handler.assert_called_once()
    req = handler.call_args.args[0]
    assert str(req.url) == "https://api.sarvam.ai/speech-to-text"
    assert req.headers["api-subscription-key"] == FAKE and req.method == "POST"
    assert req.extensions["timeout"]["connect"] == 4
    assert req.headers["content-type"].startswith("multipart/form-data")
    for name, value in (("model", "saaras:v4"), ("mode", "transcribe"), ("language_code", "od-IN")):
        assert f'name="{name}"\r\n\r\n{value}\r\n'.encode() in req.content
    assert b'name="file"; filename="clip.wav"' in req.content
    assert b"Content-Type: audio/wav" in req.content and CLIP in req.content
    assert FAKE not in res.text + caplog.text
    assert "ବନ୍ଦ" not in caplog.text


@pytest.mark.parametrize(
    ("model", "speaker"), [("bulbul:v4-flash", "shubh_enhi_ads"), ("bulbul:v3", "shubh")]
)
async def test_bulbul_contract(model, speaker, caplog):
    handler = Mock(return_value=httpx.Response(200, json=REPLY))
    async with client(handler, VoiceSettings.checked(model, speaker)) as api:
        result = await api.post(TTS, json=BODY)
    assert result.headers["content-type"] == "audio/wav" and result.content == CLIP
    assert result.headers["x-repsense-mode"] == "live"
    handler.assert_called_once()
    req = handler.call_args.args[0]
    assert str(req.url) == "https://api.sarvam.ai/text-to-speech"
    assert req.headers["api-subscription-key"] == FAKE
    assert json.loads(req.content) == {
        "text": BODY["text"],
        "language_code": "hi-IN",
        "model": model,
        "speaker": speaker,
        "speech_sample_rate": 16000,
        "output_audio_codec": "wav",
    }
    assert FAKE not in caplog.text and BODY["text"] not in caplog.text


@pytest.mark.parametrize(
    ("model", "speaker"),
    [("bulbul:v4-flash", "shubh"), ("bulbul:v3", "shubh_enhi_ads"), ("other", "ritu")],
)
def test_settings(model, speaker):
    with pytest.raises(RuntimeError):
        VoiceSettings.checked(model, speaker)


@pytest.mark.parametrize(
    ("clip", "mime", "status"),
    [
        (b"bad", "audio/wav", 422),
        (CLIP, "video/webm", 415),
        (CLIP[:-2], "audio/wav", 422),
        (wav(bytes(1200)), "audio/wav", 422),
        (bytes(MAX_CLIP + 1), "audio/wav", 413),
        (CLIP[:22] + b"\x02\x00" + CLIP[24:], "audio/wav", 422),
        (CLIP[:24] + bytes(4) + CLIP[28:], "audio/wav", 422),
        (CLIP + b"extra", "audio/wav", 422),
    ],
)
async def test_bad_clip_not_forwarded(clip, mime, status):
    handler = Mock()
    async with client(handler) as api:
        assert (
            await api.post(STT, content=clip, headers=HEADERS | {"content-type": mime})
        ).status_code == status
    handler.assert_not_called()


@pytest.mark.parametrize(
    "change",
    [
        {"text": ""},
        {"text": "x" * 801},
        {"language": "xx"},
        {"text": "a\x00b"},
        {"speaker": "shubh"},
        {"model": "other"},
    ],
)
async def test_invalid_synthesis(change):
    handler = Mock()
    async with client(handler) as api:
        assert (await api.post(TTS, json=BODY | change)).status_code == 422
    handler.assert_not_called()


@pytest.mark.parametrize(
    ("outcome", "status"),
    [
        (httpx.Response(402, text=FAKE), 402),
        (httpx.Response(429, text=FAKE), 429),
        (httpx.Response(403, text=FAKE), 503),
        (httpx.Response(307, headers={"location": "https://example.invalid"}), 502),
        (httpx.ReadTimeout(FAKE), 504),
        (httpx.ConnectError(FAKE), 502),
        (RuntimeError(FAKE), 502),
        (httpx.Response(200, json={"audios": ["!"]}), 502),
        (httpx.Response(200, json={"audios": ["YQ=="]}), 502),
        (httpx.Response(200, json={"audios": []}), 502),
        (httpx.Response(200, text=FAKE), 502),
    ],
)
async def test_tts_errors_never_retry_or_leak(outcome, status, caplog):
    handler = Mock(side_effect=[outcome])
    async with client(handler) as api:
        result = await api.post(TTS, json=BODY)
    handler.assert_called_once()
    assert result.status_code == status
    assert FAKE not in result.text + caplog.text


@pytest.mark.parametrize(
    "bad",
    [
        {"transcript": "  "},
        {"transcript": FAKE},
        {"transcript": "x" * 501},
        {"language_code": "en-IN"},
        {"transcript": None},
    ],
)
async def test_untrusted_transcript(bad):
    handler = Mock(
        return_value=httpx.Response(
            200, json={"transcript": "hello", "language_code": "od-IN"} | bad
        )
    )
    async with client(handler) as api:
        response = await api.post(STT, headers=HEADERS, content=CLIP)
    assert response.status_code == 502 and FAKE not in response.text
    handler.assert_called_once()


async def test_mock_separation_and_rate_limits(monkeypatch):
    assert len(CODES) == 11
    assert CODES["or"] == "od-IN"
    monkeypatch.setenv("REPSENSE_TTS_LIMIT", "1")
    async with client() as api:
        assert (await api.post(STT, headers=HEADERS, content=CLIP)).status_code == 409
        assert (await api.post(TTS, json=BODY)).status_code == 409
        for i in range(5):
            sample = await api.post(
                "/api/voice/sample", json={"mode": "mock", "sample": "pause", "language": "hi"}
            )
            if i < 4:
                assert sample.json()["transcript"] == "Pause workout"
            else:
                assert sample.status_code == 429
        mock = BODY | {"mode": "mock"}
        import io
        import struct
        import wave

        audio = (await api.post(TTS, json=mock)).content
        with wave.open(io.BytesIO(audio)) as f:
            assert f.getparams()[:5] == (1, 2, 16000, 16000, "NONE")
            pcm = struct.unpack("<16000h", f.readframes(16000))
            assert pcm[0] == pcm[-1] == 0
            assert max(map(abs, pcm[:80] + pcm[-80:])) < 250
            assert max(map(abs, pcm)) == 6000
            assert 3900 < (sum(v * v for v in pcm) / 16000) ** 0.5 < 4400
        assert (await api.post(TTS, json=mock)).status_code == 429
        assert (await api.get("/api/voice")).json()["attempts"] == {"stt": 4, "tts": 1, "llm": 0}
    with pytest.raises(VoiceError, match="Speech service unavailable"):
        await MockVoice().transcribe("en", CLIP)


async def test_mock_voice_discovery_defaults_on_without_speech_attempts(monkeypatch):
    monkeypatch.delenv("REPSENSE_VOICE")
    async with client() as api:
        status = await api.get("/api/voice")
        assert status.status_code == 200
        assert status.json() == {
            "enabled": True,
            "mode": "mock",
            "settings": {"model": "mock", "speaker": "test-tone"},
            "attempts": {"stt": 0, "tts": 0, "llm": 0},
        }


async def test_global_disable(monkeypatch):
    monkeypatch.setenv("REPSENSE_VOICE", "off")
    async with client() as api:
        status = (await api.get("/api/voice")).json()
        assert status["mode"] == "mock" and not status["enabled"] and status["settings"] is None
        assert (await api.post(TTS, json=BODY | {"mode": "mock"})).status_code == 503
        assert (await api.get("/api/health")).status_code == 200


async def test_live_voice_needs_separate_enablement(monkeypatch):
    monkeypatch.setenv("REPSENSE_MODE", "live")
    monkeypatch.setenv("SARVAM_API_KEY", FAKE)
    monkeypatch.delenv("REPSENSE_VOICE")
    async with client() as api:
        assert (await api.get("/api/voice")).json()["enabled"] is False
        assert (await api.post(STT, headers=HEADERS, content=CLIP)).status_code == 503
    monkeypatch.setenv("REPSENSE_VOICE", "on")
    monkeypatch.setenv("REPSENSE_TTS_MODEL", "bulbul:v4-flash")
    monkeypatch.setenv("REPSENSE_TTS_SPEAKER", "shubh_enhi_ads")
    async with client() as api:
        status = await api.get("/api/voice")
        assert status.json()["mode"] == "live" and status.json()["enabled"]
        assert FAKE not in status.text
        assert (await api.post(TTS, json=BODY | {"mode": "mock"})).status_code == 409


async def test_maximum_clip_and_failed_stt_do_not_retry():
    handler = Mock(side_effect=httpx.ReadTimeout(FAKE))
    async with client(handler) as api:
        invalid = await api.post(STT, content=CLIP, headers=HEADERS | {"X-RepSense-Language": "xx"})
        assert invalid.status_code == 422
        result = await api.post(STT, content=wav(bytes(MAX_CLIP - 44)), headers=HEADERS)
        assert result.status_code == 504 and FAKE not in result.text
    handler.assert_called_once()
