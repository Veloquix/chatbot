# @veloquix/chatbot-relay

The server side of a relayed Veloquix chat, for Node.

When the [chat widget](https://code.veloquix.com/Veloquix/chatbot#readme) is given a `sessionUrl`, it asks
*your* server for a session instead of asking Veloquix. Your route decides who is signed in; this package
opens the session with Veloquix in that person's name and hands you the answer to send back. No Veloquix
credential reaches the browser, and the bot and your agents see the person as verified.

## Install

```sh
npm config set @veloquix:registry https://code.veloquix.com/api/packages/Veloquix/npm/
npm install @veloquix/chatbot-relay
```

Node 18 or later. No dependencies.

## Use

```js
import express from "express";
import { ChatRelay } from "@veloquix/chatbot-relay";

const relay = new ChatRelay({
  endpoint: process.env.VELOQUIX_ENDPOINT,          // the chat endpoint, from the portal
  channelId: process.env.VELOQUIX_CHANNEL_ID,
  clientId: process.env.VELOQUIX_CLIENT_ID,         // your application's credentials, from the portal
  clientSecret: process.env.VELOQUIX_CLIENT_SECRET,
});

app.post("/chat/sessions", requireLogin, express.json(), async (req, res) => {
  const answer = await relay.openSession(req.body?.instanceId, {
    id: req.user.id,
    name: req.user.name,
    email: req.user.email,
  });
  res.status(answer.status).type(answer.contentType).send(answer.body);
});
```

Then point the widget at the route: `sessionUrl: "/chat/sessions"`. Make one relay and keep it; it holds the
application's token between requests.

The same three lines work anywhere there is a request and a response. In a Fetch-style handler (Next.js,
Hono, Bun):

```js
export async function POST(request) {
  const user = await signedInUser(request);
  const { instanceId } = await request.json();
  const answer = await relay.openSession(instanceId, { id: user.id, name: user.name });
  return new Response(answer.body, { status: answer.status, headers: { "Content-Type": answer.contentType } });
}
```

## What comes back

`openSession(instanceId, user)` takes the `instanceId` the widget sent (`null` to start a chat, or the id of
one to pick back up) and resolves with an answer to pass on as it is:

| `status` | |
| --- | --- |
| `200` | The session. The widget connects to it. |
| `400` | The chat has ended; the body says why, and the widget shows it. |
| `404` | The chat is gone, or was never this person's. The widget starts another. |

When the fault is on your side (the credentials are refused, the channel isn't yours or isn't a
*Backend only* channel) or Veloquix can't be reached, it rejects with a `ChatRelayError` instead. That is not
for the visitor: let it become a 500, where the widget says the chat is unavailable, and read the message in
your logs. `error.status` is what Veloquix answered with, when it answered.

## Who the chat is for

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
| `channelId` | required | The chat channel |
| `clientId`, `clientSecret` | required | Your application's credentials. Keep the secret in your server's secret store |
| `authority` | `https://auth.veloquix.com` | Where application tokens come from |
| `tokenProvider` | | Instead of the credentials: your own function returning an application token |
| `timeoutMs` | `10000` | How long to wait for Veloquix |
| `fetch` | | A `fetch` to use instead of the global one |

## Securing the route

The route acts for a signed-in user, so protect it like any other that does: the widget sends your cookies
with the request, so use `SameSite` cookies or a CSRF header (the widget's `prepareRequest` option adds
one).

## License

MIT. See [LICENSE](LICENSE).
