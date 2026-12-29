"""Owner-only terminal diagnostic. No media, storage connections or job starts."""

import asyncio
import getpass
import json
import logging
import os
import re
import sys
import warnings
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import SecretStr

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app import academy
from app.jobs import Gateway

FIELDS = frozenset(
    "sig sv st se sp sr spr sip si skoid sktid skt ske sks skv saoid suoid scid ses "
    "rscc rscd rsce rscl rsct srt ss sdd snapshot versionid token signature expires "
    "access_token auth expiry key id policy key-pair-id awsaccesskeyid googleaccessid "
    "x-ms-blob-type x-ms-version".split()
) | {
    f"x-{provider}-{field}"
    for provider in ("amz", "goog")
    for field in (
        "algorithm",
        "credential",
        "date",
        "expires",
        "signedheaders",
        "signature",
        "security-token",
    )
}


def segment(part, jid):
    # Only fixed structural labels, never object names, identifiers or encoded bytes.
    if part == jid:
        return "{job}"
    if part in ("", "dubbing", "uploads", "upload", "input", "source", "jobs", "audio", "v1"):
        return part
    suffix = next((ext for ext in (".mp4", ".wav", ".mp3", ".m4a") if part.endswith(ext)), "")
    stem = part.removesuffix(suffix)
    shape = "{job}" if stem == jid else "{segment}"
    if jid in stem and stem != jid:
        shape = "{contains-job}"
    if ".." in part:
        shape += "{double-dot}"
    for char, label in (("%", "encoded"), (":", "colon"), ("+", "plus"), (" ", "space")):
        if char in part:
            shape += "{" + label + "}"
    return shape + suffix


def metadata(link, jid, *, upload=True):
    failures = []
    host_pin = "" if upload else academy.STUDIO_S3
    try:
        academy.signed(link, jid, host_pin, upload=upload)
    except academy.DubError as exc:
        failures.append(exc.reason.value)
    report = {
        "hostname": None,
        "scheme": None,
        "path_structure": None,
        "query_names": [],
        "validation_failures": failures,
    }
    if not isinstance(link, str):
        return report
    try:
        u = urlsplit(link)
        host = u.hostname or ""
    except ValueError:
        return report
    if len(host) <= 253 and re.fullmatch(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+", host):
        report["hostname"] = host
    if u.scheme in ("https", "http"):
        report["scheme"] = u.scheme
    report["path_structure"] = "/".join(segment(p, jid) for p in u.path.split("/")[:32])
    known = FIELDS | academy.S3_GET_FIELDS
    for field in u.query.split("&")[:41]:
        if field:
            name = field.partition("=")[0]
            report["query_names"].append(name if name.lower() in known else "{other}")
    # A host rejection can mask a second failure. Check syntax only, never trust the host.
    for check in (
        lambda: academy.check_signed_path(u, jid, upload),
        lambda: academy.check_signed_query(u, upload=upload),
    ):
        try:
            check()
        except academy.DubError as exc:
            if exc.reason.value not in failures:
                failures.append(exc.reason.value)
    return report


async def diagnose(gateway):
    jid, link = await academy.create_dub(gateway, "hi-IN")
    return metadata(link, jid)


def main():
    if sys.argv[1:] != ["--create-only"] or not all(
        s.isatty() for s in (sys.stdin, sys.stdout, sys.stderr)
    ):
        print("Requires an interactive terminal and --create-only.")
        return 2
    logging.disable(logging.CRITICAL)
    try:
        print("One live job creation only. No upload, start, polling or retry.")
        print("Expected INR 0 for zero media seconds. A separate creation fee is unconfirmed.")
        if input("Type CREATE ONCE to accept this uncertainty and proceed: ") != "CREATE ONCE":
            print("Cancelled before submission.")
            return 2
        os.environ["REPSENSE_MODE"] = "live"
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            key = SecretStr(getpass.getpass("Sarvam API key (hidden): "))
        if not re.fullmatch(r"[!-~]{1,1023}", key.get_secret_value()):
            print("Invalid key format. No request sent.")
            return 2
        output = json.dumps(asyncio.run(diagnose(Gateway(key))), indent=2)
        if key.get_secret_value().lower() in output.lower():
            print("Output withheld. Do not retry.")
            return 1
        print(output)
        return 0
    except academy.DubError as exc:
        print("Create stopped.", exc.reason.value, "Do not retry.")
    except (Exception, KeyboardInterrupt):
        print("Could not confirm the result. Do not retry.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
