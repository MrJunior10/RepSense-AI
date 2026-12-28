"""Fixed original English lessons only. No user-supplied audio or locations."""

import asyncio
import hashlib
import io
import json
import re
import wave
from enum import StrEnum
from pathlib import Path
from typing import Literal
from urllib.parse import parse_qs, urlsplit

from pydantic import BaseModel, ConfigDict

from .sheets import check

HASHES = {
    "heel": "5a605b5b65751298106b4b001f0b93b1f21e7843deac66caa872d7c367ae14f8",
    "press": "d7d9a06a9480b433aa6b710e5aedd4a0d6fbad26915e5e79feb89da872b674e4",
    "roll": "318c7b40a2e326975891bc34f2557fae55ab5bfba6e68af24f53d5774cf06b2e",
}
MEDIA = Path(__file__).resolve().parents[1] / "academy"
PINS = Path(__file__).with_name("academy_sources.json")
BULBUL = "bulbul-v3-shubh"
ORIGINAL = {"edition": "zira"}
BASE = "/dubbing/jobs"
AZURE = re.compile(r"[a-z0-9]{3,24}\.blob\.core\.windows\.net")


class Failure(StrEnum):
    AUTH = "authentication"
    ACCESS = "access"
    BILLING = "billing"
    LIMIT = "provider_limit"
    HTTP = "provider_http"
    REJECTED = "request_rejected"
    PROVIDER = "provider_failure"
    CONTRACT = "invalid_response"
    CLONING = "cloning_unconfirmed"
    UNCONFIGURED = "storage_unconfigured"
    HOST = "storage_host"
    URL = "signed_url"
    STORAGE = "storage_http"
    JOB = "job_failed"
    DELETED = "job_deleted"
    PARTIAL = "partial_failure"
    EXPORT = "export_failed"
    STALE = "stale_export"
    MEDIA = "invalid_audio"
    NETWORK = "transport"
    TIMEOUT = "timeout"
    INTERNAL = "local_failure"


class DubError(ValueError):
    """An allowlisted category, never an exception message or a provider body."""

    def __init__(self, reason: Failure, status: int | None = None):
        super().__init__(reason.value)
        self.reason = reason
        self.status = status


