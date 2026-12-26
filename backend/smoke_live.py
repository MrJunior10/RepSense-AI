"""Manual, opt-in integration check. Tests use an injected offline provider."""

import argparse
import asyncio
import os
import sys

import httpx

from app import main
from app.diagnostics import Diagnostic
from app.sarvam import SarvamCoach


def _report_usage(counts: dict[str, int | None]) -> None:
    for name, value in counts.items():
        print(f"{name} = {value if value is not None else 'unavailable'}")


def _report_failure(status: int, diagnostic: Diagnostic | None) -> None:
    print(f"FAIL RepSense HTTP {status}")
    if diagnostic is None:
        print("Source = RepSense application (no provider diagnostic)")
        print("Upstream HTTP = unknown")
    else:
        print(f"Source = {diagnostic.source}")
        print(f"Upstream HTTP = {diagnostic.upstream_status or 'no complete response'}")
        print(f"Error code = {diagnostic.code or 'unavailable'}")
        print(f"Message = {diagnostic.message}")
        print(f"Request ID = {diagnostic.request_id or 'unavailable'}")
    print("No automatic retry. Check usage before another attempt.")


async def smoke() -> int:
    if os.getenv("REPSENSE_MODE") != "live":
        print("Stopped before sending. This check requires REPSENSE_MODE=live.")
        return 2
    failures: list[Diagnostic] = []
    try:
        provider = main.configured_coach()
        if isinstance(provider, SarvamCoach):
            provider.on_usage = _report_usage
        app = main.create_app(provider, on_provider_error=failures.append)
    except RuntimeError:
        print("Stopped before sending. Live backend configuration is incomplete.")
        return 2

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://127.0.0.1",
        trust_env=False,
    ) as client:
        response = await client.post(
            "/api/coach",
            json={
                "question": "Give me one short warm-up cue before a run.",
                "language": "hi",
                "mode": "live",
            },
        )
    if response.status_code != 200:
        _report_failure(response.status_code, failures[0] if failures else None)
        return 1
    result = response.json()
    answer = result["answer"]
    if (
        result["mode"] != "live"
        or result["language"] != "hi"
        or not any("\u0900" <= char <= "\u097f" for char in answer)
    ):
        print("Reply received but the live mode, language or Devanagari check failed.")
        return 1
    print(f"PASS live / hi / {len(answer)} characters including Devanagari.")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--confirm-live", action="store_true", required=True, help="Use Sarvam credits once."
    )
    parser.parse_args()
    sys.exit(asyncio.run(smoke()))
