# veloquix-chatbot-relay

The server side of a relayed Veloquix chat, for Python.

When the [chat widget](https://code.veloquix.com/Veloquix/chatbot#readme) is given a `sessionUrl`, it asks
*your* server for a session instead of asking Veloquix. Your route decides who is signed in; this package
opens the session with Veloquix in that person's name and hands you the answer to send back. No Veloquix
credential reaches the browser, and the bot and your agents see the person as verified.

## Install

```sh
pip install --extra-index-url https://code.veloquix.com/api/packages/Veloquix/pypi/simple/ veloquix-chatbot-relay
```

Python 3.11 or later. Nothing but the standard library.

## Use

With FastAPI:

```python
import os

from fastapi import Depends, FastAPI, Response
from pydantic import BaseModel
from veloquix_chatbot_relay import ChatRelay, ChatUser

relay = ChatRelay(
    endpoint=os.environ["VELOQUIX_ENDPOINT"],  # the chat endpoint, from the portal
    channel_id=os.environ["VELOQUIX_CHANNEL_ID"],
    client_id=os.environ["VELOQUIX_CLIENT_ID"],  # your application's credentials, from the portal
    client_secret=os.environ["VELOQUIX_CLIENT_SECRET"],
)
app = FastAPI()


class SessionRequest(BaseModel):
    instanceId: str | None = None


@app.post("/chat/sessions")
def chat_session(asked: SessionRequest, user: User = Depends(signed_in_user)) -> Response:
    answer = relay.open_session(asked.instanceId, ChatUser(id=user.id, name=user.name, email=user.email))
    return Response(answer.body, status_code=answer.status, media_type=answer.content_type)
```

Then point the widget at the route: `sessionUrl: "/chat/sessions"`. Make one relay and keep it; it holds the
application's token between requests and is safe to share between threads. The call blocks while it talks to
Veloquix, so in an async framework run it in a worker thread (FastAPI does that for a plain `def` route, as
above).

The same goes anywhere there is a request and a response. In Flask:

```python
@app.post("/chat/sessions")
@login_required
def chat_session():
    asked = request.get_json(silent=True) or {}
    answer = relay.open_session(asked.get("instanceId"), ChatUser(id=current_user.id, name=current_user.name))
    return Response(answer.body, status=answer.status, mimetype=answer.content_type)
```

## What comes back

`open_session(instance_id, user)` takes the `instanceId` the widget sent (`None` to start a chat, or the id
of one to pick back up) and returns an answer to pass on as it is:

| `status` | |
| --- | --- |
| `200` | The session. The widget connects to it. |
| `400` | The chat has ended; the body says why, and the widget shows it. |
| `404` | The chat is gone, or was never this person's. The widget starts another. |

When the fault is on your side (the credentials are refused, the channel isn't yours or isn't a
*Backend only* channel) or Veloquix can't be reached, it raises `ChatRelayError` instead. That is not for
the visitor: let it become a 500, where the widget says the chat is unavailable, and read the message in
your logs. `error.status` is what Veloquix answered with, when it answered.

## Who the chat is for

`ChatUser`, or a plain mapping with the same keys:

| | |
| --- | --- |
| `id` | Required. A stable id for the person in your own system, up to 200 characters. |
| `name`, `email`, `phone`, `locale` | Optional. |
| `attributes` | Optional: up to 32 more things the bot or an agent should know, as strings. |

Veloquix ties the person to the chat: asking for the same chat as someone else gets a 404, so one visitor
can't pick up another's conversation.

## Options

| | | |
| --- | --- | --- |
| `endpoint` | required | The Veloquix chat endpoint for your region |
| `channel_id` | required | The chat channel |
| `client_id`, `client_secret` | required | Your application's credentials. Keep the secret in your server's secret store |
| `authority` | `https://auth.veloquix.com` | Where application tokens come from |
| `token_provider` | | Instead of the credentials: your own callable returning an application token |
| `timeout` | `10.0` | How long to wait for Veloquix, in seconds |
| `transport` | | Sends the requests instead of `urllib`: `(method, url, headers, body, timeout) -> (status, text)` |

## Securing the route

The route acts for a signed-in user, so protect it like any other that does: the widget sends your cookies
with the request, so use `SameSite` cookies or a CSRF header (the widget's `prepareRequest` option adds
one).

## License

MIT. See [LICENSE](LICENSE).
