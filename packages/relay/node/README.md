# @veloquix/chatbot-relay

Open Veloquix chat sessions for signed-in users from your Node server.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-relay
```

Requires Node 18 or later.

## Add the session route

Get the Relay channel ID and relay key from the portal. The portal shows the relay key once, when the channel is created. Keep it in your server's secret store. Configure the relay with your Veloquix chat endpoint, such as `https://omni-ingress.live.veloquix.com`. Create the relay once and reuse it.

This Express 5 example assumes your `requireLogin` middleware sets `req.user` and rejects requests from signed-out visitors.

```js
import express from "express";
import { ChatRelay } from "@veloquix/chatbot-relay";

const relay = new ChatRelay({
  endpoint: process.env.VELOQUIX_CHAT_ENDPOINT,
  channelId: process.env.VELOQUIX_CHANNEL_ID,
  relayKey: process.env.VELOQUIX_RELAY_KEY,
});

app.post("/chat/sessions", requireLogin, express.json(), async (req, res) => {
  const answer = await relay.openSession(req.body?.instanceId, { id: String(req.user.id) });
  res.status(answer.status).type(answer.contentType).send(answer.body);
});
```

Set the widget's `sessionUrl` to `/chat/sessions`. The widget connects to the hub URL in the reply for chat messages.

To use a BotRunner application instead, set `clientId` and `clientSecret` in place of `relayKey`.

See the [Relay setup guide](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md) for route security, identity fields, and reply handling. See [`ChatRelayOptions`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/relay/node/src/index.ts) for advanced settings.

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
