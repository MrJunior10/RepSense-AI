import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.mock import MockCoach


@pytest.fixture
def client():
    with TestClient(create_app(MockCoach()), base_url="http://localhost") as c:
        yield c


def test_goal_preview_only(client):
    r = client.post(
        "/api/plan/intent",
        json={
            "action": "propose",
            "question": "Yesterday’s workout was too difficult. I have only 15 minutes today, no equipment, and I want something easier. Explain it in Bengali.",
        },
    )
    assert r.json() == {
        "action": "preview",
        "goal": None,
        "equipment": "none",
        "language": "bn",
        "minutes": 15,
        "easier": True,
    }
    assert client.get("/api/voice").json()["attempts"]["llm"] == 0


@pytest.mark.parametrize(
    "text",
    [
        "My knee hurts, make a strength plan",
        "Change my password",
        "Delete logs and build strength",
        "I want a 50 minute workout",
        "Make a 10 or 20 minute workout",
        "ব্যথা সহজ ব্যায়াম",
        "harder workout",
    ],
)
def test_unsafe_or_ambiguous(client, text):
    assert (
        client.post("/api/plan/intent", json={"question": text, "action": "propose"}).status_code
        == 422
    )


def test_untrusted_actions(client):
    for extra in [{"action": "erase"}, {"log": []}, {"model": "new"}, {"url": "example"}]:
        r = client.post(
            "/api/plan/intent", json={"action": "propose", "question": "Build strength", **extra}
        )
        assert r.status_code == 422


def test_local_bengali_digits(client):
    r = client.post(
        "/api/plan/intent", json={"action": "propose", "question": "বাংলায় ১৫ মিনিট সহজ ব্যায়াম"}
    )
    assert r.json()["language"] == "bn" and r.json()["minutes"] == 15 and r.json()["easier"]
