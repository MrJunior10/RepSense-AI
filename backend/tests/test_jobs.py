import asyncio
import io
import json
import struct
import wave
import zlib
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

import httpx
import pytest
from pydantic import SecretStr

from app.academy import STUDIO_S3, DubError, export_pcm, pcm, signed
from app.jobs import Gateway, Jobs
from app.main import RateLimit, create_app
from app.mock import MockCoach
from app.sarvam import SarvamCoach
from app.sheets import example, fixture, preview, validate_sheet
from recover_dub import recover

pytestmark = pytest.mark.anyio
TOKEN = "b" * 64
DOC = {"content-type": "application/pdf"}
DUB = {"lesson": "heel", "target": "hi-IN"}
JOB = "dub_123"
URL = f"https://api.sarvam.ai/dubbing/uploads/{JOB}?sig=synthetic"
HOST = "studio123.blob.core.windows.net"


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def lesson(monkeypatch):
    out = io.BytesIO()
    with wave.open(out, "wb") as f:
        f.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        f.writeframes(b"\x04\x00" * 24000)
    sample = out.getvalue()
    monkeypatch.setattr("app.jobs.source", lambda k: sample)
    return sample


def client(handler=None, interval=0, deadline=3):
    mode = "live" if handler else "mock"
    k = SecretStr("fake-test")
    transport = httpx.MockTransport(handler) if handler else None
    coach = SarvamCoach(k, transport=transport) if handler else MockCoach()
    gateway = Gateway(k, transport, HOST)
    limits = {kind: RateLimit(4, 1 if handler else None) for kind in ("dub", "sheet")}
    jobs = Jobs(
        mode, limits, dict(sheet=gateway, dub=gateway) if handler else {}, interval, deadline
    )
    headers = {"x-repsense-job": TOKEN, "x-repsense-confirm": "yes", "x-repsense-mode": mode}
    api = create_app(coach, jobs=jobs)
    return jobs, httpx.AsyncClient(
        transport=httpx.ASGITransport(app=api), headers=headers, base_url="http://localhost"
    )


def png():
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 2, 8, 0, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(b"\x00" * 6))
        + chunk(b"IEND", b"")
    )


async def test_upload():
    jobs, c = client()
    async with c:
        f = (await c.get("/api/import/example")).content
        assert f == fixture()
        for data, status in [
            (b"a" * 900001, 413),
            (b"%PDF-1.4", 422),
            (f.replace(b"/Count 1", b"/Count 2"), 422),
            (f.replace(b"/Font", b"/JS  "), 422),
            (png(), 422),
        ]:
            assert (await c.post("/api/import", content=data, headers=DOC)).status_code == status
        assert (
            await c.post("/api/import", content=f, headers={**DOC, "x-repsense-confirm": "no"})
        ).status_code == 409
        assert not jobs.active
        for content, mime in [(png(), "image/png"), (f, "application/pdf")]:
            assert (
                await c.post("/api/import", content=content, headers={"content-type": mime})
            ).status_code == 202
            await jobs.active[TOKEN].task
            assert (await c.get("/api/jobs/status")).json()["rows"][2]["uncertain"] == ["rest"]
            assert (
                await c.get("/api/jobs/status", headers={"x-repsense-job": "a" * 64})
            ).status_code == 404
            await c.delete("/api/jobs")
            assert not jobs.active
        with pytest.raises(ValueError):
            validate_sheet(png()[:-1], "image/png")


async def test_untrusted_rows():
    body = example("demo")
    body["result"]["rows"][0].update(
        day="No",
        exercise="Dance",
        sets=True,
        reps=3000,
        note="<script>",
        equipment="band",
        minutes=13,
    )
    row = preview(body, "demo")[0]
    assert row["exercise"] == row["day"] == row["note"] == row["equipment"] == ""
    assert row["minutes"] is row["sets"] is row["reps"] is None
    assert "exercise" in row["uncertain"]
    body["result"]["rows"] *= 5
    with pytest.raises(ValueError):
        preview(body, "demo")


