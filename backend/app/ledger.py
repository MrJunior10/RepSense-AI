"""One local disk. Authorize before dispatch and retain even uncertain spend."""

import hashlib
import os
import secrets
import sqlite3
import tempfile
import time
from collections.abc import Callable
from contextlib import closing, contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

# One reservation covers the entire bounded operation, including any polling.
OPERATIONS = {
    "coach": 40,
    "plan": 20,
    "plan/translate": 20,
    "plan/review": 1,
    "voice/sample": 4,
    "voice/discussion": 12,
    "voice/transcribe": 12,
    "voice/synthesize": 24,
    "exercises/search": 30,
    "plan/adapt": 20,
    "journal/dictate": 10,
    "import": 1,
    "academy/dub": 5,
    "companion/session": 1,
}
LIFETIME = 1200


def dub_allowance() -> int:
    """Shared ceiling for the live job limiter and hosted spending reservations."""
    raw = os.getenv("REPSENSE_DUB_MAX_JOBS", "3")
    if (
        len(raw) != 1
        or not raw.isascii()
        or not raw.isdecimal()
        or not 1 <= int(raw) <= OPERATIONS["academy/dub"]
    ):
        raise ValueError("REPSENSE_DUB_MAX_JOBS must be an integer from 1 to 5.")
    return int(raw)


class Denied(Exception):
    def __init__(self, status=429, *, limit=None):
        self.status = status
        self.limit = limit


@dataclass(frozen=True)
class Session:
    subject: str
    view: str
    expires: int


class Visitor(Session):
    """Anonymous browser identity, never a reviewer or Cowork principal."""


