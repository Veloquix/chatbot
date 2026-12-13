# @veloquix/chatbot-relay

Open Veloquix chat sessions for signed-in users from your Node server.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-relay
```

Requires Node 18 or later.

## Add the session route

Get the Relay channel ID and your BotRunner application's client ID and secret from the portal. Configure the relay with your Veloquix chat endpoint, such as `https://omni-ingress.live.veloquix.com`. Create the relay once so it can reuse the application token.

This Express 5 example assumes your `requireLogin` middleware sets `req.user` and rejects requests from signed-out visitors.

```js
import express from "express";
import { ChatRelay } from "@veloquix/chatbot-relay";

const relay = new ChatRelay({
  endpoint: process.env.VELOQUIX_CHAT_ENDPOINT,
  channelId: process.env.VELOQUIX_CHANNEL_ID,
  clientId: process.env.VELOQUIX_CLIENT_ID,
  clientSecret: process.env.VELOQUIX_CLIENT_SECRET,
});

app.post("/chat/sessions", requireLogin, express.json(), async (req, res) => {
  const answer = await relay.openSession(req.body?.instanceId, { id: String(req.user.id) });
  res.status(answer.status).type(answer.contentType).send(answer.body);
});
```

Set the widget's `sessionUrl` to `/chat/sessions`. The widget connects to the hub URL in the reply for chat messages.

See the [Relay setup guide](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md) for route security, identity fields, and reply handling. See [`ChatRelayOptions`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/relay/node/src/index.ts) for advanced settings.

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
