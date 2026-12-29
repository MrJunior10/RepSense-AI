"""Private owner-operated local startup for a reviewed Sarvam Voice Agent."""

import getpass
import os
import sys
import warnings
from pathlib import Path

import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.companion import Settings
from app.main import create_app


def main() -> int:
    if sys.argv[1:] or not all(stream.isatty() for stream in (sys.stdin, sys.stdout, sys.stderr)):
        print("Use a private interactive terminal without arguments.")
        return 2
    print("Local live mode. Startup makes no provider request. Identifiers and key are hidden.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            for field, label in (
                ("ORG", "Organisation ID"),
                ("WORKSPACE", "Workspace ID"),
                ("APP", "Agent ID (app_id)"),
                ("VERSION", "Committed version number without v"),
                ("WS_HOST", "Verified WSS hostname only, without scheme or path"),
            ):
                os.environ["REPSENSE_AGENT_" + field] = getpass.getpass(label + ": ").strip()
            os.environ["REPSENSE_AGENT_POLICY"] = input(
                "Confirm the reviewed policy and version (fitness-v1:<number>): "
            ).strip()
            if Settings.configured() is None:
                print("Check identifiers, hostname and policy version. No connection made.")
                return 2
            os.environ.update(
                REPSENSE_MODE="live",
                REPSENSE_KEY_SOURCE="env",
                REPSENSE_VOICE="on",
                REPSENSE_COMPANION="on",
                REPSENSE_DUBBING="off",
                REPSENSE_DOCUMENT_AI="off",
                REPSENSE_GEMMA="off",
            )
            os.environ["SARVAM_API_KEY"] = getpass.getpass("Workspace API key (hidden): ")
            try:
                api = create_app()
            finally:
                os.environ.pop("SARVAM_API_KEY", None)
    except (EOFError, KeyboardInterrupt, ValueError, RuntimeError, getpass.GetPassWarning):
        print("Startup cancelled or invalid configuration. No call started.")
        return 2
    uvicorn.run(
        api,
        host="127.0.0.1",
        port=8000,
        access_log=False,
        proxy_headers=False,
        ws="websockets-sansio",
        ws_max_size=2048,
        ws_max_queue=8,
        ws_per_message_deflate=False,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
