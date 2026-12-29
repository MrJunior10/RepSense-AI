"""Offline private Academy transport. The checkout's pins are the trust anchor."""

import argparse
import base64
import hashlib
import json
import tempfile
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile, ZipInfo

from app import academy

FILES = ("press.wav", "heel.wav", "roll.wav")
MANIFEST = "academy_sources.json"


def validate(files: dict[str, bytes]) -> None:
    pins = json.loads(academy.PINS.read_bytes())
    if pins["edition"] != academy.BULBUL or json.loads(files[MANIFEST]) != pins:
        raise ValueError("Unexpected Academy edition")
    if set(pins["sha256"]) != set(academy.HASHES):
        raise ValueError("Incomplete pins")
    for name in FILES:
        raw = files[name]
        if len(raw) > 500000 or hashlib.sha256(raw).hexdigest() != pins["sha256"][name[:-4]]:
            raise ValueError("Unexpected audio")
        academy.pcm(raw, 8)


def installed():
    folder = academy.MEDIA / academy.BULBUL
    files = {MANIFEST: academy.PINS.read_bytes()}
    for name in FILES:
        with (folder / name).open("rb") as file:
            files[name] = file.read(500001)
    validate(files)
    return files


def mounted(folder=Path("/etc/secrets")):
    """Render text mounts, pinned in full before any lesson becomes available."""
    files = {MANIFEST: academy.PINS.read_bytes()}
    for name in FILES:
        with (folder / (name + ".b64")).open("rb") as file:
            encoded = file.read(670001)
        if len(encoded) > 670000:
            raise ValueError("Unexpected media size")
        files[name] = base64.b64decode(encoded.strip(), validate=True)
    validate(files)
    return {name[:-4]: academy.pcm(files[name], 8) for name in FILES}


def pack(path: Path):
    files = installed()
    with ZipFile(path, "x") as archive:
        for name, raw in files.items():
            archive.writestr(ZipInfo(name), raw)


def install(path: Path):
    if path.stat().st_size > 1550000:
        raise ValueError("Unexpected package size")
    with ZipFile(path) as archive:
        if sorted(archive.namelist()) != sorted([MANIFEST, *FILES]):
            raise ValueError("Unexpected package contents")
        if any(
            info.compress_type != ZIP_STORED or info.file_size > 500000
            for info in archive.infolist()
        ):
            raise ValueError("Unexpected member")
        files = {name: archive.read(name) for name in [MANIFEST, *FILES]}
    validate(files)
    destination = academy.MEDIA / academy.BULBUL
    if destination.exists():
        installed()  # idempotent only if all three already match
        return
    academy.MEDIA.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=academy.MEDIA) as staging:
        folder = Path(staging) / academy.BULBUL
        folder.mkdir()
        for name in FILES:
            (folder / name).write_bytes(files[name])
        folder.rename(destination)
    installed()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["pack", "install", "verify"])
    args = parser.parse_args()
    private = Path(__file__).resolve().parent / ".tmp"
    package = private / "academy-private.zip"
    try:
        if args.action == "pack":
            private.mkdir(exist_ok=True)
            pack(package)
        elif args.action == "install":
            install(package)
        installed()
    except Exception:
        raise SystemExit(
            "Academy check failed. Check the private edition, pins and destination."
        ) from None
    print("Verified all three English Bulbul v3 Shubh WAVs against the checkout.")
    if args.action != "verify":
        print("Private package SHA-256", hashlib.sha256(package.read_bytes()).hexdigest())
