from __future__ import annotations

import json
import urllib.parse
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import pytest

from veloquix_chatbot_relay import ChatRelay, ChatRelayError, ChatUser

SPEC = json.loads((Path(__file__).parents[4] / "spec" / "relay.json").read_text(encoding="utf-8"))
ENDPOINT = "https://chat.example"
AUTHORITY = "https://auth.example"
TICKET = {
    "status": 200,
    "json": {"instanceId": "2b1e6c1a-9f4d-4c8e-8a21-3d5f7b9c0e11", "hubPath": "/v1/webchat/hub"},
}


class Veloquix:
    """A stand-in for Veloquix: the token endpoint, and the chat endpoint answering as scripted."""

    def __init__(self, upstream: list[dict[str, Any]]) -> None:
        self.upstream = upstream
        self.tokens: list[dict[str, str]] = []
        self.sessions: list[dict[str, Any]] = []

    def __call__(
        self, method: str, url: str, headers: Mapping[str, str], body: bytes, timeout: float
    ) -> tuple[int, str]:
        assert method == "POST"
        if url == AUTHORITY + SPEC["token"]["path"]:
            self.tokens.append(dict(urllib.parse.parse_qsl(body.decode())))
            return 200, json.dumps(SPEC["token"]["response"]).replace("{n}", str(len(self.tokens)))
        self.sessions.append({"url": url, "headers": dict(headers), "body": json.loads(body)})
        scripted = self.upstream[len(self.sessions) - 1]
        return scripted["status"], json.dumps(scripted["json"]) if "json" in scripted else scripted.get(
            "text", ""
        )


def relay_for(fake: Veloquix, **overrides: Any) -> ChatRelay:
    options = {
        "endpoint": ENDPOINT + "/",
        "channel_id": SPEC["options"]["channelId"],
        "client_id": SPEC["options"]["clientId"],
        "client_secret": SPEC["options"]["clientSecret"],
        "authority": AUTHORITY,
        "transport": fake,
    }
    return ChatRelay(**{**options, **overrides})


@pytest.mark.parametrize("case", SPEC["cases"], ids=lambda case: case["name"])
def test_spec(case: dict[str, Any]) -> None:
    fake = Veloquix(case["upstream"])
    relay = relay_for(fake)

    if "error" in case:
        with pytest.raises(ChatRelayError) as raised:
            relay.open_session(case["instanceId"], case["user"])
        assert case["error"]["says"] in str(raised.value)
        assert raised.value.status == case["error"].get("status")
    else:
        answer = relay.open_session(case["instanceId"], case["user"])
        expected = json.loads(json.dumps(case["answer"]["json"]).replace("{endpoint}", ENDPOINT))
        assert answer.status == case["answer"]["status"]
        assert answer.content_type == "application/json"
        assert json.loads(answer.body) == expected

    assert len(fake.sessions) == len(case["upstream"])
    assert len(fake.tokens) == case.get("tokens", 1 if case["upstream"] else 0)
    assert all(token == SPEC["token"]["form"] for token in fake.tokens)
    if fake.sessions:
        last = fake.sessions[-1]
        assert last["url"] == ENDPOINT + SPEC["path"].replace("{channelId}", SPEC["options"]["channelId"])
        assert last["headers"]["Authorization"] == "Bearer " + case.get("bearer", "token-1")
        assert last["headers"]["Content-Type"] == "application/json"
        if "request" in case:
            assert last["body"] == case["request"]


@pytest.mark.parametrize("case", SPEC["relayKey"]["cases"], ids=lambda case: case["name"])
def test_spec_with_a_relay_key(case: dict[str, Any]) -> None:
    keyed = SPEC["relayKey"]
    fake = Veloquix(case["upstream"])
    relay = ChatRelay(
        endpoint=ENDPOINT + "/",
        channel_id=keyed["options"]["channelId"],
        relay_key=keyed["options"]["relayKey"],
        authority=AUTHORITY,
        transport=fake,
    )

    if "error" in case:
        with pytest.raises(ChatRelayError) as raised:
            relay.open_session(case["instanceId"], case["user"])
        assert case["error"]["says"] in str(raised.value)
        assert raised.value.status == case["error"].get("status")
    else:
        answer = relay.open_session(case["instanceId"], case["user"])
        expected = json.loads(json.dumps(case["answer"]["json"]).replace("{endpoint}", ENDPOINT))
        assert answer.status == case["answer"]["status"]
        assert json.loads(answer.body) == expected

    assert fake.tokens == []
    assert len(fake.sessions) == len(case["upstream"])
    last = fake.sessions[-1]
    assert last["url"] == ENDPOINT + SPEC["path"].replace("{channelId}", keyed["options"]["channelId"])
    assert last["headers"][keyed["header"]] == keyed["options"]["relayKey"]
    assert "Authorization" not in last["headers"]
    if "request" in case:
        assert last["body"] == case["request"]


