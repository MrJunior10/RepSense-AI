"""Owner-only, single-batch Academy authoring. Never imported by the server."""

import asyncio
import getpass
import hashlib
import json
import logging
import os
import sys
import warnings
from pathlib import Path

from pydantic import SecretStr

# Run with -I so PYTHONPATH and the current directory cannot shadow the project.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import academy
from app.voice import RATE, SarvamVoice, SpeechRequest, VoiceError, VoiceSettings, validate_wav

TUTORIALS = Path(__file__).resolve().parents[1] / "frontend/src/planner/tutorials.json"
# Pin just the reviewed English fields. Never synthesize translations or caller input.
SCRIPTS = {
    "press": "9f7f3cae7bed39eaa1e61bf51c0f6bd12166fa683d633a62c759ed502dbb2c01",
    "heel": "e4223a994e936da3a66130529ea7372cb1edbf038ec4ce7058ad7610d7d4179e",
    "roll": "7c3f3c23724a8350261011522f4340a4f0f9049a0aa93f2c851dd776177f174d",
}
SETTINGS = VoiceSettings.checked("bulbul:v3", "shubh")


class StopBatch(Exception):
    """Only fixed, local messages may be shown to the operator."""


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def preflight() -> dict[str, SpeechRequest]:
    if json.loads(academy.PINS.read_bytes()) != academy.ORIGINAL:
        raise StopBatch("The original edition is not active. No new batch allowed.")
    if (academy.MEDIA / academy.BULBUL).exists():
        raise StopBatch("An earlier batch exists. Check its files and usage. No repeat allowed.")
    tutorials = json.loads(TUTORIALS.read_bytes())
    if tutorials.keys() != SCRIPTS.keys() or SCRIPTS.keys() != academy.HASHES.keys():
        raise StopBatch("Unexpected lesson set.")
    requests = {}
    for name, expected in SCRIPTS.items():
        text = tutorials[name]["script"]
        if digest(text.encode("utf-8")) != expected:
            raise StopBatch("English script changed. Review it before authoring.")
        academy.source(name)
        requests[name] = SpeechRequest(mode="live", language="en", text=text)
    return requests


def save_new(path: Path, data: bytes):
    with path.open("xb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    if path.read_bytes() != data:
        raise StopBatch("Disk verification failed.")


def verify_audio(raw: bytes) -> float:
    # Never silently truncate, remove metadata or re-encode a generated master.
    if len(raw) > 500_000 or not 2 * RATE <= len(raw) - 44 <= 16 * RATE:
        raise StopBatch("Source size or duration outside Academy limits. Inspect the staged WAV.")
    if validate_wav(raw, recording=False) != raw:
        raise StopBatch("Noncanonical WAV. Review the preserved file and provenance before use.")
    if academy.pcm(raw, 8) != raw:
        raise StopBatch("Incompatible Academy WAV.")
    samples = memoryview(raw)[44:].cast("h")
    if max(samples) - min(samples) < 256 or sum(abs(x) >= 128 for x in samples) < RATE // 20:
        raise StopBatch("Insufficient audio signal. Inspect the staged WAV.")
    return len(samples) / RATE


async def generate(provider: SarvamVoice):
    requests = preflight()
    folder = academy.MEDIA / academy.BULBUL
    # Exclusive directory is also a durable one-shot reservation. Even an
    # interrupted or uncertain submission cannot be replayed by rerunning.
    folder.mkdir(exist_ok=False)
    backup = folder / "originals"
    backup.mkdir()
    for name, expected in academy.HASHES.items():
        original = (academy.MEDIA / f"{name}.wav").read_bytes()
        if digest(original) != expected:
            raise StopBatch("Original changed before backup.")
        save_new(backup / f"{name}.wav", original)
    pins = academy.PINS
    previous = pins.read_bytes()
    if json.loads(previous) != academy.ORIGINAL:
        raise StopBatch("Edition changed before generation.")
    save_new(backup / pins.name, previous)
    save_new(backup / TUTORIALS.name, TUTORIALS.read_bytes())

    hashes = {}
    for index, (name, request) in enumerate(requests.items(), start=1):
        if index > 3:
            raise StopBatch("Request ceiling reached.")
        print(f"Submitting {name} ({index}/3).", flush=True)
        raw = await provider.synthesize_original(request)
        save_new(folder / f"{name}.wav", raw)
        duration = verify_audio(raw)
        checksum = digest(raw)
        if checksum in hashes.values():
            raise StopBatch("Duplicate audio for distinct lessons.")
        hashes[name] = checksum
        print(f"{name} verified, {duration:.3f} s, SHA-256 {checksum}")

    for name, checksum in hashes.items():
        audio = academy.verified_source(folder, hashes, name)
        if digest(audio) != checksum:
            raise StopBatch("Source verification failed.")
    if (
        pins.read_bytes() != previous
        or TUTORIALS.read_bytes() != (backup / TUTORIALS.name).read_bytes()
    ):
        raise StopBatch("Inputs changed during authoring. The new edition was not selected.")
    manifest = {"edition": academy.BULBUL, "sha256": hashes}
    staged = folder / "validated.json"
    save_new(staged, (json.dumps(manifest, indent=2) + "\n").encode("ascii"))
    staged.replace(pins)
    print("All three sources activated. Check usage and listen to each before any dubbing.")


def main() -> int:
    if sys.argv[1:] != ["--generate"] or not all(
        stream.isatty() for stream in (sys.stdin, sys.stdout, sys.stderr)
    ):
        print("Requires an interactive console and explicit --generate.")
        return 2
    logging.disable(logging.CRITICAL)
    try:
        preflight()
        print("Bulbul v3, Shubh, English. Up to 3 billed requests, 237 characters total.")
        print("Confirm script rights, workspace retention and sufficient credits. No dubbing.")
        if input("Type GENERATE to authorize this batch: ") != "GENERATE":
            print("Cancelled before submission.")
            return 2
        # The opt-in applies only to this process. Never source a key from the environment.
        os.environ["REPSENSE_MODE"] = "live"
        os.environ["REPSENSE_VOICE"] = "on"
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            key = SecretStr(getpass.getpass("Sarvam API key (hidden): "))
        if not key.get_secret_value() or not all("!" <= c <= "~" for c in key.get_secret_value()):
            raise StopBatch("Invalid key format. No requests sent.")
        asyncio.run(generate(SarvamVoice(key, SETTINGS)))
        return 0
    except StopBatch as exc:
        print(str(exc))
    except VoiceError as exc:
        print("Synthesis stopped. Local speech error", exc.status)
    except (KeyboardInterrupt, Exception):
        print("Stopped. Check the local assets, console and file permissions.")
    print("No automatic retries. Check the active edition and provider usage before taking action.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