class AccessRepository(Protocol):
    def ready(self) -> None: ...
    def login(self, subject: str | None) -> str: ...
    def lookup(self, token: str) -> Session: ...
    def logout(self, token: str) -> None: ...
    def reserve(self, session: Session, operation: str) -> str: ...
    def finish(self, reservation: str, *, rejected: bool = False) -> None: ...


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def initialize(path: Path):
    # Explicit one-time operator action. The runtime never recreates a lost ledger.
    path.touch(mode=0o600, exist_ok=False)
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""
            BEGIN IMMEDIATE;
            CREATE TABLE control(id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL);
            INSERT INTO control VALUES(1,1);
            CREATE TABLE sessions(token TEXT PRIMARY KEY, subject TEXT UNIQUE, view TEXT UNIQUE, expires INTEGER);
            CREATE TABLE attempts(at INTEGER NOT NULL);
            CREATE TABLE usage(id TEXT PRIMARY KEY, subject TEXT, operation TEXT, at INTEGER, amount INTEGER, until INTEGER);
            PRAGMA user_version=1;
            COMMIT;
        """)


class Ledger:
    public_live = False

    def __init__(self, path: Path, budget: int, costs: dict[str, int], clock: Callable = time.time):
        if (
            not 0 < budget <= 1_100_000
            or not costs
            or not costs.keys() <= OPERATIONS.keys()
            or any(type(n) is not int or not 0 < n <= budget for n in costs.values())
        ):
            raise ValueError("Invalid spending policy.")
        self.uri = path.resolve().as_uri() + "?mode=rw"
        self.budget = budget
        self.costs = costs
        self.ceilings = OPERATIONS.copy()
        if "academy/dub" in costs:
            self.ceilings["academy/dub"] = dub_allowance()
        self.clock = clock

    @contextmanager
    def transaction(self):
        try:
            with closing(sqlite3.connect(self.uri, uri=True, timeout=0.25)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                if db.execute("PRAGMA user_version").fetchone() != (1,):
                    raise Denied(503)
                yield db
        except sqlite3.Error:
            raise Denied(503) from None

    def ready(self):
        with self.transaction() as db:
            db.execute("SELECT id,amount,until FROM usage LIMIT 1")
            db.execute("SELECT token FROM sessions LIMIT 1")
            db.execute("SELECT at FROM attempts LIMIT 1")
            if db.execute("SELECT enabled FROM control WHERE id=1").fetchone() != (1,):
                raise Denied(503)

    def login(self, subject):
        now = int(self.clock())
        token = secrets.token_hex(32)
        with self.transaction() as db:
            db.execute("DELETE FROM attempts WHERE at<=?", (now - 60,))
            if db.execute("SELECT count(*) FROM attempts").fetchone()[0] >= 10:
                raise Denied()
            db.execute("INSERT INTO attempts VALUES(?)", (now,))
            db.execute("DELETE FROM sessions WHERE expires<=?", (now,))
            if subject:
                db.execute(
                    "INSERT OR REPLACE INTO sessions VALUES(?,?,?,?)",
                    (digest(token), subject, secrets.token_hex(16), now + LIFETIME),
                )
        if not subject:
            raise Denied(401)
        return token

    def lookup(self, token):
        with self.transaction() as db:
            row = db.execute(
                "SELECT subject,view,expires FROM sessions WHERE token=? AND expires>?",
                (digest(token), int(self.clock())),
            ).fetchone()
            if not row:
                raise Denied(401)
            return Session(*row)

    def active(self, session):
        with self.transaction() as db:
            return bool(
                db.execute(
                    "SELECT 1 FROM sessions WHERE subject=? AND view=? AND expires>?",
                    (session.subject, session.view, int(self.clock())),
                ).fetchone()
            )

    def logout(self, token):
        with self.transaction() as db:
            db.execute("DELETE FROM sessions WHERE token=?", (digest(token),))

    def reserve(self, session, operation):
        amount = self.costs.get(operation)
        if not amount:
            raise Denied(403)
        subject = session.subject
        key = secrets.token_hex(16)
        with self.transaction() as db:
            now = int(self.clock())
            if db.execute("SELECT enabled FROM control WHERE id=1").fetchone() != (1,):
                raise Denied(503)
            if isinstance(session, Visitor):
                if not self.public_live:
                    raise Denied(403)
            elif not db.execute(
                "SELECT 1 FROM sessions WHERE subject=? AND view=? AND expires>?",
                (subject, session.view, now),
            ).fetchone():
                raise Denied(401)
            # Rejected local requests still count for abuse protection for one minute.
            db.execute("DELETE FROM usage WHERE amount=0 AND at<=?", (now - 60,))
            spent, day, user, active, busy, recent, person, count = db.execute(
                """
                SELECT coalesce(sum(amount),0),
                coalesce(sum(amount) FILTER(WHERE at>=?),0),
                coalesce(sum(amount) FILTER(WHERE subject=? AND at>=?),0),
                count(*) FILTER(WHERE until>?), count(*) FILTER(WHERE until>? AND subject=?),
                count(*) FILTER(WHERE at>?), count(*) FILTER(WHERE at>? AND subject=?),
                count(*) FILTER(WHERE operation=? AND amount>0 AND at>=?) FROM usage
            """,
                (
                    now - 86400,
                    subject,
                    now - 86400,
                    now,
                    now,
                    subject,
                    now - 60,
                    now - 60,
                    subject,
                    operation,
                    now - 86400 if self.public_live else 0,
                ),
            ).fetchone()
            if spent + amount > self.budget:
                raise Denied(limit="budget")
            if day + amount > 100_000:
                raise Denied(limit="day")
            if user + amount > (80_000 if isinstance(session, Visitor) else 40_000):
                raise Denied(limit="personal-day")
            if count >= self.ceilings[operation]:
                raise Denied(limit="feature-day" if self.public_live else "feature-total")
            if busy:
                raise Denied(limit="personal-busy")
            if active >= 2:
                raise Denied(limit="busy")
            if person >= 8:
                raise Denied(limit="personal-minute")
            if recent >= 16:
                raise Denied(limit="minute")
            db.execute(
                "INSERT INTO usage VALUES(?,?,?,?,?,?)",
                (key, subject, operation, now, amount, now + 240),
            )
        return key

    def finish(self, reservation, *, rejected=False):
        # Only a confirmed local rejection can release spend. Keep uncertain outcomes.
        with self.transaction() as db:
            if rejected:
                db.execute("UPDATE usage SET amount=0, until=0 WHERE id=?", (reservation,))
            else:
                db.execute("UPDATE usage SET until=0 WHERE id=?", (reservation,))


class TemporaryLedger(Ledger):
    """One explicitly acknowledged, time-limited process. Never recreate a missing DB."""

    def __init__(self, budget, costs, until, clock=time.time, *, public_live=False):
        self.public_live = public_live
        days = 14 if public_live else 1
        if not 0 < until - clock() <= days * 86400 or (not public_live and budget > 100_000):
            raise ValueError("Invalid temporary window or allowance.")
        self.until = until
        self.directory = tempfile.TemporaryDirectory(prefix="repsense-")
        path = Path(self.directory.name) / "review.db"
        super().__init__(path, budget, costs, clock)
        if public_live:
            self.ceilings.update({"plan/review": 10, "import": 5, "companion/session": 10})
        initialize(path)

    def check_window(self):
        if self.clock() >= self.until:
            raise Denied(403)

    def reserve(self, session, operation):
        self.check_window()
        return super().reserve(session, operation)


if __name__ == "__main__":
    import sys

    if len(sys.argv) != 2:
        raise SystemExit("Pass one new persistent database path.")
    initialize(Path(sys.argv[1]))
