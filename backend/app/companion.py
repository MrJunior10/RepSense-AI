"""Private, loopback-only bridge using the pinned Samvaad SDK message protocol."""

import asyncio
import base64
import json
import logging
import os
import re
import secrets
import time
from dataclasses import dataclass
from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import httpx
from fastapi import FastAPI, HTTPException, Request, WebSocket
from pydantic import BaseModel, ConfigDict, SecretStr
from websockets.asyncio.client import connect

from .coach_policy import blocked

SECONDS = 45
ORIGINS = {"http://127.0.0.1:5173", "http://127.0.0.1:4173"}
RUNTIME = "https://apps.sarvam.ai/api/app-runtime"
ID = re.compile(r"[a-zA-Z0-9_-]{1,96}")
HOST = re.compile(r"[a-z0-9][a-z0-9-]{0,61}\.sarvam\.ai")


class DirectSocket(connect):
    # websockets follows handshake redirects by default. Never resend signed URLs.
    def process_redirect(self, exc):
        return exc


class Consent(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["live"]
    confirmed: bool
    language: Literal["English", "Hindi"]


@dataclass(frozen=True)
class Settings:
    org: str
    workspace: str
    app: str
    version: int
    host: str

    @classmethod
    def configured(cls):
        ids = [os.getenv("REPSENSE_AGENT_" + k, "") for k in ("ORG", "WORKSPACE", "APP")]
        version = os.getenv("REPSENSE_AGENT_VERSION", "")
        host = os.getenv("REPSENSE_AGENT_WS_HOST", "")
        if (
            all(ID.fullmatch(v) for v in ids)
            and re.fullmatch(r"[1-9][0-9]{0,6}", version)
            and HOST.fullmatch(host)
            and os.getenv("REPSENSE_AGENT_POLICY") == f"fitness-v1:{version}"
        ):
            return cls(*ids, int(version), host)
        return None


class Samvaad:
    def __init__(self, settings: Settings, key: SecretStr, transport=None, dial=DirectSocket):
        self.settings = settings
        self.key = key
        self.transport = transport
        self.dial = dial

    async def signed(self, user):
        s = self.settings
        url = f"{RUNTIME}/orgs/{s.org}/workspaces/{s.workspace}/apps/{s.app}/url"
        async with httpx.AsyncClient(
            transport=self.transport, trust_env=False, follow_redirects=False, timeout=5
        ) as client:
            async with client.stream(
                "GET",
                url,
                params={"version": s.version, "interaction_type": "call"},
                headers={"X-API-Key": self.key.get_secret_value(), "accept-encoding": "identity"},
            ) as r:
                if (
                    r.status_code != 200
                    or r.headers.get("content-encoding", "identity") != "identity"
                ):
                    raise ValueError
                data = bytearray()
                async for block in r.aiter_bytes():
                    if len(data) + len(block) > 16384:
                        raise ValueError
                    data.extend(block)
        raw = json.loads(data)["url"]
        if (
            not isinstance(raw, str)
            or not re.fullmatch(r"[\x21-\x7e]{1,8192}", raw)
            or "\\" in raw
            or "#" in raw
            or self.key.get_secret_value() in raw
        ):
            raise ValueError
        u = urlsplit(raw)
        if (
            u.scheme != "wss"
            or u.netloc != s.host
            or not u.query
            or not u.path.startswith("/")
            or ".." in u.path
        ):
            raise ValueError
        params = dict(parse_qsl(u.query, max_num_fields=32))
        if not params:
            raise ValueError
        params.update(
            user_identifier=user,
            user_identifier_type="custom",
            sample_rate="16000",
            interaction_type="call",
        )
        return urlunsplit(u._replace(query=urlencode(params)))

    async def call(self, ws, lang, frames):
        # SDK 1.1.1 wire models with our restricted transport. No transcript callback,
        # environment proxies, device interface, reconnects or SDK debug logging.
        import sarvam_conv_ai_sdk as sdk
        from sarvam_conv_ai_sdk.messages.types import UserIdentifierType

        s = self.settings
        ident = secrets.token_hex(16)
        config = sdk.InteractionConfig(
            org_id=s.org,
            workspace_id=s.workspace,
            app_id=s.app,
            version=s.version,
            user_identifier_type=UserIdentifierType.CUSTOM,
            user_identifier=ident,
            interaction_type=sdk.InteractionType.CALL,
            sample_rate=16000,
            initial_language_name=lang,
        )
        url = await self.signed(ident)
        quiet = logging.Logger("repsense.private", level=logging.CRITICAL + 1)
        async with self.dial(
            url,
            proxy=None,
            logger=quiet,
            open_timeout=5,
            close_timeout=1,
            max_size=131072,
            max_queue=8,
            compression=None,
        ) as remote:
            await remote.send(
                sdk.ClientInteractionStartMsg.create_message_from_config(config).model_dump_json()
            )

            async def send_audio():
                while True:
                    frame = await frames.get()
                    msg = sdk.ClientAudioChunkMsg(
                        audio_base64=base64.b64encode(frame).decode("ascii"),
                        format=sdk.AudioEncoding.LINEAR16,
                        sample_rate=16000,
                        timestamp=time.time(),
                    )
                    await remote.send(msg.model_dump_json())

            async def listen():
                sent = 0
                ready = False
                started = time.monotonic()
                while True:
                    async with asyncio.timeout(
                        10 if ready else max(0, 7 - (time.monotonic() - started))
                    ):
                        data = json.loads(await remote.recv())
                    kind = sdk.ServerMsgType(data["type"])
                    if kind == sdk.ServerMsgType.INTERACTION_END:
                        await ws.send_text("ended")
                        return
                    if kind == sdk.ServerMsgType.PING:
                        ping = sdk.ServerPingMsg.model_validate(data)
                        await remote.send(
                            sdk.ClientPongMsg(
                                event_id=ping.event_id, timestamp=time.time()
                            ).model_dump_json()
                        )
                    elif kind == sdk.ServerMsgType.INTERACTION_CONNECTED and not ready:
                        ready = True
                        await ws.send_text("listening")
                    elif kind == sdk.ServerMsgType.USER_INTERRUPT:
                        await ws.send_text("interrupt")
                    elif kind == sdk.ServerMsgType.TRANSCRIPTION:
                        # Best effort only. A transcript can arrive after audio.
                        transcript = sdk.ServerTranscriptMsg.model_validate(data)
                        if len(transcript.content) > 4000 or blocked(transcript.content):
                            await ws.send_text("interrupt")
                            raise ValueError
                    elif kind == sdk.ServerMsgType.TOOL_CALL:
                        raise ValueError
                    elif kind == sdk.ServerMsgType.AUDIO_CHUNK:
                        if not ready:
                            raise ValueError
                        audio = sdk.ServerAudioChunkMsg.model_validate(data)
                        if (
                            audio.status == sdk.MsgStatus.FAILED
                            or audio.sample_rate not in (16000, None)
                            or audio.format != sdk.AudioEncoding.LINEAR16
                        ):
                            raise ValueError
                        chunk = base64.b64decode(audio.audio_base64, validate=True)
                        sent += len(chunk)
                        if len(chunk) % 2 or len(chunk) > 96000 or sent > SECONDS * 32000:
                            raise ValueError
                        if chunk:
                            await ws.send_bytes(chunk)

            await first_finished(listen(), send_audio())


async def first_finished(*routines):
    tasks = [asyncio.create_task(r) for r in routines]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


async def capture(ws, frames):
    started = time.monotonic()
    count = 0
    while True:
        raw = await ws.receive_bytes()
        count += 1
        if (
            len(raw) != 1280
            or count > 25 * (time.monotonic() - started) + 8
            or count > SECONDS * 25
        ):
            raise ValueError
        frames.put_nowait(raw)


def register_companion(api: FastAPI, provider: Samvaad | None, limit, hosted_host=None):
    origins = {"https://" + hosted_host} if hosted_host else ORIGINS
    pending = None
    used = False

    @api.post("/api/companion/session")
    async def authorize(req: Request, body: Consent):
        nonlocal pending
        origin = req.headers.get("origin")
        if not provider:
            raise HTTPException(503, "Voice companion unavailable.")
        if (
            not body.confirmed
            or origin not in origins
            or req.headers.get("x-repsense-start") != "conversation"
        ):
            raise HTTPException(403, "Confirm microphone streaming.")
        if used or (pending and pending[2] > time.monotonic()):
            raise HTTPException(429, "Session limit reached.")
        limit.acquire()
        ticket = secrets.token_hex(32)
        pending = (
            ticket,
            origin,
            time.monotonic() + 20,
            body.language,
            getattr(req.state, "owner", None),
        )
        return {"ticket": ticket, "seconds": SECONDS}

    @api.websocket("/api/companion/stream")
    async def stream(ws: WebSocket):
        nonlocal pending, used
        origin = ws.headers.get("origin")
        if not provider or origin not in origins or ws.url.query or not pending or used:
            await ws.close(code=1008)
            return
        await ws.accept()
        code = 1008
        try:
            token = await asyncio.wait_for(ws.receive_text(), 3)
            if (
                not pending
                or used
                or pending[4] != getattr(ws.state, "owner", None)
                or pending[1] != origin
                or pending[2] <= time.monotonic()
                or not secrets.compare_digest(token, pending[0])
            ):
                return
            if hosted_host:
                ws.state.begin_stream()
            language = pending[3]
            pending = None
            used = True
            code = 1011
            frames = asyncio.Queue(maxsize=8)
            async with asyncio.timeout(SECONDS):
                guards = [ws.state.check_stream()] if hosted_host else []
                await first_finished(
                    provider.call(ws, language, frames), capture(ws, frames), *guards
                )
            code = 1000
        except Exception:
            # Do not propagate SDK, transport, audio, or signed URL details.
            pass
        finally:
            try:
                await ws.close(code=code)
            except Exception:
                pass
