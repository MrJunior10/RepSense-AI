import asyncio
import base64
import json
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

import generate_academy as author
from app import academy
from app.main import create_app
from app.mock import MockCoach
from app.voice import RATE, SarvamVoice, VoiceError, wav

FAKE = "synthetic-authoring-secret"


def sample(n=1, frames=RATE):
    return wav(bytes([n, 4, n, 251]) * (frames // 2))


@pytest.fixture
def workspace(tmp_path, monkeypatch):
    # No tests write real Academy files or use a network-capable transport.
    def deny(*args, **kwargs):
        raise AssertionError("Network forbidden")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", deny)
    folder = tmp_path / "academy"
    folder.mkdir()
    pins = tmp_path / "academy_sources.json"
    pins.write_text(json.dumps(academy.ORIGINAL), encoding="utf8")
    monkeypatch.setattr(academy, "MEDIA", folder)
    monkeypatch.setattr(academy, "PINS", pins)
    original = {}
    for i, name in enumerate(author.SCRIPTS):
        data = sample(10 + i)
        (folder / f"{name}.wav").write_bytes(data)
        original[name] = author.digest(data)
    monkeypatch.setattr(academy, "HASHES", original)
    scripts = tmp_path / "tutorials.json"
    scripts.write_bytes(author.TUTORIALS.read_bytes())
    monkeypatch.setattr(author, "TUTORIALS", scripts)
    return folder / academy.BULBUL


def provider(handle):
    return SarvamVoice(SecretStr(FAKE), author.SETTINGS, transport=httpx.MockTransport(handle))


def response(raw):
    return httpx.Response(200, json={"audios": [base64.b64encode(raw).decode()]})


def test_exact_contract_three_requests_and_atomic_academy_selection(workspace, capsys, caplog):
    sent = []
    tutorials = json.loads(author.TUTORIALS.read_bytes())

    def handle(req):
        assert str(req.url) == "https://api.sarvam.ai/text-to-speech"
        assert req.method == "POST" and req.headers["api-subscription-key"] == FAKE
        assert "authorization" not in req.headers
        assert json.loads(academy.PINS.read_bytes()) == academy.ORIGINAL
        name = list(author.SCRIPTS)[len(sent)]
        assert json.loads(req.content) == dict(
            text=tutorials[name]["script"],
            language_code="en-IN",
            model="bulbul:v3",
            speaker="shubh",
            speech_sample_rate=16000,
            output_audio_codec="wav",
        )
        sent.append(name)
        return response(sample(len(sent)))

    service = provider(handle)
    asyncio.run(author.generate(service))
    with pytest.raises(author.StopBatch):
        asyncio.run(author.generate(service))
    assert sent == ["press", "heel", "roll"]
    pins = json.loads(academy.PINS.read_bytes())
    assert pins["edition"] == academy.BULBUL
    from package_academy import mounted

    for name in sent:
        (workspace / f"{name}.wav.b64").write_bytes(
            base64.b64encode((workspace / f"{name}.wav").read_bytes())
        )
    assert mounted(workspace) == {name: academy.source(name) for name in sent}
    (workspace / "press.wav.b64").write_bytes(base64.b64encode(sample(9)))
    with pytest.raises(ValueError):
        mounted(workspace)
    backup = workspace / "originals"
    assert (backup / "tutorials.json").read_bytes() == author.TUTORIALS.read_bytes()
    assert json.loads((backup / academy.PINS.name).read_bytes()) == academy.ORIGINAL
    with TestClient(create_app(MockCoach()), base_url="http://localhost") as client:
        for i, name in enumerate(sent, start=1):
            file = f"{name}.wav"
            assert (
                (backup / file).read_bytes() == (academy.MEDIA / file).read_bytes() == sample(i + 9)
            )
            assert pins["sha256"][name] == author.digest(sample(i))
            result = client.get("/api/academy/source/" + name)
            assert result.status_code == 200 and result.headers["content-type"] == "audio/wav"
            assert result.content == sample(i)
        (workspace / "press.wav").write_bytes(sample(31))
        assert client.get("/api/academy/source/press").status_code == 503
    output = capsys.readouterr().out + caplog.text
    assert FAKE not in output and tutorials["press"]["script"] not in output


@pytest.mark.parametrize(
    "failure", ["redirect", "timeout", "invalid", "duplicate", "quiet", "long"]
)
def test_partial_batch_stops_and_cannot_be_replayed(workspace, failure):
    calls = []

    def handle(req):
        calls.append(req.url.path)
        if len(calls) == 1:
            return response(sample())
        if failure == "redirect":
            return httpx.Response(307, headers={"location": "https://invalid.example/"})
        if failure == "timeout":
            raise httpx.ReadTimeout("sensitive")
        if failure == "invalid":
            return response(b"bad")
        if failure == "duplicate":
            return response(sample())
        if failure == "quiet":
            return response(wav(bytes(RATE * 2)))
        return response(sample(3, 9 * RATE))

    service = provider(handle)
    with pytest.raises((author.StopBatch, VoiceError, ValueError)):
        asyncio.run(author.generate(service))
    assert (workspace / "press.wav").read_bytes() == sample()
    assert json.loads(academy.PINS.read_bytes()) == academy.ORIGINAL
    assert academy.source("press") == sample(10)
    with pytest.raises(author.StopBatch):
        asyncio.run(author.generate(service))
    assert calls == ["/text-to-speech"] * 2


@pytest.mark.parametrize("change", ["script", "original", "pins"])
def test_preflight_refuses_changes_before_spending(workspace, change):
    if change == "script":
        data = json.loads(author.TUTORIALS.read_bytes())
        data["press"]["script"] = "unexpected"
        author.TUTORIALS.write_text(json.dumps(data))
    elif change == "original":
        (academy.MEDIA / "heel.wav").write_bytes(sample(42))
    else:
        academy.PINS.write_text("{}")
    with pytest.raises((author.StopBatch, ValueError)):
        author.preflight()
    assert not workspace.exists()


def test_rejects_provenance_loss(workspace):
    data = sample()
    payload = data[8:] + b"LIST" + (4).to_bytes(4, "little") + b"INFO"
    tagged = b"RIFF" + len(payload).to_bytes(4, "little") + payload
    with pytest.raises(author.StopBatch, match="Noncanonical"):
        asyncio.run(author.generate(provider(lambda req: response(tagged))))
    assert (workspace / "press.wav").read_bytes() == tagged
    assert json.loads(academy.PINS.read_bytes()) == academy.ORIGINAL


def test_noninteractive_entry_cannot_prompt_or_send(workspace, monkeypatch):
    monkeypatch.setattr(sys, "argv", ["generate_academy.py", "--generate"])
    monkeypatch.setattr(sys.stdin, "isatty", lambda: False)
    monkeypatch.setattr(author.getpass, "getpass", lambda *_: pytest.fail("Unexpected prompt"))
    assert author.main() == 2
    assert not workspace.exists()


def test_confirmation_and_hidden_input_fail_closed(workspace, monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["generate_academy.py", "--generate"])
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        monkeypatch.setattr(stream, "isatty", lambda: True)
    monkeypatch.setattr(author.logging, "disable", lambda *_: None)
    monkeypatch.setattr(author.os, "environ", {})
    monkeypatch.setattr("builtins.input", lambda *_: "cancel")
    monkeypatch.setattr(author.getpass, "getpass", lambda *_: pytest.fail("Unexpected prompt"))
    assert author.main() == 2
    monkeypatch.setattr("builtins.input", lambda *_: "GENERATE")

    def unsafe_prompt(*args):
        author.warnings.warn("unsafe", author.getpass.GetPassWarning, stacklevel=1)
        pytest.fail("An echoing prompt must not read input")

    monkeypatch.setattr(author.getpass, "getpass", unsafe_prompt)
    assert author.main() == 1
    assert not workspace.exists()
    assert "unsafe" not in capsys.readouterr().out


def test_manifest_write_failure_preserves_active_audio(workspace, monkeypatch):
    def fail(*args):
        raise OSError

    monkeypatch.setattr(Path, "replace", fail)
    parts = iter([sample(1), sample(2), sample(3)])
    with pytest.raises(OSError):
        asyncio.run(author.generate(provider(lambda req: response(next(parts)))))
    assert json.loads(academy.PINS.read_bytes()) == academy.ORIGINAL
    assert academy.source("press") == sample(10)
    assert (workspace / "validated.json").is_file()
