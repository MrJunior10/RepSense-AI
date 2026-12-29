"""In-memory, single-worker jobs. Capabilities stay out of routes and provider calls."""

import asyncio
import json
import re
import uuid
import zlib
from dataclasses import dataclass
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import SecretStr

from .academy import Dub, DubError, Failure, mock_preview_only, render, source, storage_host_allowed
from .sheets import EXTRACT, check, example, fixture, preview, validate_sheet
from .voice import MockVoice, SpeechRequest

API = "https://api.sarvam.ai"
DOC = "/doc-ai/v1/job"
type Kind = Literal["sheet", "dub"]


@dataclass
class Job:
    kind: Kind
    state: str = "queued"
    rows: list | None = None
    audio: bytes | None = None
    task: asyncio.Task | None = None
    stage: str = "source"
    failure: Failure | None = None
    upstream_status: int | None = None


class Gateway:
    def __init__(self, key: SecretStr, transport=None, host=""):
        self.host = host
        self.key = key
        self.transport = transport

    async def request(self, method, path, *, storage=False, limit=128_000, **kwargs):
        headers = kwargs.pop("headers", {})
        if not storage:
            headers["api-subscription-key"] = self.key.get_secret_value()
        # Never carry cookies or authentication between requests.
        # Direct transport avoids the client's URL access log (including signed queries).
        async with self.transport or httpx.AsyncHTTPTransport(
            trust_env=False, retries=0
        ) as transport:
            request = httpx.Request(
                method,
                path if storage else API + path,
                headers={**headers, "accept-encoding": "identity"},
                extensions={"timeout": httpx.Timeout(20, connect=5).as_dict()},
                **kwargs,
            )
            await request.aread()
            r = await transport.handle_async_request(request)
            try:
                status = r.status_code
                if not 200 <= status < 300:
                    reason = (
                        Failure.STORAGE
                        if storage
                        else {
                            401: Failure.AUTH,
                            402: Failure.BILLING,
                            403: Failure.ACCESS,
                            429: Failure.LIMIT,
                            400: Failure.REJECTED,
                            422: Failure.REJECTED,
                        }.get(status, Failure.PROVIDER if status >= 500 else Failure.HTTP)
                    )
                    raise DubError(reason, status if 300 <= status <= 599 else None)
                check(r.headers.get("content-encoding", "identity") == "identity")
                buf = bytearray()
                async for chunk in r.aiter_bytes():
                    check(len(buf) + len(chunk) <= limit)
                    buf.extend(chunk)
                if storage:
                    return bytes(buf)
                body = json.loads(buf)
                check(isinstance(body, dict))
                return body
            finally:
                await r.aclose()

    async def submit(self, data, mime):
        name = "plan.pdf" if mime == "application/pdf" else "plan.png"
        info = await self.request(
            "POST",
            DOC + "/extract",
            files={"file": (name, data, mime)},
            data=EXTRACT,
            headers={"Idempotency-Key": str(uuid.uuid4())},
        )
        jid = info["job_id"]
        check(
            re.fullmatch("[A-Za-z0-9_-]{1,96}", jid)
            and info["status"] in ("pending", "running", "completed")
        )
        return jid

    async def sheet_result(self, jid):
        base = f"{DOC}/{jid}"
        result = await self.request("GET", base + "/status")
        check(result["job_id"] == jid)
        if result["status"] in ("running", "pending"):
            return None
        check(result["status"] == "completed")
        return preview(await self.request("GET", base + "/results"), jid)


