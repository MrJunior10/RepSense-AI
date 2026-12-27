"""Unregistered read-only MCP tool for a future reviewed connector host.

The host must authenticate both actions, supply a trusted per-session subject,
and obtain consent against the exact snapshot. No public route or datastore.
"""

import asyncio
import secrets
import time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Weekly(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)
    schema_id: Literal["repsense.week.v1"] = Field(alias="schema")
    fictional: bool
    currentPlannedSessions: Literal[2, 3] | None = None
    loggedSessions: int = Field(ge=0, le=7)
    loggedMinutes: int | None = Field(default=None, ge=0, le=1260)
    reflection: str | None = Field(default=None, min_length=1, max_length=300)

    @model_validator(mode="after")
    def totals(self):
        if (
            self.loggedMinutes is not None
            and not self.loggedSessions <= self.loggedMinutes <= self.loggedSessions * 180
        ):
            raise ValueError("Inconsistent log")
        if self.reflection and (not self.reflection.isprintable() or not self.reflection.strip()):
            raise ValueError("Invalid reflection")
        return self


TOOL = {
    "name": "reviewed_week",
    "description": "Read one approved weekly summary once.",
    "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    "annotations": {"readOnlyHint": True, "openWorldHint": False},
}


class WeeklyGrant:
    """Ephemeral single-use grant. Create on one event loop per authenticated session."""

    def __init__(self, subject: bytes, snapshot: Weekly, *, confirmed: bool):
        if (
            confirmed is not True
            or not isinstance(subject, bytes)
            or not subject
            or not isinstance(snapshot, Weekly)
        ):
            raise PermissionError
        self.subject = subject
        self.snapshot: Weekly | None = Weekly.model_validate(snapshot.model_dump(by_alias=True))
        self.until = time.monotonic() + 60
        self.expiry = asyncio.get_running_loop().call_later(60, self.discard)

    def discard(self):
        self.snapshot = None
        self.expiry.cancel()

    def call(self, subject: bytes, name: str, arguments: dict):
        if (
            not self.snapshot
            or not secrets.compare_digest(self.subject, subject)
            or time.monotonic() >= self.until
            or name != TOOL["name"]
            or arguments != {}
        ):
            raise PermissionError
        week = self.snapshot
        self.discard()
        return {
            "structuredContent": week.model_dump(by_alias=True, exclude_none=True),
            "content": [
                {"type": "text", "text": week.model_dump_json(by_alias=True, exclude_none=True)}
            ],
        }
