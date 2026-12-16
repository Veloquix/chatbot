"""The server side of a relayed Veloquix chat.

The chat widget, given a ``sessionUrl``, asks your server for a session instead of asking Veloquix.
Your route works out who is signed in and hands that to :meth:`ChatRelay.open_session`, which opens
the session with Veloquix in that person's name and gives you the answer to send back::

    relay = ChatRelay(endpoint=ENDPOINT, channel_id=CHANNEL_ID, relay_key=RELAY_KEY)

    @app.post("/chat/sessions")
    def chat_session(body: dict, user: User = Depends(signed_in_user)) -> Response:
        answer = relay.open_session(body.get("instanceId"), ChatUser(id=user.id, name=user.name))
        return Response(answer.body, status_code=answer.status, media_type=answer.content_type)

It needs nothing but the standard library.
"""

from __future__ import annotations

import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

__all__ = ["ChatRelay", "ChatRelayError", "ChatUser", "RelayAnswer", "Transport"]

DEFAULT_AUTHORITY = "https://auth.veloquix.com"
_DEFAULT_HUB_PATH = "/v1/webchat/hub"
_GUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE)

Transport = Callable[[str, str, Mapping[str, str], bytes, float], tuple[int, str]]
"""Sends one request: ``(method, url, headers, body, timeout)`` to ``(status, text)``.

The default uses :mod:`urllib`. Pass your own to go through a proxy, a session, or a test double.
"""


@dataclass(frozen=True)
class ChatUser:
    """Who the chat is for, as your server knows them. The bot and your agents see this as verified."""

    id: str
    """A stable id for the person in your own system. Required; up to 200 characters."""
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    locale: str | None = None
    """BCP-47, for example ``en-US``."""
    attributes: Mapping[str, str] | None = None
    """Anything else the bot or an agent should know. Up to 32 entries."""


@dataclass(frozen=True)
class RelayAnswer:
    """What to send back to the widget: write all three to your response as they are."""

    status: int
    body: str
    """JSON, already serialized."""
    content_type: str = "application/json"


class ChatRelayError(Exception):
    """Something is wrong on your side of the relay, or Veloquix could not be reached.

    The configuration, the relay key or the channel are at fault, not the visitor: let it become
    a 500, and read it in your logs. ``status`` is what Veloquix answered with, when it answered.
    """

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


