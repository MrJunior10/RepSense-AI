import asyncio
import json
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

import diagnose_dub as cli
from app.academy import DubError
from app.jobs import Gateway

JOB = "dub_private"
KEY = "synthetic-test-key"


@pytest.mark.parametrize("case", ["created", "redirect", "error", "timeout", "started"])
def test_one_create_only(case, caplog, capsys):
    calls = []

    def send(request):
        calls.append((request.method, str(request.url)))
        assert request.headers["api-subscription-key"] == KEY
        assert json.loads(request.content) == {
            "src_lang": "en-IN",
            "target_langs": ["hi-IN"],
            "export_options": ["audio"],
            "voice_cloning": False,
            "voice_id": "ishita",
            "num_speakers": 1,
            "editor_flow": False,
        }
        if case == "timeout":
            raise httpx.ReadTimeout("private")
        if case == "redirect":
            return httpx.Response(307, headers={"Location": "https://other.invalid/private"})
        if case == "error":
            return httpx.Response(400, text="private")
        data = {
            "job_id": JOB,
            "processing_started": case == "started",
            "voice_cloning": False,
            "upload_url": f"https://example123.blob.core.windows.net/private/{JOB}/a%20b.mp4?sp=w&sig=private%2B&se=private",
        }
        return httpx.Response(200, json={"status": "success", "data": data})

    gateway = Gateway(SecretStr(KEY), httpx.MockTransport(send))
    if case == "created":
        assert asyncio.run(cli.diagnose(gateway)) == {
            "hostname": "example123.blob.core.windows.net",
            "scheme": "https",
            "path_structure": "/{segment}/{job}/{segment}{encoded}.mp4",
            "query_names": ["sp", "sig", "se"],
            "validation_failures": ["storage_unconfigured", "signed_path"],
        }
    else:
        with pytest.raises((DubError, httpx.ReadTimeout, ValueError)):
            asyncio.run(cli.diagnose(gateway))
    assert calls == [("POST", "https://api.sarvam.ai/dubbing/jobs")]
    assert not capsys.readouterr().out
    assert "private" not in caplog.text and KEY not in caplog.text


def test_metadata_hides_query_values_and_untrusted_fields():
    base = f"https://api.sarvam.ai/dubbing/uploads/{JOB}"
    link = base + "?sig=private&X-Amz-Credential=private&private=private#private"
    report = cli.metadata(link, JOB)
    assert report["query_names"] == ["sig", "X-Amz-Credential", "{other}"]
    assert report["validation_failures"] == ["signed_url"]
    assert "private" not in json.dumps(report)
    assert cli.metadata(base + "?sig=private", JOB)["validation_failures"] == []
    assert cli.metadata(base + "?token=private", JOB)["validation_failures"] == [
        "signed_missing_sig"
    ]


def test_cli_requires_explicit_consent_before_prompting_for_key(monkeypatch):
    tty = SimpleNamespace(isatty=lambda: True)
    monkeypatch.setattr(
        cli,
        "sys",
        SimpleNamespace(
            argv=["diagnose_dub.py", "--create-only"], stdin=tty, stdout=tty, stderr=tty
        ),
    )
    monkeypatch.setattr(cli.logging, "disable", lambda level: None)
    monkeypatch.setattr("builtins.input", lambda prompt: "NO")
    monkeypatch.setattr(cli.getpass, "getpass", lambda prompt: pytest.fail("unexpected prompt"))
    assert cli.main() == 2
