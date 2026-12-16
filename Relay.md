# Set up a Relay channel

Create a **Relay** channel in the portal. The portal shows the channel's relay key (`wcb_…`) once, when the channel is created. Keep it in your server's secret store. You can rotate it on the channel in the portal. Keep the Veloquix chat endpoint (for example, `https://omni-ingress.live.veloquix.com`) in your server configuration. The [widget setup](README.md#relay) only needs the channel ID and your session route.

| Server | Relay package |
| --- | --- |
| Node.js | [`@veloquix/chatbot-relay`](packages/relay/node/README.md) |
| Python | [`veloquix-chatbot-relay`](packages/relay/python/README.md) |
| Go | [`code.veloquix.com/veloquix/chatbot/packages/relay/go`](packages/relay/go/README.md) |
| .NET | [`Veloquix.Chatbot.Relay`](packages/relay/dotnet/README.md) |
| Java | [`com.veloquix:chatbot-relay`](packages/relay/java/README.md) |

## Open a session from your server

Here's the route in Express. Use your application's login and CSRF middleware for `requireLogin` and `checkCsrf`.

```js
import { ChatRelay } from "@veloquix/chatbot-relay";

const relay = new ChatRelay({
  endpoint: process.env.VELOQUIX_CHAT_ENDPOINT,
  channelId: process.env.VELOQUIX_CHANNEL_ID,
  relayKey: process.env.VELOQUIX_RELAY_KEY,
});

app.post("/chat/sessions", requireLogin, express.json(), checkCsrf, async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  try {
    const answer = await relay.openSession(req.body?.instanceId, {
      id: String(req.user.id),
      name: req.user.name,
      email: req.user.email,
    });
    res.status(answer.status).type(answer.contentType).send(answer.body);
  } catch (error) {
    next(error);
  }
});
```

The relay key is a server secret. Never send it to the browser.

Use a stable ID from your authenticated user record. The bot receives `identity=verified` and `user.id`, plus any name, email, phone, locale, or custom attributes you supply. Veloquix binds the session to that user.

The widget posts `{ instanceId, channelId }`. An `instanceId` of `null` starts a chat, and an existing ID asks to resume one. A route serving multiple channels should check the requested channel against its server-side configuration.

## Configure the browser request

The widget includes cookies by default. If your route is on another origin, configure CORS to allow credentials from your site's origin. Set `prepareRequest` in JavaScript if your route requires a CSRF header.

```js
VeloquixChatbot.init({
  channelId: "CHANNEL-ID",
  sessionUrl: "/chat/sessions",
  prepareRequest: (_url, init) => {
    const headers = new Headers(init.headers);
    headers.set("X-CSRF-Token", csrfToken());
    return { ...init, headers };
  },
});
```

If your front end uses its own API client, pass `openSession(instanceId)` in place of `sessionUrl` and return the session ticket.

## Implement your own route

1. Call `POST {endpoint}/v1/webchat/{channelId}/vouched-sessions` with `{ instanceId, user }`. Send the relay key in the `X-WebChat-Token` header. Take `user` from your authenticated server session.
2. On success, return Veloquix's ticket with an absolute `hubUrl` built from the endpoint and its `hubPath`. The browser uses this URL and the instance ID to connect directly to Veloquix.

Return a 400 with the upstream `reason` when the chat has ended. Return 404 for an unknown or expired session or a resume request refused with 403. The widget starts a new chat after a 404. Handle other upstream failures as server errors. A 401 means Veloquix refused the relay key: check it, or rotate it on the channel in the portal.

## Use an application instead of a relay key

A BotRunner application's client ID and secret also work. Set `clientId` and `clientSecret` in place of `relayKey`. The Relay package then gets an application token from `https://auth.veloquix.com/connect/token` with the OAuth client credentials grant and sends it as a bearer token.

The [session fixtures](spec/relay.json) give the requests and responses the widget and the Relay packages test against.
