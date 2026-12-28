import hashlib
import json
from zipfile import ZipFile

import pytest
from fastapi.testclient import TestClient

import package_academy as package
from app import academy, demo
from app.jobs import Jobs
from app.main import create_app
from app.mock import MockCoach
from app.voice import RATE, wav


def test_private_pack_exact_members_and_clean_install(monkeypatch, tmp_path):
    root = tmp_path / "studio"
    folder = root / academy.BULBUL
    folder.mkdir(parents=True)
    pins = root / "pins.json"
    monkeypatch.setattr(academy, "PINS", pins)
    monkeypatch.setattr(academy, "MEDIA", root)
    hashes = {}
    for i, name in enumerate(package.FILES):
        data = wav(bytes([1 + i, 0]) * RATE)
        (folder / name).write_bytes(data)
        hashes[name[:-4]] = hashlib.sha256(data).hexdigest()
    (folder / "backup.wav").write_bytes(b"exclude")
    pins.write_text(json.dumps({"edition": academy.BULBUL, "sha256": hashes}))
    bundle = tmp_path / "pack.zip"
    package.pack(bundle)
    with pytest.raises(FileExistsError):
        package.pack(bundle)
    monkeypatch.setattr(academy, "MEDIA", tmp_path / "clean")
    package.install(bundle)
    package.install(bundle)
    for key in hashes:
        assert academy.source(key) == (folder / (key + ".wav")).read_bytes()
    with ZipFile(bundle, "a") as archive:
        assert len(archive.namelist()) == 4
        archive.writestr("../unexpected.wav", data)
    with pytest.raises(ValueError):
        package.install(bundle)
    (academy.MEDIA / academy.BULBUL / "press.wav").write_bytes(b"invalid")
    with pytest.raises(ValueError):
        package.installed()


def test_fresh_checkout_preview_and_strict_audio(monkeypatch, tmp_path):
    monkeypatch.setattr(academy, "MEDIA", tmp_path / "without-audio")
    monkeypatch.setattr(demo, "DIST", tmp_path)
    (tmp_path / "index.html").write_text("test preview")
    (tmp_path / "unexpected.txt").write_text("hidden")
    for name in ("sprint", "squat", "unlisted"):
        (tmp_path / f"{name}.webp").write_bytes(b"synthetic")
    monkeypatch.setenv("REPSENSE_MODE", "live")
    with TestClient(demo.create_demo(), base_url="http://localhost") as client:
        home = client.get("/")
        assert home.text == "test preview"
        assert "frame-ancestors 'none'" in home.headers["content-security-policy"]
        assert client.get("/unexpected.txt").status_code == 404
        assert client.get("/unlisted.webp").status_code == 404
        for name in ("sprint", "squat"):
            assert client.get(f"/{name}.webp").headers["content-type"] == "image/webp"
        assert client.get("/", headers={"host": "untrusted.invalid"}).status_code == 400
        assert client.get("/api/voice").json()["mode"] == "mock"
        assert client.get("/api/health").headers["X-RepSense-Academy"] == "tone"
        for key in academy.HASHES:
            assert academy.pcm(client.get("/api/academy/source/" + key).content)
        (academy.MEDIA / academy.BULBUL).mkdir(parents=True)
        assert client.get("/api/academy/source/press").status_code == 503
    monkeypatch.setattr(academy, "MEDIA", tmp_path / "also-missing")
    # Exercise a live job registry without a gateway or a network provider.
    with TestClient(
        create_app(MockCoach(), jobs=Jobs("live", {}, {})), base_url="http://localhost"
    ) as client:
        assert client.get("/api/academy/source/press").status_code == 503
        assert (
            client.post("/api/academy/dub", json={"lesson": "press", "target": "hi-IN"}).status_code
            == 503
        )
