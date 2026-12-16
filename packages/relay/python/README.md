# veloquix-chatbot-relay

Open Veloquix chat sessions for signed-in users from your Python server.

## Install

```sh
pip install --extra-index-url https://code.veloquix.com/api/packages/Veloquix/pypi/simple/ veloquix-chatbot-relay
```

Requires Python 3.11 or later.

## Add the session route

Get the Relay channel ID and relay key from the portal. The portal shows the relay key once, when the channel is created. Keep it in your server's secret store. Configure the relay with your Veloquix chat endpoint, such as `https://omni-ingress.live.veloquix.com`. Create the relay once and reuse it.

This FastAPI example assumes your `signed_in_user` dependency returns the authenticated user and rejects requests from signed-out visitors. Use a synchronous `def` route so FastAPI runs the blocking relay call in a worker thread.

```python
import os

from fastapi import Depends, FastAPI, Response
from pydantic import BaseModel
from veloquix_chatbot_relay import ChatRelay, ChatUser

app = FastAPI()
relay = ChatRelay(
    endpoint=os.environ["VELOQUIX_CHAT_ENDPOINT"],
    channel_id=os.environ["VELOQUIX_CHANNEL_ID"],
    relay_key=os.environ["VELOQUIX_RELAY_KEY"],
)


class SessionRequest(BaseModel):
    instanceId: str | None = None


@app.post("/chat/sessions")
def chat_session(asked: SessionRequest, user=Depends(signed_in_user)) -> Response:
    answer = relay.open_session(asked.instanceId, ChatUser(id=str(user.id)))
    return Response(answer.body, status_code=answer.status, media_type=answer.content_type)
```

Set the widget's `sessionUrl` to `/chat/sessions`. The widget connects to the hub URL in the reply for chat messages.

To use a BotRunner application instead, set `client_id` and `client_secret` in place of `relay_key`.

See the [Relay setup guide](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md) for route security, identity fields, and reply handling. See [`ChatRelay`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/relay/python/src/veloquix_chatbot_relay/__init__.py) for advanced settings.

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