def _urllib_transport(
    method: str, url: str, headers: Mapping[str, str], body: bytes, timeout: float
) -> tuple[int, str]:
    request = urllib.request.Request(url, data=body, headers=dict(headers), method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as refusal:
        return refusal.code, refusal.read().decode("utf-8", "replace")


def _answer(status: int, payload: Mapping[str, Any]) -> RelayAnswer:
    return RelayAnswer(status, json.dumps(payload, separators=(",", ":")))


def _parse(text: str) -> dict[str, Any] | None:
    try:
        parsed = json.loads(text)
    except ValueError:
        return None
    return parsed if isinstance(parsed, dict) else None


def _clip(text: str) -> str:
    return text.strip()[:300]


class ChatRelay:
    """Opens chat sessions with Veloquix for the people your server has signed in.

    Make one and keep it: it is safe to share between threads, and holds the application's token
    between calls when you use one.

    :param endpoint: the Veloquix chat endpoint for your deployment.
    :param channel_id: the chat channel's id.
    :param relay_key: the channel's relay key (``wcb_…``). The portal shows it once, when the
        channel is created, and can rotate it. Keep it in your server's secret store.
    :param client_id: instead of ``relay_key``, your application's client id, from the portal.
    :param client_secret: instead of ``relay_key``, your application's client secret. Keep it in
        your server's secret store.
    :param authority: where application tokens come from. Not used with ``relay_key``.
    :param token_provider: instead of ``relay_key``, your own way of getting an application token.
    :param timeout: how long to wait for Veloquix, in seconds.
    :param transport: sends the requests, instead of :mod:`urllib`.
    """

    def __init__(
        self,
        *,
        endpoint: str,
        channel_id: str,
        relay_key: str | None = None,
        client_id: str | None = None,
        client_secret: str | None = None,
        authority: str = DEFAULT_AUTHORITY,
        token_provider: Callable[[], str] | None = None,
        timeout: float = 10.0,
        transport: Transport | None = None,
    ) -> None:
        if not endpoint:
            raise ChatRelayError(
                "endpoint is required: the Veloquix chat endpoint for your deployment."
            )
        if not _GUID.match(channel_id or ""):
            raise ChatRelayError(f'channel_id "{channel_id}" is not a channel id.')
        if not relay_key and token_provider is None and not (client_id and client_secret):
            raise ChatRelayError(
                "relay_key is required: the channel's relay key, from the portal. "
                "(Or client_id and client_secret, or token_provider, to use an application.)"
            )
        self._endpoint = endpoint.rstrip("/")
        self._channel_id = channel_id
        self._relay_key = relay_key or ""
        self._client_id = client_id or ""
        self._client_secret = client_secret or ""
        self._authority = authority.rstrip("/")
        self._token_provider = token_provider
        self._timeout = timeout
        self._transport = transport or _urllib_transport
        self._lock = threading.Lock()
        self._token: str | None = None
        self._token_expires = 0.0

    def open_session(self, instance_id: str | None, user: ChatUser | Mapping[str, Any]) -> RelayAnswer:
        """Open a chat for ``user``, or pick ``instance_id`` back up, and return the answer for the widget.

        The answer is 200 with the session, 400 when the chat has ended (with the reason), or 404
        when it is gone or was never this person's. Raises :class:`ChatRelayError` when the fault is
        on your side or Veloquix is unreachable.
        """
        sent_user = _wire(user)
        picks_up = bool(instance_id)
        if picks_up and not _GUID.match(str(instance_id)):
            # Not something Veloquix ever issued: as good as gone, and not worth asking about.
            return _answer(404, {})

        body = json.dumps({"instanceId": instance_id if picks_up else None, "user": sent_user}).encode()
        url = f"{self._endpoint}/v1/webchat/{self._channel_id}/vouched-sessions"
        if self._relay_key:
            # The key is the whole credential: no token to ask for, and none to renew when it is
            # refused.
            status, text = self._post(url, body, {"X-WebChat-Token": self._relay_key})
        else:
            status, text = self._post(url, body, self._authorization(fresh=False))
            if status == 401:
                # The token may have been revoked or outlived its welcome: once more with a new one.
                status, text = self._post(url, body, self._authorization(fresh=True))

        if status == 200:
            ticket = _parse(text)
            if ticket is None or not isinstance(ticket.get("instanceId"), str):
                raise ChatRelayError("Veloquix answered without a session.", 200)
            if not isinstance(ticket.get("hubUrl"), str):
                # So the widget needs nothing but your route to find its way.
                hub_path = str(ticket.get("hubPath") or _DEFAULT_HUB_PATH).lstrip("/")
                ticket["hubUrl"] = f"{self._endpoint}/{hub_path}"
            return _answer(200, ticket)
        if status == 400:
            reason = (_parse(text) or {}).get("reason")
            if isinstance(reason, str):
                return _answer(400, {"reason": reason})
            raise ChatRelayError(f"Veloquix would not take the request (400): {_clip(text)}", 400)
        if status in (403, 404):
            if picks_up:
                # Gone, or someone else's: either way this person has no such chat, and the widget
                # starts another.
                return _answer(404, {})
            if status == 404:
                raise ChatRelayError(
                    "No Relay channel with this ID was found (404). Check channel_id and endpoint, "
                    "and confirm the channel uses Relay.",
                    404,
                )
            raise ChatRelayError(f"Veloquix refused to open a chat on this channel (403): {_clip(text)}", 403)
        if status == 401:
            if self._relay_key:
                raise ChatRelayError(
                    "Veloquix refused the relay key (401). Check relay_key, or rotate the key on "
                    "the channel in the portal.",
                    401,
                )
            raise ChatRelayError(
                "Veloquix refused the application's token (401). Check the client id and secret, "
                "and that the application belongs to the channel's account.",
                401,
            )
        raise ChatRelayError(f"The chat service failed ({status}): {_clip(text)}", status)

    def _authorization(self, *, fresh: bool) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._bearer(fresh=fresh)}"}

    def _bearer(self, *, fresh: bool) -> str:
        if self._token_provider is not None:
            return self._token_provider()
        with self._lock:
            if not fresh and self._token is not None and self._token_expires > time.monotonic():
                return self._token
            self._token = None
            form = urllib.parse.urlencode(
                {
                    "grant_type": "client_credentials",
                    "client_id": self._client_id,
                    "client_secret": self._client_secret,
                }
            ).encode()
            headers = {"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"}
            status, text = self._send("POST", f"{self._authority}/connect/token", headers, form)
            granted = _parse(text) or {}
            token = granted.get("access_token")
            if status != 200 or not isinstance(token, str):
                why = granted.get("error_description") or granted.get("error") or _clip(text)
                raise ChatRelayError(
                    f"Veloquix would not issue a token for the application ({status}): {why}", status
                )
            expires_in = granted.get("expires_in")
            seconds = float(expires_in) if isinstance(expires_in, int | float) else 300.0
            # Renewed a minute early, so a token is never used in its last moments.
            self._token, self._token_expires = token, time.monotonic() + max(seconds - 60.0, 0.0)
            return token

    def _post(self, url: str, body: bytes, credential: Mapping[str, str]) -> tuple[int, str]:
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            **credential,
        }
        return self._send("POST", url, headers, body)

    def _send(self, method: str, url: str, headers: Mapping[str, str], body: bytes) -> tuple[int, str]:
        try:
            return self._transport(method, url, headers, body, self._timeout)
        except ChatRelayError:
            raise
        except Exception as failure:
            origin = "{0.scheme}://{0.netloc}".format(urllib.parse.urlsplit(url))
            raise ChatRelayError(f"Veloquix could not be reached at {origin}: {failure}") from failure


def _wire(user: ChatUser | Mapping[str, Any]) -> dict[str, Any]:
    """Return the user as Veloquix takes it: the id, and whatever else was actually given."""
    given: Mapping[str, Any] = (
        user
        if isinstance(user, Mapping)
        else {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "phone": user.phone,
            "locale": user.locale,
            "attributes": user.attributes,
        }
    )
    identifier = given.get("id")
    if not isinstance(identifier, str) or not identifier.strip():
        raise ChatRelayError("user.id is required: who is this chat for?")
    sent: dict[str, Any] = {"id": identifier}
    for key in ("name", "email", "phone", "locale"):
        value = given.get(key)
        if isinstance(value, str) and value:
            sent[key] = value
    attributes = given.get("attributes")
    if isinstance(attributes, Mapping) and attributes:
        sent["attributes"] = {str(key): str(value) for key, value in attributes.items()}
    return sent
