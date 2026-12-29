"""Read-only MCP subset. Optional personal bearer access to one approved aggregate."""

import json
import re
import secrets
import time

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from pydantic import SecretStr

from .ledger import Denied, digest
from .weekly_tool import TOOL, Weekly, WeeklyGrant

VERSION = "2025-11-25"
LEGACY = "2025-03-26"
HTTP_VERSIONS = (VERSION, "2025-06-18", LEGACY)


def unique(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError
    return fields


def connector(subject: bytes, snapshot: Weekly, *, confirmed: bool):
    grant = WeeklyGrant(subject, snapshot, confirmed=confirmed)
    token = SecretStr(secrets.token_urlsafe(32))
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, redirect_slashes=False)
    stage = "new"

    @app.post("/mcp")
    async def handle(request: Request):
        nonlocal stage
        headers = {"Cache-Control": "no-store"}
        caller = request.scope.get("repsense.subject")
        auth = request.headers.getlist("authorization")
        if (
            not isinstance(caller, bytes)
            or not secrets.compare_digest(caller, subject)
            or len(auth) != 1
            or not secrets.compare_digest(
                auth[0].encode("latin1"), b"Bearer " + token.get_secret_value().encode()
            )
            or not grant.snapshot
            or time.monotonic() >= grant.until
        ):
            return Response(status_code=401, headers={**headers, "WWW-Authenticate": "Bearer"})

        def advance(value):
            nonlocal stage
            stage = value

        return await rpc(request, stage, advance, lambda: grant.call(caller, TOOL["name"], {}))

    return app, token, grant.discard


async def rpc(request, stage, advance, read):
    headers = {"Cache-Control": "no-store"}
    if "origin" in request.headers or request.url.query:
        return Response(status_code=403, headers=headers)
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        return Response(status_code=415, headers=headers)
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 4096:
            return Response(status_code=413, headers=headers)
        data.extend(chunk)
    try:
        message = json.loads(data.decode("utf8"), object_pairs_hook=unique)
        if (
            type(message) is not dict
            or message.get("jsonrpc") != "2.0"
            or message.keys() - {"method", "params", "id", "jsonrpc"}
        ):
            raise ValueError
        method = message["method"]
        params = message.get("params", {})
        if type(params) is not dict or type(method) is not str:
            raise ValueError
        # Client metadata never controls identity, grant selection or tool arguments.
        if type(params.pop("_meta", {})) is not dict:
            raise ValueError
        version = request.headers.get("mcp-protocol-version", LEGACY)
        if version not in HTTP_VERSIONS:
            raise ValueError
        if (
            method == "notifications/initialized"
            and stage in ("starting", None)
            and "id" not in message
            and not params
        ):
            advance("ready")
            return Response(status_code=202, headers=headers)
        ident = message["id"]
        if not (
            type(ident) is int
            and abs(ident) < 2**53
            or type(ident) is str
            and 0 < len(ident) <= 64
            and ident.isprintable()
        ):
            raise ValueError
    except (KeyError, RecursionError, ValueError):
        return Response(status_code=400, headers=headers)

    def reply(**fields):
        return JSONResponse({"jsonrpc": "2.0", "id": ident, **fields}, headers=headers)

    if method == "initialize" and stage in ("new", None):
        info = params.get("clientInfo")
        if (
            set(params) != {"protocolVersion", "clientInfo", "capabilities"}
            or not isinstance(params["protocolVersion"], str)
            or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", params["protocolVersion"])
            or type(params["capabilities"]) is not dict
            or type(info) is not dict
            or not all(
                isinstance(info.get(k), str) and info[k].isprintable() for k in ("name", "version")
            )
        ):
            return reply(error={"code": -32602, "message": "Invalid initialization"})
        requested = params["protocolVersion"]
        advance("starting")
        return reply(
            result={
                "protocolVersion": requested if requested in HTTP_VERSIONS else VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "repsense-week", "version": "1"},
            }
        )
    if method == "ping" and not params:
        return reply(result={})
    if stage in ("ready", None) and method == "tools/list" and not params:
        return reply(result={"tools": [TOOL]})
    if stage in ("ready", None) and method == "tools/call":
        if params not in ({"name": TOOL["name"]}, {"name": TOOL["name"], "arguments": {}}):
            return reply(error={"code": -32602, "message": "Invalid tool parameters"})
        try:
            result = read()
        except PermissionError:
            return Response(status_code=401, headers=headers)
        advance("consumed")
        if version == LEGACY:
            # The original Streamable HTTP schema supports text results only.
            result = {"content": result["content"]}
        return reply(result=result)
    return reply(error={"code": -32601, "message": "Method unavailable"})


class WeeklyBridge:
    """Stateless HTTP discovery. Only the browser can issue a session-bound grant."""

    def __init__(self, keys, store):
        self.keys = keys
        self.store = store
        self.grants = {}

    def revoke(self, subject):
        entry = self.grants.pop(subject, None)
        if entry:
            entry[1].discard()

    async def authorize(self, req, session):
        subject = session.subject
        if subject not in self.keys.values():
            raise Denied(403)
        if req.method == "DELETE":
            self.revoke(subject)
            return Response(status_code=204)
        h = req.headers
        if (
            req.method != "POST"
            or h.get("content-type") != "application/json"
            or h.getlist("x-repsense-confirm") != ["yes"]
            or "transfer-encoding" in h
            or not re.fullmatch("[1-9][0-9]{0,2}", h.get("content-length", ""))
        ):
            raise Denied(400)
        data = await req.body()
        try:
            raw = json.loads(data.decode("utf8"), object_pairs_hook=unique)
            if len(data) > 999 or not isinstance(raw, dict) or "reflection" in raw:
                raise ValueError
            snapshot = Weekly.model_validate(raw)
        except (ValueError, RecursionError):
            raise Denied(400) from None
        if not self.store.active(session):
            raise Denied(401)
        self.revoke(subject)
        self.grants[subject] = (
            session,
            WeeklyGrant(session.view.encode(), snapshot, confirmed=True),
        )
        return Response(status_code=204)

    async def external(self, req):
        h = req.headers
        if any(key in h for key in ("cookie", "origin", "sec-fetch-site", "x-repsense-view")):
            raise Denied(403)
        if req.method != "POST":
            return Response(status_code=405, headers={"Allow": "POST"})
        auth = h.getlist("authorization")
        match = len(auth) == 1 and re.fullmatch("Bearer ([a-f0-9]{64})", auth[0])
        subject = self.keys.get(digest(match[1])) if match else None
        if not subject:
            return Response(status_code=401, headers={"WWW-Authenticate": "Bearer"})
        if len(h.getlist("mcp-protocol-version")) > 1:
            raise Denied(400)

        def read():
            self.store.check_window()
            entry = self.grants.get(subject)
            if not entry or not self.store.active(entry[0]):
                raise PermissionError
            session, grant = entry
            return grant.call(session.view.encode(), TOOL["name"], {})

        return await rpc(req, None, lambda _: None, read)