class Jobs:
    def __init__(self, mode, limits, gateways, interval=None, deadline=180):
        self.mode = mode
        self.limits = limits
        self.gateways = gateways
        self.active: dict[str | tuple[str, str], Job] = {}
        self.interval = interval if interval is not None else (5 if mode == "live" else 0.4)
        self.deadline = deadline

    def dub_readiness(self):
        # Only local configuration. No DNS, upstream requests or host disclosure.
        gateway = self.gateways.get("dub")
        if not gateway:
            return "off"
        limit = self.limits["dub"]
        if limit.ceiling is not None and limit.total >= limit.ceiling:
            return "used"
        if not gateway.host:
            return "sarvam-only"
        return "pinned" if storage_host_allowed(gateway.host) else "invalid"

    def discard(self, key):
        job = self.active.pop(key, None)
        if job and job.task and not job.task.done():
            job.task.cancel()

    def start(self, req, kind: Kind, payload):
        key = capability(req)
        if (
            req.headers.get("x-repsense-mode") != self.mode
            or req.headers.get("x-repsense-confirm") != "yes"
        ):
            raise HTTPException(409, "Confirm the current processing mode.")
        if self.mode == "live" and kind not in self.gateways:
            raise HTTPException(403, "Feature disabled.")
        if self.mode == "live" and kind == "dub" and self.dub_readiness() == "invalid":
            raise HTTPException(403, "Invalid storage configuration.")
        if key in self.active or any(
            j.kind == kind and j.task and not j.task.done() for j in self.active.values()
        ):
            raise HTTPException(409, "Job already submitted.")
        if len(self.active) >= 12:
            raise HTTPException(429, "Discard previous jobs.")
        self.limits[kind].acquire()
        job = Job(kind)
        self.active[key] = job
        job.task = asyncio.create_task(self.run(job, payload))
        req.state.accepted_task = job.task
        asyncio.get_running_loop().call_later(self.deadline + 300, self.expire, key, job.task)
        return {"state": "queued"}

    def expire(self, key, task):
        if key in self.active and self.active[key].task is task:
            self.discard(key)

    async def run(self, job, payload):
        try:
            async with asyncio.timeout(self.deadline):
                gateway = self.gateways.get(job.kind) if self.mode == "live" else None
                job.state = "uploading"
                if job.kind == "sheet":
                    jid = await gateway.submit(*payload) if gateway else "example"
                    del payload
                    job.state = "processing"
                    for _ in range(36):
                        await asyncio.sleep(self.interval)
                        rows = (
                            await gateway.sheet_result(jid)
                            if gateway
                            else preview(example(jid), jid)
                        )
                        if rows is not None:
                            job.rows = rows
                            break
                    else:
                        raise TimeoutError
                else:
                    job.audio = await render(job, gateway, *payload, self.interval)
                job.state = "completed"
        except (TimeoutError, httpx.TimeoutException):
            job.failure = Failure.TIMEOUT
            job.state = "timeout"
        except DubError as exc:
            job.failure = exc.reason
            job.upstream_status = exc.status
            job.state = "failed"
        except httpx.TransportError:
            job.failure = Failure.NETWORK
            job.state = "failed"
        except (ValueError, KeyError, TypeError, RecursionError):
            job.failure = Failure.CONTRACT
            job.state = "failed"
        except Exception:
            job.failure = Failure.INTERNAL
            job.state = "failed"


def capability(req: Request):
    key = req.headers.get("x-repsense-job", "")
    if not re.fullmatch("[a-f0-9]{64}", key):
        raise HTTPException(404, "Job unavailable.")
    owner = getattr(req.state, "owner", None)
    return (owner, key) if owner else key


def register_jobs(api: FastAPI, jobs: Jobs, *, tone_only=False, lessons=None):
    @api.get("/api/import/example")
    async def sample():
        return Response(
            fixture(),
            media_type="application/pdf",
            headers={"Content-Disposition": "attachment; filename=fictional-week.pdf"},
        )

    @api.post("/api/import", status_code=202)
    async def submit_sheet(req: Request):
        data = await req.body()
        mime = req.headers.get("content-type", "")
        try:
            validate_sheet(data, mime)
        except (ValueError, zlib.error):
            raise HTTPException(422, "Unsupported sheet.") from None
        return jobs.start(req, "sheet", (data, mime))

    def current(req):
        job = jobs.active.get(capability(req))
        if not job:
            raise HTTPException(404, "Job unavailable.")
        return job

    @api.get("/api/jobs/status")
    async def status(req: Request):
        job = current(req)
        result = {"kind": job.kind, "mode": jobs.mode, "state": job.state, "rows": job.rows}
        if job.kind == "dub" and job.failure is not None:
            result["diagnostic"] = {
                "stage": job.stage,
                "code": job.failure.value,
                "http": job.upstream_status,
            }
        return result

    async def lesson_audio(name):
        if tone_only:
            return await MockVoice().synthesize(
                SpeechRequest(mode="mock", language="en", text="Test tone")
            )
        try:
            return lessons[name] if lessons is not None else source(name)
        except FileNotFoundError:
            if jobs.mode != "mock" or not mock_preview_only():
                raise
            return await MockVoice().synthesize(
                SpeechRequest(mode="mock", language="en", text="Test tone")
            )

    @api.get("/api/academy/source/{lesson}")
    async def narration(lesson: Literal["heel", "press", "roll"]):
        try:
            return Response(
                await lesson_audio(lesson),
                media_type="audio/wav",
                headers={"Cache-Control": "no-store"},
            )
        except Exception:
            raise HTTPException(503, "Tutorial unavailable.") from None

    @api.post("/api/academy/dub", status_code=202)
    async def dub(req: Request, body: Dub):
        try:
            audio = await lesson_audio(body.lesson)
        except Exception:
            raise HTTPException(503, "Tutorial unavailable.") from None
        return jobs.start(req, "dub", (body, audio))

    @api.get("/api/jobs/audio")
    async def output(req: Request):
        job = current(req)
        if job.state != "completed" or not job.audio:
            raise HTTPException(404, "Audio unavailable.")
        return Response(
            job.audio, media_type="audio/wav", headers={"X-Content-Type-Options": "nosniff"}
        )

    @api.delete("/api/jobs", status_code=204)
    async def cancel(req: Request):
        jobs.discard(capability(req))
        return Response(status_code=204)
