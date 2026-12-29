"""Short-lived, read-only loopback instance of RepSense for one recovered lesson."""

import asyncio
import secrets
import socket
import webbrowser

import uvicorn
from fastapi import FastAPI, Request, Response

from app import academy
from app.demo import DIST, Build


def player(audio, authority, ended):
    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    nonce = secrets.token_hex(32)
    opened = False

    @app.middleware("http")
    async def protect(request: Request, call_next):
        if request.headers.getlist("host") != [authority] or request.method != "GET":
            return Response(status_code=403)
        response = await call_next(request)
        response.headers.update(
            {
                "Cache-Control": "no-store",
                "Referrer-Policy": "no-referrer",
                "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
                "Cross-Origin-Resource-Policy": "same-origin",
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'self'; media-src 'self' blob:; "
                "object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
            }
        )
        return response

    @app.get("/")
    async def page(request: Request):
        nonlocal opened
        if opened or request.headers.get("sec-fetch-site") != "none":
            return Response(status_code=403)
        opened = True
        index = (DIST / "index.html").read_text(encoding="utf-8")
        marker = f'<meta name="repsense-local-playback" content="{nonce}">'
        return Response(index.replace("</head>", marker + "</head>"), media_type="text/html")

    @app.get("/api/academy/source/press")
    async def original(request: Request):
        if request.headers.get("sec-fetch-site") != "same-origin" or not opened:
            return Response(status_code=403)
        return Response(academy.source("press"), media_type="audio/wav")

    @app.get("/playback-ended")
    @app.get("/api/jobs/audio")
    async def playback(request: Request):
        if not opened or not secrets.compare_digest(
            request.headers.get("x-repsense-playback", "").encode(), nonce.encode()
        ):
            return Response(status_code=403)
        if request.url.path == "/playback-ended":
            ended.set()
            return Response(status_code=204)
        return Response(audio, media_type="audio/wav")

    app.mount("/", Build(directory=DIST))
    return app


async def serve(audio):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        host = f"127.0.0.1:{sock.getsockname()[1]}"
        ended = asyncio.Event()
        config = uvicorn.Config(
            player(audio, host, ended),
            access_log=False,
            log_config=None,
            proxy_headers=False,
            ws="none",
            lifespan="off",
        )
        server = uvicorn.Server(config)
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            while not server.started:
                if task.done():
                    raise RuntimeError
                await asyncio.sleep(0.05)
            url = f"http://{host}/#exercise-academy"
            print("Play Dubbed audio in the new RepSense tab. Do not refresh.", url)
            webbrowser.open_new_tab(url)
            try:
                await asyncio.wait_for(ended.wait(), 300)
            except TimeoutError:
                print("No playback confirmation in five minutes.")
                raise
            print("RepSense reported playback ended. Replay or download the WAV in this tab.")
        finally:
            server.should_exit = True
            await task


def play(audio):
    asyncio.run(serve(audio))
