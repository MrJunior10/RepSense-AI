"""Fixed original English lessons only. No user-supplied audio or locations."""

import asyncio
import hashlib
import io
import json
import math
import re
import struct
import sys
import wave
from array import array
from datetime import UTC, datetime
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
STUDIO_S3 = "saas-prod-studio-app.s3.amazonaws.com"
S3_FIELDS = {
    "X-Amz-Algorithm",
    "X-Amz-Credential",
    "X-Amz-Date",
    "X-Amz-Expires",
    "X-Amz-SignedHeaders",
    "X-Amz-Security-Token",
    "X-Amz-Signature",
}
S3_GET_FIELDS = {"response-content-disposition"}


def storage_host_allowed(host: str) -> bool:
    return host == STUDIO_S3 or AZURE.fullmatch(host) is not None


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
    LENGTH = "signed_length"
    SCHEME = "signed_scheme"
    PATH = "signed_path"
    QUERY = "signed_query"
    NO_SIG = "signed_missing_sig"
    DUPLICATE_SIG = "signed_duplicate_sig"
    EMPTY_SIG = "signed_empty_sig"
    JOB_PATH = "signed_job_path"
    S3_QUERY = "signed_s3"
    S3_TIME = "signed_s3_time"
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


def export_pcm(raw):
    """Validate an untrusted WAV export, then emit only canonical 16-bit PCM."""
    if not 44 <= len(raw) <= 5_000_000 or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        raise DubError(Failure.MEDIA)
    size = int.from_bytes(raw[4:8], "little")
    if size != len(raw) - 8:
        raise DubError(Failure.MEDIA)
    pos = 12
    fmt = data = None
    for _ in range(128):
        if pos == len(raw):
            break
        if pos + 8 > len(raw):
            raise DubError(Failure.MEDIA)
        name, n = struct.unpack_from("<4sI", raw, pos)
        pos += 8
        if pos + n > len(raw):
            raise DubError(Failure.MEDIA)
        if name == b"fmt ":
            if fmt is not None or n < 16:
                raise DubError(Failure.MEDIA)
            fmt = struct.unpack_from("<HHIIHH", raw, pos)
            if fmt[0] == 0xFFFE:  # WAVE_FORMAT_EXTENSIBLE describes the codec in its GUID.
                if n != 40:
                    raise DubError(Failure.MEDIA)
                extra, valid_bits, mask, subtype = struct.unpack_from("<HHI16s", raw, pos + 16)
                if (
                    extra != 22
                    or subtype != bytes.fromhex("0100000000001000800000aa00389b71")
                    or not 0 < valid_bits <= fmt[5]
                    or (mask and mask.bit_count() != fmt[1])
                ):
                    raise DubError(Failure.MEDIA)
                # Use the container width for alignment and the same integer PCM conversion.
                fmt = (1, *fmt[1:])
        elif name == b"data":
            if data is not None or fmt is None:
                raise DubError(Failure.MEDIA)
            data = memoryview(raw)[pos : pos + n]
        pos += n + n % 2
    if pos != len(raw) or fmt is None or data is None:
        raise DubError(Failure.MEDIA)
    codec, channels, rate, byte_rate, align, bits = fmt
    if (
        (codec, bits) not in ((1, 16), (1, 24), (1, 32), (3, 32))
        or channels not in (1, 2)
        or not 8000 <= rate <= 48000
        or align != channels * (bits // 8)
        or byte_rate != rate * align
        or len(data) % align
        or not byte_rate <= len(data) <= 30 * byte_rate
    ):
        raise DubError(Failure.MEDIA)
    if bits == 16:
        return pcm(raw)
    samples = array("h")
    if codec == 3:
        for (value,) in struct.iter_unpack("<f", data):
            if not math.isfinite(value):
                raise DubError(Failure.MEDIA)
            samples.append(round(max(-1.0, min(1.0, value)) * 32767))
    else:
        width = bits // 8
        for end in range(width, len(data) + 1, width):
            samples.append(int.from_bytes(data[end - 2 : end], "little", signed=True))
    if sys.byteorder != "little":
        samples.byteswap()
    output = io.BytesIO()
    with wave.open(output, "wb") as dst:
        dst.setparams((channels, 2, rate, 0, "NONE", "not compressed"))
        dst.writeframes(samples.tobytes())
    return pcm(output.getvalue())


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
    # Report only the failing rule. Never retain a signed link or any of its fields.
    if isinstance(url, str) and len(url) > 4096:
        raise DubError(Failure.LENGTH)
    check(
        isinstance(url, str)
        and re.fullmatch(r"[\x21-\x7e]+", url)
        and "\\" not in url
        and "#" not in url
    )
    u = urlsplit(url)
    if u.scheme != "https":
        raise DubError(Failure.SCHEME)
    if u.netloc != "api.sarvam.ai":
        if not storage_host_allowed(u.netloc):
            raise DubError(Failure.HOST)
        if not host:
            raise DubError(Failure.UNCONFIGURED)
        if u.netloc != host:
            raise DubError(Failure.HOST)
    check_signed_path(u, jid, upload)
    check_signed_query(u, upload=upload)
    return url


def check_signed_path(u, jid, upload):
    if not re.fullmatch(r"/[a-zA-Z0-9_./-]+", u.path) or ".." in u.path or "//" in u.path:
        raise DubError(Failure.PATH)
    if u.netloc == STUDIO_S3:
        parts = u.path.split("/")[1:]
        if "." in parts or not all(parts):
            raise DubError(Failure.PATH)
        if upload:
            if len(parts) != 6 or parts[2] != jid or parts[-2:] != ["source", f"{jid}.mp4"]:
                raise DubError(Failure.JOB_PATH)
        elif jid not in parts[:-1] or "source" in parts:
            raise DubError(Failure.JOB_PATH)
    elif u.netloc == "api.sarvam.ai":
        bound = (
            u.path == f"/dubbing/uploads/{jid}"
            if upload
            else u.path.startswith("/dubbing/") and jid in u.path.split("/")
        )
        if not bound:
            raise DubError(Failure.JOB_PATH)


def check_signed_query(u, *, upload=True):
    if u.netloc == STUDIO_S3:
        check_s3_query(u.query, upload=upload)
        return
    try:
        sig = parse_qs(u.query, max_num_fields=40, keep_blank_values=True).get("sig", [])
    except ValueError:
        raise DubError(Failure.QUERY) from None
    if not sig:
        raise DubError(Failure.NO_SIG)
    if len(sig) != 1:
        raise DubError(Failure.DUPLICATE_SIG)
    if not sig[0].strip():
        raise DubError(Failure.EMPTY_SIG)


def check_s3_query(query, *, upload=True):
    # Check the shape locally. S3 verifies the signature on the original, unchanged URL.
    allowed = S3_FIELDS if upload else S3_FIELDS | S3_GET_FIELDS
    required = S3_FIELDS
    try:
        fields = parse_qs(
            query,
            max_num_fields=len(allowed),
            keep_blank_values=True,
            strict_parsing=True,
            errors="strict",
        )
        if (
            not required <= fields.keys() <= allowed
            or any(field.partition("=")[0] not in allowed for field in query.split("&"))
            or any(
                len(v) != 1 or not v[0].strip() or not v[0].isprintable() for v in fields.values()
            )
            or any(not re.fullmatch(r"[!-~]+", fields[k][0]) for k in S3_FIELDS & fields.keys())
            or re.search(r"%(?![0-9a-fA-F]{2})", query)
        ):
            raise DubError(Failure.S3_QUERY)
        params = {key: values[0] for key, values in fields.items()}
        # GetObject can sign response overrides. Never copy them into local headers.
        if not upload and params["X-Amz-SignedHeaders"] != "host":
            raise DubError(Failure.S3_QUERY)
        stamp = params["X-Amz-Date"]
        ttl = params["X-Amz-Expires"]
        if (
            params["X-Amz-Algorithm"] != "AWS4-HMAC-SHA256"
            or not re.fullmatch(r"[a-f0-9]{64}", params["X-Amz-Signature"])
            or not re.fullmatch(r"[0-9]{8}T[0-9]{6}Z", stamp)
            or not re.fullmatch(
                rf"[A-Za-z0-9]+/{stamp[:8]}/[a-z0-9-]+/s3/aws4_request",
                params["X-Amz-Credential"],
            )
            or params["X-Amz-SignedHeaders"] not in ("host", "content-type;host")
            or not re.fullmatch(r"[1-9][0-9]{0,5}", ttl)
            or int(ttl) > 604800
        ):
            raise DubError(Failure.S3_QUERY)
        issued = datetime.strptime(stamp, "%Y%m%dT%H%M%SZ").replace(tzinfo=UTC)
        age = (datetime.now(UTC) - issued).total_seconds()
        if not -900 <= age < int(ttl):
            raise DubError(Failure.S3_TIME)
    except DubError:
        raise
    except ValueError:
        raise DubError(Failure.S3_QUERY) from None


def result(body, jid=None):
    if body.get("status") in ("failed", "error"):
        raise DubError(Failure.PROVIDER)
    check(body["status"] == "success")
    data = body["data"]
    check(isinstance(data, dict) and (not jid or data.get("job_id", jid) == jid))
    return data


async def create_dub(gateway, target):
    """Create one unstarted job. No media transfer or follow-up requests."""
    options = {
        "src_lang": "en-IN",
        "target_langs": [target],
        "export_options": ["audio"],
        "voice_cloning": False,
        "voice_id": "ishita",
        "num_speakers": 1,
        "editor_flow": False,
    }
    created = result(await gateway.request("POST", BASE, json=options))
    jid = created["job_id"]
    check(re.fullmatch("[a-zA-Z0-9_-]{1,96}", jid) and created["processing_started"] is False)
    if created.get("voice_cloning") is not False:
        raise DubError(Failure.CLONING)
    return jid, created["upload_url"]


async def render(job, gateway, selection, audio, interval):
    if not gateway:
        for state in ("uploading", "processing", "exporting"):
            job.state = state
            await asyncio.sleep(interval)
        return audio
    target = selection.target
    job.stage = "create"
    jid, link = await create_dub(gateway, target)
    job.stage = "upload_link"
    upload = signed(link, jid, gateway.host, True)
    job.stage = "upload"
    headers = {"Content-Type": "audio/wav"}
    if urlsplit(upload).netloc != STUDIO_S3:
        headers["x-ms-blob-type"] = "BlockBlob"
    await gateway.request(
        "PUT",
        upload,
        storage=True,
        content=audio,
        headers=headers,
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
                return export_pcm(raw)
            except (ValueError, wave.Error, EOFError):
                raise DubError(Failure.MEDIA) from None
    raise TimeoutError
