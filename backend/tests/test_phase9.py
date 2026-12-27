import asyncio
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.mock import MockCoach
from app.weekly_connector import VERSION, connector
from app.weekly_tool import Weekly, WeeklyGrant

SAMPLE = Path(__file__).resolve().parents[2] / "frontend/src/planner/cowork/fictional.json"


def test_default_app_has_no_connector_and_only_reviewed_audio(monkeypatch):
    # Generated Windows narration is deliberately excluded from source checkouts.
    from app import jobs

    monkeypatch.setattr(jobs, "source", lambda name: b"RIFF" + name.encode())
    with TestClient(create_app(MockCoach()), base_url="http://localhost") as client:
        assert client.post("/mcp", json={}).status_code == 404
        assert client.get("/api/academy/source/arbitrary").status_code == 422
        for lesson in ("heel", "press", "roll"):
            r = client.get("/api/academy/source/" + lesson)
            assert r.headers["content-type"] == "audio/wav"
            assert r.content == b"RIFF" + lesson.encode()
            assert "no-store" in r.headers["cache-control"]


def test_private_mcp_lifecycle():
    async def run():
        sample = Weekly.model_validate_json(SAMPLE.read_bytes())
        with pytest.raises(PermissionError):
            connector(b"session", sample, confirmed=False)
        app, token, revoke = connector(b"session", sample, confirmed=True)
        caller = b"session"

        async def host(scope, receive, send):
            scope["repsense.subject"] = caller
            await app(scope, receive, send)

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=host), base_url="https://local.invalid"
        ) as client:

            async def post(method, params=None, **kw):
                message = {"jsonrpc": "2.0", "method": method, "params": params or {}}
                if not method.startswith("notifications/"):
                    message["id"] = 1
                return await client.post("/mcp", json=message, **kw)

            call = {"name": "reviewed_week", "arguments": {}}
            assert (await post("tools/call", call)).status_code == 401
            client.headers.update({"MCP-Protocol-Version": VERSION, "Authorization": "Bearer fake"})
            assert (await post("initialize")).status_code == 401
            client.headers["Authorization"] = "Bearer " + token.get_secret_value()
            assert (
                await post("initialize", headers={"Origin": "https://untrusted.invalid"})
            ).status_code == 403
            assert (await post("initialize", {"x": "x" * 4100})).status_code == 413
            assert (await post("tools/call", call)).json()["error"]
            init = await post(
                "initialize",
                {
                    "protocolVersion": VERSION,
                    "capabilities": {},
                    "clientInfo": {"name": "fixture", "version": "1"},
                },
            )
            assert init.json()["result"]["capabilities"] == {"tools": {}}
            assert (await post("notifications/initialized")).status_code == 202
            tools = (await post("tools/list")).json()["result"]["tools"]
            assert [t["name"] for t in tools] == ["reviewed_week"]
            assert (await post("resources/list")).json()["error"]
            assert (await post("tools/call", {**call, "arguments": {"journal": True}})).json()[
                "error"
            ]
            caller = b"other"
            assert (
                await post("tools/call", call, headers={"X-Subject": "session"})
            ).status_code == 401
            caller = b"session"
            responses = await asyncio.gather(post("tools/call", call), post("tools/call", call))
            assert sorted(r.status_code for r in responses) == [200, 401]
            response = next(r for r in responses if r.status_code == 200)
            assert response.headers["cache-control"] == "no-store"
            result = response.json()["result"]
            assert (
                result["structuredContent"]
                == json.loads(result["content"][0]["text"])
                == json.loads(SAMPLE.read_bytes())
            )
            assert (await post("tools/call", call)).status_code == 401
            app, token, revoke = connector(caller, sample, confirmed=True)
            client.headers["Authorization"] = "Bearer " + token.get_secret_value()
            revoke()
            assert (await post("initialize")).status_code == 401

    asyncio.run(run())


def test_expiry_and_untrusted_snapshot():
    async def run():
        week = Weekly.model_validate_json(SAMPLE.read_bytes())
        with pytest.raises(ValueError):
            connector(b"session", week.model_copy(update={"loggedMinutes": 9000}), confirmed=True)
        grant = WeeklyGrant(b"session", week, confirmed=True)
        grant.until = 0
        with pytest.raises(PermissionError):
            grant.call(b"session", "reviewed_week", {})
        grant.discard()

    asyncio.run(run())
