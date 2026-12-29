"""Owner-only v1 signing check. Never dial the returned WebSocket."""

import asyncio
import getpass
import json
import logging
import re
import sys
import warnings
from pathlib import Path

import httpx
from pydantic import SecretStr

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.companion import ID, RUNTIME, SigningFailure, signing_target

# Unknown field names could themselves contain identifiers or credentials.
FIELDS = {
    "url",
    "reference_id",
    "data",
    "result",
    "error",
    "detail",
    "message",
    "status",
    "code",
    "signed_url",
    "ws_url",
    "websocket_url",
    "expires_at",
}


async def lookup(org, workspace, app, key, *, transport=None):
    report = {"http_status": None, "fields": [], "hostname": None, "failure": None}
    if not all(ID.fullmatch(v) for v in (org, workspace, app)):
        return dict(report, failure="invalid_id")
    secret = key.get_secret_value()
    if not re.fullmatch(r"[!-~]{1,1023}", secret):
        return dict(report, failure="invalid_key_format")
    url = f"{RUNTIME}/orgs/{org}/workspaces/{workspace}/apps/{app}/url"
    try:
        async with httpx.AsyncClient(
            trust_env=False, follow_redirects=False, timeout=5, transport=transport
        ) as client:
            async with client.stream(
                "GET",
                url,
                params={"version": 1, "interaction_type": "call"},
                headers={"X-API-Key": secret, "accept-encoding": "identity"},
            ) as response:
                report["http_status"] = response.status_code
                if response.status_code != 200:
                    raise SigningFailure("http_status")
                if response.headers.get("content-encoding", "identity") != "identity":
                    raise SigningFailure("unexpected_content_encoding")
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(data) + len(chunk) > 16384:
                        raise SigningFailure("response_size_limit")
                    data.extend(chunk)
        try:
            payload = json.loads(data)
        except (ValueError, RecursionError):
            raise SigningFailure("invalid_json") from None
        if isinstance(payload, dict):
            report["fields"] = sorted(FIELDS.intersection(payload))
            if len(payload) > len(report["fields"]):
                report["fields"].append("[redacted]")
        signing_target(payload, key, report=report)
    except SigningFailure as exc:
        report["failure"] = str(exc)
    except httpx.TimeoutException as exc:
        report["failure"] = type(exc).__name__
    except httpx.HTTPError as exc:
        report["failure"] = type(exc).__name__
    return report


def main():
    if sys.argv[1:] != ["--v1"] or not all(
        stream.isatty() for stream in (sys.stdin, sys.stdout, sys.stderr)
    ):
        print("Use a private interactive terminal with --v1.")
        return 2
    logging.disable(logging.CRITICAL)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            ids = [
                getpass.getpass(label + " (hidden): ").strip()
                for label in ("Organisation ID", "Workspace ID", "Agent ID")
            ]
            key = SecretStr(getpass.getpass("Voice Agents API key (hidden): "))
        report = asyncio.run(lookup(*ids, key))
        print(json.dumps(report))
        return int(report["failure"] is not None)
    except (EOFError, KeyboardInterrupt, getpass.GetPassWarning):
        print('{"failure":"private_input_cancelled"}')
    except Exception as exc:
        print(json.dumps({"failure": type(exc).__name__}))
    return 1


if __name__ == "__main__":
    sys.exit(main())