def s3_link(upload=True, *, age=0, **changes):
    stamp = (datetime.now(UTC) - timedelta(seconds=age)).strftime("%Y%m%dT%H%M%SZ")
    fields = {
        "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
        "X-Amz-Credential": f"TESTONLY/{stamp[:8]}/ap-south-1/s3/aws4_request",
        "X-Amz-Date": stamp,
        "X-Amz-Expires": "600",
        "X-Amz-SignedHeaders": "host",
        "X-Amz-Security-Token": "synthetic+/=",
        "X-Amz-Signature": "a" * 64,
    }
    fields.update(changes)
    path = f"source/{JOB}.mp4" if upload else "outputs/hi-IN.wav"
    return f"https://{STUDIO_S3}/a/b/{JOB}/c/{path}?{urlencode(fields)}"


async def test_s3_uses_only_the_pinned_job_and_signed_fields():
    url = s3_link()
    assert signed(url, JOB, STUDIO_S3, True) == url
    assert signed(s3_link(False), JOB, STUDIO_S3)
    with pytest.raises(DubError, match="storage_unconfigured"):
        signed(url, JOB, "", True)
    with pytest.raises(DubError, match="storage_host"):
        signed(url, JOB, HOST, True)
    with pytest.raises(DubError, match="signed_job_path"):
        signed(url, JOB, STUDIO_S3, False)
    for bad in (
        url.replace(STUDIO_S3, "other.s3.amazonaws.com"),
        url.replace(STUDIO_S3, STUDIO_S3 + ".invalid"),
        url.replace(STUDIO_S3, STUDIO_S3 + "@127.0.0.1"),
        url.replace(STUDIO_S3, STUDIO_S3 + ":443"),
        url.replace("https:", "http:"),
        url.replace("/a/", "/./"),
        url.replace("/b/", "/%2e%2e/"),
        url.replace(JOB, "other", 1),
        url.replace(f"{JOB}.mp4", "other.mp4"),
        url.replace("/source/", "/out/"),
        url.replace("X-Amz-Signature", "sig"),
        url + "&X-Amz-Signature=duplicate",
        url.split("?")[0] + "?sig=synthetic",
        s3_link(age=901),
        s3_link(age=-1800),
        s3_link(**{"X-Amz-Expires": "604801"}),
        s3_link(**{"X-Amz-SignedHeaders": "authorization;host"}),
        s3_link(**{"X-Amz-Signature": "invalid"}),
        s3_link(**{"X-Amz-Security-Token": ""}),
        s3_link(**{"X-Amz-Algorithm": "other"}),
        s3_link(**{"X-Amz-Credential": "other"}),
    ):
        with pytest.raises(DubError):
            signed(bad, JOB, STUDIO_S3, True)


@pytest.mark.parametrize(
    "case", ["ok", "wrong_job", "other_bucket", "stale", "redirect", "duplicate"]
)
async def test_existing_export_recovery_only(case, lesson, caplog, capsys):
    url = s3_link(False, **{"response-content-disposition": 'attachment; filename="private.wav"'})
    if case == "wrong_job":
        url = url.replace(JOB, "other")
    if case == "other_bucket":
        url = url.replace(STUDIO_S3, "other.s3.amazonaws.com")
    if case == "duplicate":
        url += "&X-Amz-Signature=" + "b" * 64
    calls, reports = [], []

    def handle(req):
        calls.append(req.method)
        assert req.method == "GET"
        if len(calls) == 1:
            assert req.url.host == "api.sarvam.ai"
            assert req.url.path == f"/dubbing/jobs/{JOB}/export-status"
            assert req.headers["api-subscription-key"] == "fake-test"
            item = dict(
                target_language="hi-IN",
                export_type="audio",
                status="completed",
                is_stale=case == "stale",
                download_url=url,
            )
            return httpx.Response(
                200, json={"status": "success", "data": {"job_id": JOB, "exports": [item]}}
            )
        assert str(req.url) == url and req.url.host == STUDIO_S3
        assert not {"api-subscription-key", "cookie", "authorization"}.intersection(req.headers)
        if case == "redirect":
            return httpx.Response(302, headers={"Location": "https://other.invalid/"})
        return httpx.Response(200, content=lesson)

    gateway = Gateway(SecretStr("fake-test"), httpx.MockTransport(handle))
    if case == "redirect":
        with pytest.raises(DubError, match="storage_http"):
            await recover(gateway, JOB, reports.append)
    else:
        audio = await recover(gateway, JOB, reports.append)
        assert audio == (lesson if case == "ok" else None)
    assert calls == ["GET"] * (2 if case in ("ok", "redirect") else 1)
    if case == "ok":
        assert reports[0]["additional_vs_upload"] == ["response-content-disposition"]
        assert not reports[0]["validation_failures"]
    output = json.dumps(reports) + caplog.text + capsys.readouterr().out
    for value in (JOB, "private.wav", "fake-test", "synthetic", "a" * 64, "https://"):
        assert value not in output


