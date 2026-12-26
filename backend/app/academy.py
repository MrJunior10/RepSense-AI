"""Fixed original English lessons only. No user-supplied audio or locations."""

import asyncio
import hashlib
import io
import re
import wave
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
BASE = "/dubbing/jobs"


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


def source(lesson):
    check(lesson in HASHES)
    with (Path(__file__).resolve().parents[1] / "academy" / (lesson + ".wav")).open("rb") as f:
        raw = f.read(500001)
    check(len(raw) <= 500000 and hashlib.sha256(raw).hexdigest() == HASHES[lesson])
    return pcm(raw, 8)


def signed(url, jid, host, upload=False):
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
    sig = parse_qs(u.query, max_num_fields=40).get("sig", [])
    check(len(sig) == 1 and sig[0].strip())
    if u.netloc == "api.sarvam.ai":
        check(
            u.path == f"/dubbing/uploads/{jid}"
            if upload
            else u.path.startswith("/dubbing/") and jid in u.path.split("/")
        )
    else:
        check(
            host
            and re.fullmatch(r"[a-z0-9]{3,24}\.blob\.core\.windows\.net", host)
            and u.netloc == host
        )
    return url


def result(body, jid=None):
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
    created = result(await gateway.request("POST", BASE, json=options))
    jid = created["job_id"]
    check(
        re.fullmatch("[a-zA-Z0-9_-]{1,96}", jid)
        and created["voice_cloning"] is False
        and created["processing_started"] is False
    )
    upload = signed(created["upload_url"], jid, gateway.host, True)
    await gateway.request(
        "PUT",
        upload,
        storage=True,
        content=audio,
        headers={"Content-Type": "audio/wav", "x-ms-blob-type": "BlockBlob"},
    )
    base = f"{BASE}/{jid}"
    started = result(await gateway.request("POST", base + "/start"), jid)
    check(started["status"] in ("processing", "queued", "in_progress"))
    job.state = "processing"
    for _ in range(36):
        await asyncio.sleep(interval)
        if job.state == "processing":
            info = result(await gateway.request("GET", base + "/live-status"), jid)
            check(info["job_id"] == jid)
            if info["status"] in ("queued", "in_progress"):
                continue
            check(info["status"] == "completed")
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
            check(item["status"] == "completed" and item["is_stale"] is False)
            url = signed(item["download_url"], jid, gateway.host)
            return pcm(await gateway.request("GET", url, storage=True, limit=5_000_000))
    raise TimeoutError
