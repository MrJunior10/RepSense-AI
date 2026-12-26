import asyncio
import io
import json
import struct
import wave
import zlib

import httpx
import pytest
from pydantic import SecretStr

from app.academy import pcm, signed
from app.jobs import Gateway, Jobs
from app.main import RateLimit, create_app
from app.mock import MockCoach
from app.sarvam import SarvamCoach
from app.sheets import example, fixture, preview, validate_sheet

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


async def test_real_contract_offline(lesson):
    calls = []

    async def handle(req):
        path = req.url.path
        calls.append(path)
        if req.url.query.startswith(b"sig="):
            assert not {"api-subscription-key", "authorization", "cookie"}.intersection(req.headers)
            if req.method == "PUT":
                assert req.content == lesson and req.headers["x-ms-blob-type"] == "BlockBlob"
                return httpx.Response(201)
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
            data = dict(job_id=JOB, processing_started=False, voice_cloning=False, upload_url=URL)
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
                        download_url=f"https://{HOST}/out.wav?sig=demo",
                    )
                ]
            )
        return httpx.Response(200, json={"status": "success", "data": data})

    jobs, c = client(handle)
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
