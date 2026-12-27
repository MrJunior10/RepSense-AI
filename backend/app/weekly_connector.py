"""Unregistered MCP Streamable HTTP subset. One instance per approved session.

Only a trusted host can supply the authenticated subject in the ASGI scope.
No account lookup, persistent token store, browser route or network listener.
"""

import json
import secrets
import time

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from pydantic import SecretStr

from .weekly_tool import TOOL, Weekly, WeeklyGrant

VERSION = "2025-11-25"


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
        if "origin" in request.headers or request.url.query:
            return Response(status_code=403, headers=headers)
        if request.headers.get("content-type", "").split(";")[0] != "application/json":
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
            if method != "initialize" and request.headers.get("mcp-protocol-version") != VERSION:
                raise ValueError
            if (
                method == "notifications/initialized"
                and stage == "starting"
                and "id" not in message
                and not params
            ):
                stage = "ready"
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

        if method == "initialize" and stage == "new":
            info = params.get("clientInfo")
            if (
                set(params) != {"protocolVersion", "clientInfo", "capabilities"}
                or params["protocolVersion"] != VERSION
                or type(params["capabilities"]) is not dict
                or type(info) is not dict
                or not all(
                    isinstance(info.get(k), str) and info[k].isprintable()
                    for k in ("name", "version")
                )
            ):
                return reply(error={"code": -32602, "message": "Invalid initialization"})
            stage = "starting"
            return reply(
                result={
                    "protocolVersion": VERSION,
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "repsense-week", "version": "1"},
                }
            )
        if stage == "ready" and method == "tools/list" and not params:
            return reply(result={"tools": [TOOL]})
        if stage == "ready" and method == "tools/call":
            if params not in ({"name": TOOL["name"]}, {"name": TOOL["name"], "arguments": {}}):
                return reply(error={"code": -32602, "message": "Invalid tool parameters"})
            try:
                result = grant.call(caller, TOOL["name"], {})
            except PermissionError:
                return Response(status_code=401, headers=headers)
            stage = "consumed"
            return reply(result=result)
        return reply(error={"code": -32601, "message": "Method unavailable"})

    return app, token, grant.discard