class Dub(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lesson: Literal["heel", "press", "roll"]
    target: Literal["hi-IN", "ta-IN"]


def pcm(raw, seconds=30):
    check(
        44 <= len(raw) <= 5_000_000
        and raw[:4] == b"RIFF"
        and int.from_bytes(raw[4:8], "little") == len(raw) - 8
    )
    with wave.open(io.BytesIO(raw)) as src:
        frames = src.getnframes()
        rate = src.getframerate()
        check(
            src.getnchannels() in (1, 2)
            and src.getsampwidth() == 2
            and 8000 <= rate <= 48000
            and rate <= frames <= rate * seconds
        )
        sound = src.readframes(frames)
        check(len(sound) == frames * src.getnchannels() * 2 and any(sound))
        # Strip auxiliary chunks from untrusted exports.
        output = io.BytesIO()
        with wave.open(output, "wb") as dst:
            dst.setparams(src.getparams())
            dst.writeframes(sound)
        return output.getvalue()


def verified_source(folder, hashes, lesson):
    check(lesson in HASHES)
    with (folder / (lesson + ".wav")).open("rb") as f:
        raw = f.read(500001)
    check(len(raw) <= 500000 and hashlib.sha256(raw).hexdigest() == hashes[lesson])
    return pcm(raw, 8)


def mock_preview_only() -> bool:
    # A clean checkout lacks the entire private edition. A partial or broken
    # installation is an error, never an invitation to substitute other media.
    try:
        return not (MEDIA / BULBUL).exists() and json.loads(PINS.read_bytes())["edition"] == BULBUL
    except (OSError, ValueError, TypeError, KeyError):
        return False


def source(lesson):
    # A single atomic pin change selects the whole edition. No media-directory
    # discovery, arbitrary paths, or fallback to Zira on a broken Bulbul set.
    pins = json.loads(PINS.read_bytes())
    if pins == ORIGINAL:
        return verified_source(MEDIA, HASHES, lesson)
    check(pins["edition"] == BULBUL)
    hashes = pins["sha256"]
    check(hashes.keys() == HASHES.keys())
    check(all(re.fullmatch("[0-9a-f]{64}", value) for value in hashes.values()))
    return verified_source(MEDIA / BULBUL, hashes, lesson)


def signed(url, jid, host, upload=False):
    try:
        return _signed(url, jid, host, upload)
    except DubError:
        raise
    except (ValueError, TypeError):
        raise DubError(Failure.URL) from None


def _signed(url, jid, host, upload):
    check(
        isinstance(url, str)
        and len(url) <= 4096
        and re.fullmatch(r"[\x21-\x7e]+", url)
        and "\\" not in url
        and "#" not in url
    )
    u = urlsplit(url)
    check(
        u.scheme == "https"
        and re.fullmatch(r"/[a-zA-Z0-9_./-]+", u.path)
        and ".." not in u.path
        and "//" not in u.path
    )
    sig = parse_qs(u.query, max_num_fields=40, keep_blank_values=True).get("sig", [])
    check(len(sig) == 1 and sig[0].strip())
    if u.netloc == "api.sarvam.ai":
        check(
            u.path == f"/dubbing/uploads/{jid}"
            if upload
            else u.path.startswith("/dubbing/") and jid in u.path.split("/")
        )
    else:
        if not AZURE.fullmatch(u.netloc):
            raise DubError(Failure.HOST)
        if not host:
            raise DubError(Failure.UNCONFIGURED)
        if u.netloc != host:
            raise DubError(Failure.HOST)
    return url


def result(body, jid=None):
    if body.get("status") in ("failed", "error"):
        raise DubError(Failure.PROVIDER)
    check(body["status"] == "success")
    data = body["data"]
    check(isinstance(data, dict) and (not jid or data.get("job_id", jid) == jid))
    return data


async def render(job, gateway, selection, audio, interval):
    if not gateway:
        for state in ("uploading", "processing", "exporting"):
            job.state = state
            await asyncio.sleep(interval)
        return audio
    target = selection.target
    options = {
        "src_lang": "en-IN",
        "target_langs": [target],
        "export_options": ["audio"],
        "voice_cloning": False,
        "voice_id": "ishita",
        "num_speakers": 1,
        "editor_flow": False,
    }
    job.stage = "create"
    created = result(await gateway.request("POST", BASE, json=options))
    jid = created["job_id"]
    check(re.fullmatch("[a-zA-Z0-9_-]{1,96}", jid) and created["processing_started"] is False)
    if created.get("voice_cloning") is not False:
        raise DubError(Failure.CLONING)
    job.stage = "upload_link"
    upload = signed(created["upload_url"], jid, gateway.host, True)
    job.stage = "upload"
    await gateway.request(
        "PUT",
        upload,
        storage=True,
        content=audio,
        headers={"Content-Type": "audio/wav", "x-ms-blob-type": "BlockBlob"},
    )
    base = f"{BASE}/{jid}"
    job.stage = "start"
    started = result(await gateway.request("POST", base + "/start"), jid)
    if started.get("status") == "failed":
        raise DubError(Failure.JOB)
    check(started["status"] in ("processing", "queued", "in_progress", "completed"))
    job.stage = "progress"
    job.state = "processing"
    for _ in range(36):
        await asyncio.sleep(interval)
        if job.state == "processing":
            info = result(await gateway.request("GET", base + "/live-status"), jid)
            check(info["job_id"] == jid)
            # A created job can still report not_started. Only observe it within
            # the existing poll budget. Never repeat the upload or start call.
            if info["status"] in ("not_started", "queued", "in_progress"):
                continue
            if info["status"] == "deleted":
                raise DubError(Failure.DELETED)
            if info["status"] == "failed":
                raise DubError(Failure.JOB)
            if info["status"] == "partial_failure":
                raise DubError(Failure.PARTIAL)
            check(info["status"] == "completed")
            job.stage = "exports"
            job.state = "exporting"
        exports = result(await gateway.request("GET", base + "/export-status?limit=10"), jid)[
            "exports"
        ]
        check(isinstance(exports, list) and len(exports) <= 10)
        for item in exports:
            if item["target_language"] != target or item["export_type"] != "audio":
                continue
            if item["status"] in ("queued", "pending", "in_progress"):
                continue
            if item["status"] == "failed":
                raise DubError(Failure.EXPORT)
            check(item["status"] == "completed")
            if item.get("is_stale") is True:
                raise DubError(Failure.STALE)
            check(item["is_stale"] is False)
            job.stage = "download_link"
            url = signed(item["download_url"], jid, gateway.host)
            job.stage = "download"
            raw = await gateway.request("GET", url, storage=True, limit=5_000_000)
            job.stage = "audio"
            try:
                return pcm(raw)
            except (ValueError, wave.Error, EOFError):
                raise DubError(Failure.MEDIA) from None
    raise TimeoutError
