"""Single-origin, mock-only preview of the production frontend build."""

import re
from pathlib import Path

from fastapi import Request
from starlette.responses import Response
from starlette.staticfiles import StaticFiles

from .main import create_app
from .mock import MockCoach
from .voice import MockVoice

DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
ASSET = re.compile(
    r"(?:index\.html|mark\.svg|(?:sprint|squat)\.(?:png|webp)|(?:voice|companion)-capture\.js|"
    r"assets/[\w.-]+\.(?:js|css|woff2?)|models/(?:pose_lite_v1\.task|LICENSE\.txt)|"
    r"mediapipe/(?:(?:LICENSE|NOTICE)\.txt|vision_wasm_(?:module_)?internal\.(?:js|wasm)))"
)


class Build(StaticFiles):
    async def get_response(self, path, scope):
        path = Path(path).as_posix()
        if path == ".":
            path = "index.html"
        if not ASSET.fullmatch(path):
            return Response(status_code=404)
        return await super().get_response(path, scope)


def create_demo():
    if not (DIST / "index.html").is_file():
        raise RuntimeError("Build the frontend first.")
    api = create_app(MockCoach(), voice=MockVoice())

    @api.middleware("http")
    async def protect(request: Request, call_next):
        response = await call_next(request)
        response.headers.update(
            {
                "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
                "Referrer-Policy": "no-referrer",
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": (
                    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; "
                    "style-src 'self'; connect-src 'self'; worker-src 'self'; "
                    "img-src 'self' data:; media-src 'self' blob:; font-src 'self'; "
                    "frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"
                ),
            }
        )
        return response

    api.mount("/", Build(directory=DIST))
    return api
