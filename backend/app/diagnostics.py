"""Bounded, display-safe fields for the manual Sarvam check only."""

import re
from dataclasses import dataclass

import httpx


def token_usage(raw: object) -> dict[str, int | None]:
    """Only expose bounded integer counters. A missing count differs from zero."""
    usage = raw if isinstance(raw, dict) else {}
    details = usage.get("completion_tokens_details")

    def count(value: object) -> int | None:
        # Reject booleans, strings and numbers outside the model's 128K context.
        return value if type(value) is int and 0 <= value <= 131_072 else None

    return {
        "prompt_tokens": count(usage.get("prompt_tokens")),
        "completion_tokens": count(usage.get("completion_tokens")),
        "total_tokens": count(usage.get("total_tokens")),
        "reasoning_tokens": count(details.get("reasoning_tokens"))
        if isinstance(details, dict)
        else None,
    }


@dataclass(frozen=True, slots=True)
class Diagnostic:
    source: str
    message: str
    upstream_status: int | None = None
    code: str | None = None
    request_id: str | None = None


_CODE = re.compile(r"[a-zA-Z][a-zA-Z0-9_.-]{0,63}")
_REQUEST_ID = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}")
_PRIVATE = re.compile(
    r"authorization|bearer|api[-_ ]?(?:subscription[-_ ]?)?key|password|secret|"
    r"cookie|access[-_ ]?token|credential|(?:^|\W)(?:sk|pk)[_-]|://|@",
    re.IGNORECASE,
)


def _identifier(value: object, pattern: re.Pattern, key: str) -> str | None:
    if not isinstance(value, str) or not pattern.fullmatch(value):
        return None
    if key.casefold() in value.casefold():
        return None
    if value != "invalid_api_key_error" and _PRIVATE.search(value):
        return None
    return value


def request_id(response: httpx.Response, key: str) -> str | None:
    return _identifier(response.headers.get("x-request-id"), _REQUEST_ID, key)


def _message(value: object, key: str, question: str) -> str:
    if not isinstance(value, str) or not value.strip():
        return "No usable upstream error message."
    # Reject the whole field on suspicious input. Never truncate a credential into a prefix.
    if (
        len(value) > 300
        or not value.isascii()
        or not value.isprintable()
        or key.casefold() in value.casefold()
        or question.casefold() in value.casefold()
        or _PRIVATE.search(value)
        or re.search(r"[a-zA-Z0-9_./+=-]{32,}|[{}<>\\]", value)
    ):
        return "[redacted]"
    return value.strip()


def http_failure(response: httpx.Response, key: str, question: str) -> Diagnostic:
    """Only the documented v2 error object is eligible for display."""
    try:
        data = response.json() if len(response.content) <= 32768 else None
    except (ValueError, RecursionError):
        data = None
    error = data.get("error") if isinstance(data, dict) else None
    if not isinstance(error, dict):
        error = {}
    return Diagnostic(
        source="upstream HTTP response",
        upstream_status=response.status_code,
        code=_identifier(error.get("code"), _CODE, key),
        message=_message(error.get("message"), key, question),
        request_id=_identifier(error.get("request_id"), _REQUEST_ID, key)
        or request_id(response, key),
    )