async def test_get_only_overrides():
    override = {"response-content-disposition": 'attachment; filename="example 1.wav"'}
    link = s3_link(False, **override)
    assert signed(link, JOB, STUDIO_S3) == link
    with pytest.raises(DubError):
        signed(s3_link(**override), JOB, STUDIO_S3, True)
    with pytest.raises(DubError):
        signed(link + "&response-content-disposition=duplicate", JOB, STUDIO_S3)
    for name, value in [
        ("response-content-type", "audio/wav"),
        ("x-id", "PutObject"),
        ("response-content-disposition", "x\r\nbad"),
        ("extra", "x"),
    ]:
        with pytest.raises(DubError):
            signed(s3_link(False, **{name: value}), JOB, STUDIO_S3)


@pytest.mark.parametrize("codec,bits", [(1, 24), (1, 32), (3, 32)])
async def test_recovered_wav_is_canonical_and_bounded(codec, bits):
    frame = (
        struct.pack("<f", 0.25) if codec == 3 else (1 << (bits - 3)).to_bytes(bits // 8, "little")
    )
    payload = frame * 16000
    fmt = struct.pack("<HHIIHH", codec, 1, 16000, 16000 * len(frame), len(frame), bits)
    body = (
        b"WAVEfmt "
        + struct.pack("<I", len(fmt))
        + fmt
        + b"data"
        + struct.pack("<I", len(payload))
        + payload
    )
    wav = b"RIFF" + struct.pack("<I", len(body)) + body
    out = export_pcm(wav)
    assert pcm(out) == out and len(out) == 32044
    with pytest.raises(DubError):
        export_pcm(wav[:-1])
    if codec == 3:
        with pytest.raises(DubError):
            export_pcm(wav[:-4] + struct.pack("<f", float("nan")))


@pytest.mark.parametrize("s3", [False, True])
async def test_real_contract_offline(lesson, s3, caplog):
    calls = []
    upload = s3_link() if s3 else URL
    download = s3_link(False) if s3 else f"https://{HOST}/out.wav?sig=demo"

    async def handle(req):
        path = req.url.path
        calls.append(path)
        if str(req.url) in (upload, download):
            assert not {"api-subscription-key", "authorization", "cookie"}.intersection(req.headers)
            if req.method == "PUT":
                assert str(req.url) == upload and req.content == lesson
                assert req.headers["content-type"] == "audio/wav"
                assert req.headers.get("x-ms-blob-type") == (None if s3 else "BlockBlob")
                return httpx.Response(201)
            assert str(req.url) == download and req.method == "GET"
            return httpx.Response(200, content=lesson)
        assert req.headers["api-subscription-key"] == "fake-test"
        if path.endswith("/extract"):
            assert (
                b'name="schema"' in req.content
                and b"plan.pdf" in req.content
                and fixture() in req.content
            )
            return httpx.Response(202, json={"job_id": "sheet1", "status": "pending"})
        if path.endswith("/status"):
            return httpx.Response(200, json={"job_id": "sheet1", "status": "completed"})
        if path.endswith("/results"):
            return httpx.Response(200, json=example("sheet1"))
        if path.endswith("/jobs"):
            assert json.loads(req.content) == dict(
                src_lang="en-IN",
                target_langs=["hi-IN"],
                voice_cloning=False,
                num_speakers=1,
                voice_id="ishita",
                editor_flow=False,
                export_options=["audio"],
            )
            data = dict(
                job_id=JOB, processing_started=False, voice_cloning=False, upload_url=upload
            )
        elif path.endswith("/start"):
            data = dict(job_id=JOB, status="processing")
        elif path.endswith("/live-status"):
            data = dict(job_id=JOB, status="completed")
        else:
            assert path.endswith("/export-status")
            data = dict(
                exports=[
                    dict(
                        target_language="hi-IN",
                        export_type="audio",
                        is_stale=False,
                        status="completed",
                        download_url=download,
                    )
                ]
            )
        return httpx.Response(200, json={"status": "success", "data": data})

    jobs, c = client(handle)
    if s3:
        jobs.gateways["dub"].host = STUDIO_S3
        assert jobs.dub_readiness() == "pinned"
    async with c:
        for path, args in [
            ("/api/import", dict(content=fixture(), headers=DOC)),
            ("/api/academy/dub", dict(json=DUB)),
        ]:
            assert (await c.post(path, **args)).status_code == 202
            await jobs.active[TOKEN].task
            status = await c.get("/api/jobs/status")
            assert status.json()["state"] == "completed", calls
            assert JOB not in status.text and "sig=" not in status.text
            assert "X-Amz" not in status.text + caplog.text
            if path.endswith("dub"):
                assert (await c.get("/api/jobs/audio")).content == lesson
            await c.delete("/api/jobs")
            assert (await c.post(path, **args)).status_code == 429
        assert len(calls) == 9


@pytest.mark.parametrize(
    "bad",
    [
        "http://api.sarvam.ai",
        "https://api.sarvam.ai@127.0.0.1",
        "https://api.sarvam.ai:123",
        "https://api.sarvam.ai.bad",
        "https://other.blob.core.windows.net",
        "https://[::1]",
    ],
)
async def test_destination(bad):
    with pytest.raises(ValueError):
        signed(URL.replace("https://api.sarvam.ai", bad), JOB, HOST, True)


@pytest.mark.parametrize(
    ("link", "reason"),
    [
        (URL + "#private", "signed_url"),
        (URL + "x" * 4096, "signed_length"),
        (URL.replace("https:", "http:"), "signed_scheme"),
        (URL.replace(JOB, "%2e%2e"), "signed_path"),
        (URL.replace(JOB, "other"), "signed_job_path"),
        (URL + "&x=1" * 40, "signed_query"),
        (URL.replace("sig=", "token="), "signed_missing_sig"),
        (URL + "&sig=private", "signed_duplicate_sig"),
        (URL.replace("synthetic", "%20"), "signed_empty_sig"),
        (URL.replace("api.sarvam.ai", "127.0.0.1").split("?")[0], "storage_host"),
    ],
)
async def test_link_diagnostic_is_only_a_rule(link, reason):
    with pytest.raises(DubError) as exc:
        signed(link, JOB, HOST, True)
    assert str(exc.value) == reason


async def test_exact_account_and_unmodified_signature():
    link = f"https://{HOST}/container/source.mp4?sp=w&sig=a%2Bb%2Fc%3D"
    assert signed(link, JOB, HOST, True) == link
    with pytest.raises(DubError, match="storage_unconfigured"):
        signed(link, JOB, "", True)
    with pytest.raises(DubError, match="storage_host"):
        signed(link, JOB, "other.blob.core.windows.net", True)


async def test_mock_audio_cancel_expire(lesson):
    jobs, c = client(interval=1)
    async with c:
        for body in [dict(DUB, target="xx"), dict(DUB, lesson="../private"), dict(DUB, url=URL)]:
            assert (await c.post("/api/academy/dub", json=body)).status_code == 422
        assert (await c.post("/api/academy/dub", json=DUB)).status_code == 202
        assert (await c.post("/api/academy/dub", json=DUB)).status_code == 409
        task = jobs.active[TOKEN].task
        await c.delete("/api/jobs")
        await asyncio.sleep(0)
        assert task.cancelled()
        jobs.interval = 0
        await c.post("/api/academy/dub", json=DUB)
        await jobs.active[TOKEN].task
        assert (await c.get("/api/jobs/audio")).content == lesson
        jobs.expire(TOKEN, jobs.active[TOKEN].task)
        assert (await c.get("/api/jobs/audio")).status_code == 404
        with pytest.raises(ValueError):
            pcm(lesson[:-10])


@pytest.mark.parametrize("case", ["large", "redirect", "cloning", "timeout", "poll"])
async def test_failure_stops(case, lesson):
    count = 0

    async def handler(req):
        nonlocal count
        count += 1
        if case == "poll":
            return httpx.Response(200, json=dict(job_id="id", status="running"))
        if case == "timeout":
            await asyncio.sleep(2)
        if case == "large":
            return httpx.Response(200, content=b" " * 130000)
        if case == "redirect":
            return httpx.Response(307, headers={"location": URL})
        return httpx.Response(
            200,
            json={
                "status": "success",
                "data": dict(
                    job_id=JOB, voice_cloning=True, processing_started=False, upload_url=URL
                ),
            },
        )

    jobs, c = client(handler, deadline=0.1 if case == "timeout" else 4)
    async with c:
        if case == "poll":
            await c.post("/api/import", headers=DOC, content=fixture())
        else:
            await c.post("/api/academy/dub", json=DUB)
        await jobs.active[TOKEN].task
        assert jobs.active[TOKEN].state == ("timeout" if case in ("poll", "timeout") else "failed")
        assert count == (37 if case == "poll" else 1)


@pytest.mark.parametrize(
    ("case", "stage", "reason", "status"),
    [
        ("unauthorized", "create", "authentication", 401),
        ("access", "create", "access", 403),
        ("billing", "create", "billing", 402),
        ("quota", "create", "provider_limit", 429),
        ("contract", "create", "request_rejected", 422),
        ("unavailable", "create", "provider_failure", 502),
        ("malformed", "create", "invalid_response", None),
        ("cloning", "create", "cloning_unconfirmed", None),
        ("wronghost", "upload_link", "storage_host", None),
        ("unconfigured", "upload_link", "storage_unconfigured", None),
        ("signature", "upload_link", "signed_missing_sig", None),
        ("storage", "upload", "storage_http", 403),
        ("start", "start", "invalid_response", None),
        ("timeout", "progress", "timeout", None),
        ("failed", "progress", "job_failed", None),
        ("deleted", "progress", "job_deleted", None),
        ("not_started", None, None, None),
        ("partial_failure", "progress", "partial_failure", None),
        ("badexport", "exports", "export_failed", None),
        ("stale", "exports", "stale_export", None),
        ("download", "download_link", "storage_host", None),
        ("audio", "audio", "invalid_audio", None),
        ("success", None, None, None),
    ],
)
async def test_wall_pushup_diagnostic_boundaries(case, stage, reason, status, lesson, caplog):
    calls = []
    progress = exports = 0
    private = "private-content"

    def handle(req):
        nonlocal progress, exports
        path = req.url.path
        calls.append((req.method, path))
        if "sig" in req.url.params:
            assert "api-subscription-key" not in req.headers
            if req.method == "PUT":
                assert req.content == lesson
                assert req.headers["x-ms-blob-type"] == "BlockBlob"
                return httpx.Response(403 if case == "storage" else 201, content=private.encode())
            return httpx.Response(200, content=b"bad" if case == "audio" else lesson)
        assert req.headers["api-subscription-key"] == "fake-test"
        if path == "/dubbing/jobs":
            if stage == "create" and status:
                return httpx.Response(status, json={"error": private, "url": URL})
            if case == "malformed":
                return httpx.Response(200, content=private.encode())
            url = URL
            if case in ("wronghost", "unconfigured"):
                url = URL.replace("api.sarvam.ai", "other.blob.core.windows.net")
            if case == "signature":
                url = URL.split("?")[0]
            data = dict(job_id=JOB, upload_url=url, processing_started=False)
            if case != "cloning":
                data["voice_cloning"] = False
        elif path.endswith("/start"):
            data = dict(job_id=JOB, status="invalid" if case == "start" else "processing")
        elif path.endswith("/live-status"):
            progress += 1
            if case == "timeout":
                raise httpx.ReadTimeout(private)
            if case in ("failed", "partial_failure", "deleted"):
                state = case
            elif case == "not_started":
                state = ("not_started", "queued", "in_progress", "completed")[progress - 1]
            else:
                state = "in_progress" if progress == 1 else "completed"
            data = dict(job_id=JOB, status=state, error_message=private)
        else:
            assert path.endswith("/export-status")
            exports += 1
            url = f"https://api.sarvam.ai/dubbing/exports/{JOB}/hi-IN/audio?sig=private"
            if case == "download":
                url = url.replace("api.sarvam.ai", "untrusted.example")
            state = (
                "failed" if case == "badexport" else ("pending" if exports == 1 else "completed")
            )
            data = dict(
                exports=[
                    dict(
                        target_language="hi-IN",
                        export_type="audio",
                        status=state,
                        is_stale=case == "stale",
                        download_url=url,
                    )
                ]
            )
        return httpx.Response(200, json=dict(status="success", data=data, message=private))

    jobs, c = client(handle)
    if case == "unconfigured":
        jobs.gateways["dub"].host = ""
    async with c:
        path = "/api/academy/dub"
        body = {"lesson": "press", "target": "hi-IN"}
        assert (await c.post(path, json=body)).status_code == 202
        await jobs.active[TOKEN].task
        result = await c.get("/api/jobs/status")
        assert result.headers["cache-control"] == "no-store"
        public = result.text + caplog.text
        for secret in (private, "sig=", "fake-test", "blob.core", JOB, "untrusted.example"):
            assert secret not in public
        media = await c.get("/api/jobs/audio")
        if case in ("success", "not_started"):
            assert result.json()["state"] == "completed"
            assert "diagnostic" not in result.json()
            assert media.content == lesson and exports == 2
            assert progress == (4 if case == "not_started" else 2)
        else:
            assert result.json()["diagnostic"] == {"stage": stage, "code": reason, "http": status}
            assert media.status_code == 404
        assert (await c.delete("/api/jobs")).status_code == 204
        assert (await c.post(path, json=body)).status_code == 429
        assert calls.count(("POST", "/dubbing/jobs")) == 1
        assert calls.count(("POST", f"/dubbing/jobs/{JOB}/start")) <= 1
        if case in ("deleted", "not_started"):
            assert calls.count(("POST", f"/dubbing/jobs/{JOB}/start")) == 1
            assert sum(method == "PUT" for method, _ in calls) == 1
        if case == "deleted":
            assert progress == 1 and exports == 0
        if stage in ("create", "upload_link"):
            assert len(calls) == 1
        if stage == "download_link":
            assert not any("exports/" in path for _, path in calls)


async def test_local_dub_readiness_no_network_and_no_host_disclosure(lesson):
    calls = []

    def unexpected(req):
        calls.append(req)
        raise AssertionError

    jobs, c = client(unexpected)
    async with c:
        for host, label in [(HOST, "pinned"), ("", "sarvam-only"), ("host.invalid", "invalid")]:
            jobs.gateways["dub"].host = host
            health = await c.get("/api/health")
            assert health.headers["x-repsense-dubbing"] == label
            if host:
                assert host not in str(health.headers) + health.text
        assert (await c.post("/api/academy/dub", json=DUB)).status_code == 403
        assert jobs.limits["dub"].total == 0
        assert not calls


async def test_configured_dub_quota_across_languages(monkeypatch, lesson):
    monkeypatch.setenv("REPSENSE_MODE", "live")
    monkeypatch.setenv("REPSENSE_DUBBING", "on")
    monkeypatch.setenv("REPSENSE_DUB_STORAGE_HOST", STUDIO_S3)
    monkeypatch.setenv("REPSENSE_DUB_MAX_JOBS", "2")
    monkeypatch.setenv("REPSENSE_VOICE", "off")
    monkeypatch.setattr("app.main._live_key", lambda: SecretStr("fake-test"))
    app = create_app()
    jobs = app.state.jobs
    assert jobs.limits["sheet"].ceiling == 1
    assert jobs.limits["dub"].per_minute == 4
    calls = []
    resume = asyncio.Event()

    async def handle(req):
        calls.append(json.loads(req.content)["target_langs"])
        await resume.wait()
        return httpx.Response(403)

    jobs.gateways["dub"].transport = httpx.MockTransport(handle)
    headers = {"x-repsense-mode": "live", "x-repsense-job": TOKEN}
    path = "/api/academy/dub"
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://localhost", headers=headers
    ) as c:
        assert (await c.post(path, json=DUB)).status_code == 409
        c.headers["x-repsense-confirm"] = "yes"
        assert (await c.post(path, json=DUB)).status_code == 202
        second = {"x-repsense-job": "c" * 64}
        tamil = dict(DUB, target="ta-IN")
        assert (await c.post(path, json=tamil, headers=second)).status_code == 409
        resume.set()
        await jobs.active[TOKEN].task
        assert jobs.dub_readiness() == "pinned"
        assert (await c.post(path, json=tamil, headers=second)).status_code == 202
        await jobs.active["c" * 64].task
        assert jobs.dub_readiness() == "used"
        await c.delete("/api/jobs")
        assert (await c.post(path, json=DUB)).status_code == 429
        assert calls == [["hi-IN"], ["ta-IN"]]
