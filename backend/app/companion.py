"""Private loopback or authenticated hosted bridge using the pinned Samvaad SDK message protocol."""

import asyncio
import base64
import json
import logging
import os
import re
import secrets
import time
from dataclasses import asdict, dataclass, field
from typing import Literal
from urllib.parse import parse_qsl, unquote, urlencode, urlsplit, urlunsplit

import httpx
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ConfigDict, SecretStr, field_validator
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, InvalidStatus

from .coach_policy import blocked
from .models import Language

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
    language: str

    @field_validator("language")
    @classmethod
    def allowed_start(cls, value: str) -> str:
        # The managed agent takes language names, unlike the speech REST endpoints.
        if value not in Language.__members__:
            raise ValueError("Unsupported starting language.")
        return value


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


class SigningFailure(ValueError):
    """Only fixed local check names. Never pass through provider data."""


@dataclass
class CallTrace:
    """Per-attempt local diagnostics. Never store payloads or exception text."""

    stage: str = "browser_ticket"
    signing_http: int | None = None
    handshake_http: int | None = None
    provider_close: int | None = None
    provider_close_sent: int | None = None
    acknowledged: bool = False
    mic_sent: bool = False
    audio_returned: bool = False
    timing_ms: dict[str, int] = field(default_factory=dict)
    discarded_chunks: int = 0

    def __post_init__(self):
        self._start = time.monotonic()

    def mark(self, event):
        if event not in self.timing_ms:
            self.timing_ms[event] = round((time.monotonic() - self._start) * 1000)

    def report(self, exc, browser_code):
        self.mark("end")
        if isinstance(exc, InvalidStatus):
            self.handshake_http = exc.response.status_code
        if isinstance(exc, ConnectionClosed):
            self.provider_close = int(exc.rcvd.code) if exc.rcvd else 1006
            self.provider_close_sent = int(exc.sent.code) if exc.sent else None
        if isinstance(exc, WebSocketDisconnect):
            browser_code = exc.code
        category = (
            type(exc).__name__ if exc else ("ended" if browser_code == 1000 else "ticket_rejected")
        )
        if isinstance(exc, SigningFailure):
            category = str(exc)  # Only fixed codes from signing_target.
        logging.getLogger("repsense.companion").warning(
            "Voice Companion %s",
            json.dumps(dict(asdict(self), browser_close=browser_code, category=category)),
        )


def signing_target(payload, key, *, expected_host=None, report=None):
    if not isinstance(payload, dict):
        raise SigningFailure("response_not_object")
    if "url" not in payload:
        raise SigningFailure("missing_url")
    raw = payload["url"]
    if not isinstance(raw, str):
        raise SigningFailure("url_not_string")
    if not 1 <= len(raw) <= 8192:
        raise SigningFailure("url_length")
    if not re.fullmatch(r"[\x21-\x7e]+", raw) or "\\" in raw:
        raise SigningFailure("url_characters")
    if "#" in raw:
        raise SigningFailure("url_fragment")
    secret = key.get_secret_value().lower()
    if secret in raw.lower() or secret in unquote(raw).lower():
        raise SigningFailure("credential_in_url")
    try:
        u = urlsplit(raw)
    except ValueError:
        raise SigningFailure("invalid_authority") from None
    if "@" in u.netloc:
        raise SigningFailure("userinfo")
    host = u.hostname or ""
    if not host:
        raise SigningFailure("missing_hostname")
    if (
        not re.fullmatch(
            r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+", host
        )
        or len(host) > 253
    ):
        raise SigningFailure("hostname_syntax")
    if report is not None:
        report["hostname"] = host
    if u.scheme != "wss":
        raise SigningFailure("scheme_not_wss")
    if u.netloc.lower() not in (host, host + ":443"):
        raise SigningFailure("nondefault_port")
    if not host.endswith(".sarvam.ai"):
        raise SigningFailure("outside_sarvam_domain")
    if not HOST.fullmatch(host):
        raise SigningFailure("hostname_not_single_label")
    if expected_host is not None and host != expected_host:
        raise SigningFailure("hostname_pin_mismatch")
    if ".." in u.path:
        raise SigningFailure("path_traversal")
    if not u.query:
        # SDK 1.1.1 preserves the provider path and builds the call query from
        # scratch. Only accept this form from the verified signing origin.
        if host != urlsplit(RUNTIME).hostname:
            raise SigningFailure("queryless_host_mismatch")
        if not isinstance(payload.get("reference_id"), str) or not payload["reference_id"].strip():
            raise SigningFailure("missing_reference_id")
        if not u.path or u.path == "/" or "//" in u.path:
            raise SigningFailure("missing_or_ambiguous_endpoint")
        for segment in u.path.removesuffix("/").split("/")[1:]:
            if unquote(segment) in (".", "..") or not re.fullmatch(
                r"[a-zA-Z0-9._~!$&'()*+,=:@-]+", unquote(segment)
            ):
                raise SigningFailure("invalid_endpoint_segment")
        return u._replace(netloc=host), {}
    if u.query.count("&") >= 32:
        raise SigningFailure("query_limit")
    try:
        pairs = parse_qsl(u.query, max_num_fields=32, keep_blank_values=True, strict_parsing=True)
    except ValueError:
        raise SigningFailure("malformed_query") from None
    params = dict(pairs)
    if len(params) != len(pairs):
        raise SigningFailure("duplicate_query_name")
    if not all(k for k, _ in pairs):
        raise SigningFailure("empty_query_name")
    # SDK 1.1.1 overwrites these four fields before opening the socket.
    for name in ("user_identifier", "user_identifier_type", "sample_rate", "interaction_type"):
        params.pop(name, None)
    if not params:
        raise SigningFailure("missing_signing_parameters")
    if not all(params.values()):
        raise SigningFailure("empty_query_value")
    if "reference_id" not in payload:
        raise SigningFailure("missing_reference_id")
    return u._replace(netloc=host, path=u.path or "/"), params