def test_uses_the_relay_key_rather_than_the_application_when_given_both() -> None:
    keyed = SPEC["relayKey"]
    fake = Veloquix([TICKET])
    relay_for(fake, relay_key=keyed["options"]["relayKey"]).open_session(None, ChatUser(id="u-1"))
    assert fake.tokens == []
    assert fake.sessions[0]["headers"][keyed["header"]] == keyed["options"]["relayKey"]
    assert "Authorization" not in fake.sessions[0]["headers"]


def test_asks_for_a_token_once_and_keeps_it() -> None:
    fake = Veloquix([TICKET, TICKET, TICKET])
    relay = relay_for(fake)
    for identifier in ("u-1", "u-2", "u-3"):
        relay.open_session(None, ChatUser(id=identifier))
    assert len(fake.tokens) == 1
    assert len(fake.sessions) == 3


def test_takes_the_user_as_a_dataclass_and_leaves_out_what_is_empty() -> None:
    fake = Veloquix([TICKET])
    relay_for(fake).open_session(None, ChatUser(id="u-1", name="Ada", email="", attributes={"plan": "pro"}))
    assert fake.sessions[0]["body"] == {
        "instanceId": None,
        "user": {"id": "u-1", "name": "Ada", "attributes": {"plan": "pro"}},
    }


def test_uses_your_own_token_when_you_bring_one() -> None:
    fake = Veloquix([TICKET])
    relay = ChatRelay(
        endpoint=ENDPOINT,
        channel_id=SPEC["options"]["channelId"],
        token_provider=lambda: "my-own-token",
        transport=fake,
    )
    relay.open_session(None, ChatUser(id="u-1"))
    assert fake.tokens == []
    assert fake.sessions[0]["headers"]["Authorization"] == "Bearer my-own-token"


def test_says_so_when_no_token_is_issued() -> None:
    def refusing(
        method: str, url: str, headers: Mapping[str, str], body: bytes, timeout: float
    ) -> tuple[int, str]:
        return 401, '{"error":"invalid_client","error_description":"The client credentials are invalid."}'

    relay = relay_for(Veloquix([]), transport=refusing)
    with pytest.raises(ChatRelayError, match=r"would not issue a token.*client credentials are invalid"):
        relay.open_session(None, ChatUser(id="u-1"))


def test_says_so_when_veloquix_cannot_be_reached() -> None:
    def offline(
        method: str, url: str, headers: Mapping[str, str], body: bytes, timeout: float
    ) -> tuple[int, str]:
        raise OSError("connection refused")

    relay = relay_for(Veloquix([]), transport=offline)
    with pytest.raises(ChatRelayError, match=r"could not be reached at https://auth\.example"):
        relay.open_session(None, ChatUser(id="u-1"))


def test_will_not_be_built_without_what_it_needs() -> None:
    channel = SPEC["options"]["channelId"]
    with pytest.raises(ChatRelayError, match="endpoint is required"):
        ChatRelay(endpoint="", channel_id=channel, client_id="a", client_secret="b")
    with pytest.raises(ChatRelayError, match="not a channel id"):
        ChatRelay(endpoint=ENDPOINT, channel_id="support", client_id="a", client_secret="b")
    with pytest.raises(ChatRelayError, match=r"^relay_key is required.*client_id and client_secret"):
        ChatRelay(endpoint=ENDPOINT, channel_id=channel)
    with pytest.raises(ChatRelayError, match="relay_key is required"):
        ChatRelay(endpoint=ENDPOINT, channel_id=channel, client_id="only-half")
