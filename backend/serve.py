"""Container entrypoint. Bind only behind the configured TLS ingress."""

import logging
import os

import uvicorn

from app.hosted import create_service

if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING, format="%(message)s")
    logging.getLogger("repsense.events").setLevel(logging.INFO)
    for name in ("httpx", "httpcore", "websockets", "uvicorn", "asyncio"):
        logging.getLogger(name).disabled = True
        logging.getLogger(name).propagate = False
        logging.getLogger(name).addHandler(logging.NullHandler())
    try:
        service = create_service()
        port = int(os.environ.get("PORT", "10000"))
        if not 1024 <= port <= 65535:
            raise ValueError
    except RuntimeError as e:
        raise SystemExit(str(e)) from None
    except Exception:
        raise SystemExit(
            "Startup failed. Check PORT, production assets and runtime configuration."
        ) from None
    uvicorn.run(
        service,
        host="0.0.0.0",
        port=port,
        access_log=False,
        log_config=None,
        proxy_headers=False,
        server_header=False,
        limit_concurrency=40,
        timeout_keep_alive=5,
        timeout_graceful_shutdown=55,
        ws="websockets",
        ws_max_size=2048,
        ws_max_queue=8,
        ws_per_message_deflate=False,
    )