class Samvaad:
    def __init__(self, settings: Settings, key: SecretStr, transport=None, dial=DirectSocket):
        self.settings = settings
        self.key = key
        self.transport = transport
        self.dial = dial

    async def signed(self, user, trace=None):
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
                if trace:
                    trace.signing_http = r.status_code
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
        if trace:
            trace.stage = "signing_response"
        u, params = signing_target(json.loads(data), self.key, expected_host=s.host)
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
        trace = ws.state.companion_trace
        trace.stage = "sdk_config"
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
            initial_language_name=sdk.SarvamToolLanguageName(lang),
        )
        trace.stage = "signing_request"
        trace.mark("signing_start")
        url = await self.signed(ident, trace)
        trace.mark("signed")
        trace.stage = "provider_handshake"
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
            trace.handshake_http = 101
            trace.mark("ws_open")
            trace.stage = "interaction_start"
            await remote.send(
                sdk.ClientInteractionStartMsg.create_message_from_config(config).model_dump_json()
            )
            trace.mark("start_sent")
            # Match SDK 1.1.1: start input once the authenticated socket has
            # received our start message. Do not wait for the first reply.
            trace.stage = "browser_ready"
            await ws.send_text("listening")

            async def send_audio():
                while True:
                    frame = await frames.get()
                    msg = sdk.ClientAudioChunkMsg(
                        audio_base64=base64.b64encode(frame).decode("ascii"),
                        format=sdk.AudioEncoding.LINEAR16,
                        sample_rate=16000,
                        timestamp=time.time(),
                    )
                    try:
                        await remote.send(msg.model_dump_json())
                    except Exception:
                        trace.stage = "provider_audio_send"
                        raise
                    if not trace.mic_sent:
                        trace.mark("first_mic_sent")
                        trace.mic_sent = True

            async def listen():
                sent_bytes = 0
                sent_ns = 0
                playback_rate = 16000
                ready = False
                speech_until = 0.0
                tail_until = 0.0
                started = time.monotonic()
                while True:
                    trace.stage = "provider_receive" if ready else "await_interaction"
                    # Silence is valid after initialization. The outer deadline still applies.
                    async with asyncio.timeout(
                        None if ready else max(0, 7 - (time.monotonic() - started))
                    ):
                        raw = await remote.recv()
                    trace.mark("first_event")
                    trace.stage = "provider_json"
                    data = json.loads(raw)
                    trace.stage = "provider_message_type"
                    if isinstance(data, dict) and data.get("type") in (
                        "error",
                        "server.error",
                        "server.system.error",
                    ):
                        trace.stage = "provider_error"
                        raise ValueError
                    kind = sdk.ServerMsgType(data["type"])
                    if kind == sdk.ServerMsgType.INTERACTION_END:
                        await ws.send_text("ended")
                        return
                    if kind == sdk.ServerMsgType.PING:
                        trace.stage = "heartbeat"
                        ping = sdk.ServerPingMsg.model_validate(data)
                        await remote.send(
                            sdk.ClientPongMsg(
                                event_id=ping.event_id, timestamp=time.time()
                            ).model_dump_json()
                        )
                    elif kind == sdk.ServerMsgType.INTERACTION_CONNECTED:
                        trace.acknowledged = True
                        trace.mark("ack")
                        ready = True
                    elif kind in (
                        sdk.ServerMsgType.USER_SPEECH_START,
                        sdk.ServerMsgType.USER_INTERRUPT,
                    ):
                        trace.stage = "browser_interrupt"
                        if kind == sdk.ServerMsgType.USER_SPEECH_START:
                            trace.mark("speech_start")
                            # Bound the hold if the provider omits speech_end.
                            speech_until = time.monotonic() + 5
                        else:
                            trace.mark("interrupt")
                            # Interrupt-only streams can send a short in-flight
                            # tail without speech markers. Never replay that tail.
                            tail_until = time.monotonic() + 0.2
                        await ws.send_text("interrupt")
                    elif kind == sdk.ServerMsgType.USER_SPEECH_END:
                        trace.mark("speech_end")
                        speech_until = tail_until = 0.0
                    elif kind == sdk.ServerMsgType.TRANSCRIPTION:
                        # Best effort only. A transcript can arrive after audio.
                        trace.stage = "transcript_schema"
                        transcript = sdk.ServerTranscriptMsg.model_validate(data)
                        if len(transcript.content) > 4000 or blocked(transcript.content):
                            trace.stage = "transcript_policy"
                            await ws.send_text("interrupt")
                            raise ValueError
                    elif kind == sdk.ServerMsgType.TOOL_CALL:
                        trace.stage = "tool_policy"
                        raise ValueError
                    elif kind == sdk.ServerMsgType.AUDIO_CHUNK:
                        trace.stage = "audio_schema"
                        audio = sdk.ServerAudioChunkMsg.model_validate(data)
                        if audio.status == sdk.MsgStatus.FAILED:
                            trace.stage = "provider_audio_failed"
                            raise ValueError
                        if audio.format != sdk.AudioEncoding.LINEAR16:
                            trace.stage = "audio_encoding"
                            raise ValueError
                        dropping = time.monotonic() < max(speech_until, tail_until)
                        if audio.status == sdk.MsgStatus.COMPLETED:
                            tail_until = 0.0
                        # SDK 1.1.1 skips empty status packets and plays each chunk
                        # at its declared output rate, independent of microphone input.
                        if not audio.audio_base64:
                            continue
                        rate = 16000 if audio.sample_rate is None else audio.sample_rate
                        if not 8000 <= rate <= 96000:
                            trace.stage = "audio_sample_rate"
                            raise ValueError
                        trace.stage = "audio_base64"
                        chunk = base64.b64decode(audio.audio_base64, validate=True)
                        trace.stage = "audio_limits"
                        sent_bytes += len(chunk)
                        # Round duration up per chunk. Integer rate ratios lose
                        # time for rates such as 22050 Hz and 44100 Hz.
                        sent_ns += (len(chunk) // 2 * 1_000_000_000 + rate - 1) // rate
                        if (
                            len(chunk) % 2
                            or len(chunk) > 96000
                            or sent_bytes > SECONDS * 48000 * 2
                            or sent_ns > SECONDS * 1_000_000_000
                        ):
                            raise ValueError
                        if chunk:
                            trace.mark("first_provider_audio")
                            ready = True
                            if dropping:
                                trace.discarded_chunks += 1
                                continue
                            trace.stage = "browser_playback"
                            if rate != playback_rate:
                                await ws.send_text(f"pcm:{rate}")
                                playback_rate = rate
                            await ws.send_bytes(chunk)
                            trace.mark("first_forwarded")
                            trace.audio_returned = True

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
        if len(raw) != 1280:
            ws.state.companion_trace.stage = "microphone_frame_size"
            raise ValueError
        if count > 25 * (time.monotonic() - started) + 8 or count > SECONDS * 25:
            ws.state.companion_trace.stage = "microphone_rate_limit"
            raise ValueError
        if frames.full():
            ws.state.companion_trace.stage = "microphone_queue_full"
        frames.put_nowait(raw)


def register_companion(
    api: FastAPI, provider: Samvaad | None, limit, hosted_host=None, *, repeatable=False
):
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
        trace = CallTrace()
        ws.state.companion_trace = trace
        if not provider or origin not in origins or ws.url.query or not pending or used:
            if not hosted_host:
                trace.stage = "browser_handshake"
                trace.report(None, 1008)
            await ws.close(code=1008)
            return
        await ws.accept()
        code = 1008
        acquired = False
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
                if not hosted_host:
                    trace.report(None, code)
                return
            if hosted_host:
                ws.state.begin_stream()
            language = pending[3]
            pending = None
            used = True
            acquired = True
            trace.mark("authorized")
            code = 1011
            frames = asyncio.Queue(maxsize=8)
            async with asyncio.timeout(SECONDS):
                guards = [ws.state.check_stream()] if hosted_host else []
                await first_finished(
                    provider.call(ws, language, frames), capture(ws, frames), *guards
                )
            code = 1000
            if not hosted_host:
                trace.report(None, code)
        except Exception as exc:
            if not hosted_host:
                trace.report(exc, code)
        finally:
            if acquired and repeatable:
                used = False
            try:
                await ws.close(code=code)
            except Exception:
                pass
