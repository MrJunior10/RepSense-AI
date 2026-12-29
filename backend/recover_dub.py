"""Owner-only GET of an existing Hindi export. Never create, start or re-export."""

import asyncio
import getpass
import importlib
import json
import logging
import os
import re
import sys
import warnings
from pathlib import Path

import httpx
from pydantic import SecretStr

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import academy
from app.jobs import Gateway
from diagnose_dub import metadata


async def recover(gateway, jid, report, *, decode=academy.export_pcm, progress=None):
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,96}", jid):
        raise ValueError
    response = await gateway.request("GET", f"{academy.BASE}/{jid}/export-status?limit=10")
    exports = academy.result(response, jid)["exports"]
    if not isinstance(exports, list) or len(exports) > 10:
        raise ValueError
    matches = [
        item
        for item in exports
        if item.get("target_language") == "hi-IN"
        and item.get("export_type") == "audio"
        and item.get("status") == "completed"
        and item.get("is_stale") is False
    ]
    if len(matches) != 1:
        print("No unique completed, fresh Hindi audio export. No download attempted.")
        return None
    link = matches[0]["download_url"]
    data = metadata(link, jid, upload=False)
    names = set(data["query_names"])
    data["additional_vs_upload"] = sorted(names - academy.S3_FIELDS)
    data["absent_vs_upload"] = sorted(academy.S3_FIELDS - names)
    report(data)
    if data["validation_failures"]:
        return None
    url = academy.signed(link, jid, academy.STUDIO_S3, upload=False)
    if progress:
        progress("download")
    raw = await gateway.request("GET", url, storage=True, limit=5_000_000)
    if progress:
        progress("audio")
    return decode(raw)


def decode_held(raw):
    # Never output bytes, arbitrary chunk text, storage headers or exception messages.
    wav = raw[:4] == b"RIFF" and raw[8:12] == b"WAVE"
    kind = "WAV" if wav else "other"
    if raw.startswith(b"ID3") or (len(raw) > 1 and raw[0] == 255 and raw[1] & 224 == 224):
        kind = "MPEG candidate"
    elif raw[4:8] == b"ftyp":
        kind = "MP4 candidate"
    elif raw.startswith(b"fLaC"):
        kind = "FLAC"
    print("Download complete.", len(raw), "bytes.", kind)
    if wav:
        print("RIFF length matches:", int.from_bytes(raw[4:8], "little") == len(raw) - 8)
        if raw[12:16] == b"fmt " and len(raw) >= 36:
            import struct

            codec, channels, rate, _, _, bits = struct.unpack_from("<HHIIHH", raw, 20)
            print("WAV format:", codec, "channels:", channels, "Hz:", rate, "bits:", bits)
    while True:
        try:
            return academy.export_pcm(raw)
        except Exception:
            print("Audio validation stopped. Bytes held in memory. Keep this window open.")
            if input("After a local decoder fix type RECHECK, or Enter to discard: ") != "RECHECK":
                return None
            importlib.reload(academy)


def main():
    if sys.argv[1:] != ["--existing"] or not all(
        s.isatty() for s in (sys.stdin, sys.stdout, sys.stderr)
    ):
        print("Requires an interactive terminal and --existing.")
        return 2
    logging.disable(logging.CRITICAL)
    stage = "input"

    def progress(value):
        nonlocal stage
        stage = value
        print("Stage:", stage)

    try:
        print("Existing job only. One status GET and at most one audio GET. No new dub.")
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            jid = getpass.getpass("Completed Sarvam job ID only (hidden): ").strip()
            if not re.fullmatch(r"[A-Za-z0-9_-]{1,96}", jid):
                print("Invalid job ID. No request sent.")
                return 2
            os.environ["REPSENSE_MODE"] = "live"
            key = SecretStr(getpass.getpass("Sarvam API key (hidden): "))
        if not re.fullmatch(r"[!-~]{1,1023}", key.get_secret_value()):
            print("Invalid key format. No request sent.")
            return 2

        def show(data, secret=key, identifier=jid):
            output = json.dumps(data, indent=2)
            if secret.get_secret_value().lower() in output.lower() or identifier in output:
                raise ValueError
            print("Hindi audio export completed and fresh.")
            print(output)

        progress("export status")
        audio = asyncio.run(recover(Gateway(key), jid, show, decode=decode_held, progress=progress))
        del show, key, jid
        if audio is None:
            return 1
        progress("RepSense playback")
        print("Validated PCM WAV in memory. No more provider requests.")
        while True:
            try:
                from recovery_player import play

                play(audio)
                return 0
            except Exception:
                print("RepSense player unavailable. WAV still held in memory.")
                action = input(
                    "Type PLAY for Windows playback, OPEN to reopen, or Enter to close: "
                )
                if action == "OPEN":
                    continue
                if action == "PLAY":
                    import winsound

                    try:
                        winsound.PlaySound(audio, winsound.SND_MEMORY | winsound.SND_NODEFAULT)
                    except RuntimeError:
                        print("Windows playback failed.")
                else:
                    return 1
    except academy.DubError as exc:
        print(stage, exc.reason.value, exc.status or "")
    except httpx.TimeoutException:
        print(stage, "timeout")
    except httpx.TransportError:
        print(stage, "network or TLS error")
    except httpx.InvalidURL:
        print(stage, "invalid request URL")
    except ValueError:
        print(stage, "response contract, encoding or size rejected")
    except (Exception, KeyboardInterrupt):
        print(stage, "interrupted or unexpected local failure. No new job requested.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
