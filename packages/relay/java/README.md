# chatbot-relay

The server side of a relayed Veloquix chat, for Java.

When the [chat widget](https://code.veloquix.com/Veloquix/chatbot#readme) is given a `sessionUrl`, it asks
*your* server for a session instead of asking Veloquix. Your route decides who is signed in; this package
opens the session with Veloquix in that person's name and hands you the answer to send back. No Veloquix
credential reaches the browser, and the bot and your agents see the person as verified.

## Install

```xml
<repository>
  <id>veloquix</id>
  <url>https://code.veloquix.com/api/packages/Veloquix/maven</url>
</repository>

<dependency>
  <groupId>com.veloquix</groupId>
  <artifactId>chatbot-relay</artifactId>
  <version>…</version>
</dependency>
```

Java 21 or later. It uses the JDK's HTTP client, and Jackson for JSON.

## Use

```java
import com.veloquix.chatbot.relay.ChatRelay;
import com.veloquix.chatbot.relay.ChatUser;
import com.veloquix.chatbot.relay.RelayAnswer;

ChatRelay relay = ChatRelay.builder()
    .endpoint(System.getenv("VELOQUIX_ENDPOINT"))            // the chat endpoint, from the portal
    .channelId(System.getenv("VELOQUIX_CHANNEL_ID"))
    .clientId(System.getenv("VELOQUIX_CLIENT_ID"))           // your application's credentials, from the portal
    .clientSecret(System.getenv("VELOQUIX_CLIENT_SECRET"))
    .build();
```

In your route, whatever serves it, read the `instanceId` the widget sent, say who is signed in, and write
the answer back. With the JDK's own HTTP server:

```java
ObjectMapper json = new ObjectMapper();

server.createContext("/chat/sessions", exchange -> {
    Account account = signedIn(exchange);   // yours
    String instanceId = json.readTree(exchange.getRequestBody()).path("instanceId").asText(null);

    RelayAnswer answer = relay.openSession(
        instanceId, ChatUser.of(account.id()).name(account.name()).email(account.email()));

    byte[] body = answer.body().getBytes(StandardCharsets.UTF_8);
    exchange.getResponseHeaders().set("Content-Type", answer.contentType());
    exchange.sendResponseHeaders(answer.status(), body.length);
    try (OutputStream out = exchange.getResponseBody()) {
        out.write(body);
    }
});
```

In Spring, the last part is `ResponseEntity.status(answer.status()).contentType(MediaType.APPLICATION_JSON).body(answer.body())`.

Then point the widget at the route: `sessionUrl: "/chat/sessions"`. Make one relay and keep it; it holds the
application's token between requests and is safe to share between threads.

## What comes back

`openSession(instanceId, user)` takes the `instanceId` the widget sent (`null` to start a chat, or the id of
one to pick back up) and returns a `RelayAnswer` to pass on as it is:

| `status()` | |
| --- | --- |
| `200` | The session. The widget connects to it. |
| `400` | The chat has ended; the body says why, and the widget shows it. |
| `404` | The chat is gone, or was never this person's. The widget starts another. |

When the fault is on your side (the credentials are refused, the channel isn't yours or isn't a
*Backend only* channel) or Veloquix can't be reached, it throws `ChatRelayException` instead. That is not
for the visitor: let it become a 500, where the widget says the chat is unavailable, and read the message
in your logs. `status()` on the exception is what Veloquix answered with, or null when it didn't.

## Who the chat is for

`ChatUser.of(id)`, then whatever else you know:

| | |
| --- | --- |
| `of(id)` | Required. A stable id for the person in your own system, up to 200 characters. |
| `name`, `email`, `phone`, `locale` | Optional. |
| `attribute(key, value)` | Optional: up to 32 more things the bot or an agent should know. |

Veloquix ties the person to the chat: asking for the same chat as someone else gets a 404, so one visitor
can't pick up another's conversation.

## Options

| | | |
| --- | --- | --- |
| `endpoint` | required | The Veloquix chat endpoint for your region |
| `channelId` | required | The chat channel |
| `clientId`, `clientSecret` | required | Your application's credentials. Keep the secret in your server's secret store |
| `authority` | `https://auth.veloquix.com` | Where application tokens come from |
| `tokenProvider` | | Instead of the credentials: your own supplier of an application token |
| `timeout` | ten seconds | How long to wait for Veloquix |
| `transport` | | Sends the requests instead of the JDK's HTTP client |

## Securing the route

The route acts for a signed-in user, so protect it like any other that does: the widget sends your cookies
with the request, so use `SameSite` cookies or a CSRF header (the widget's `prepareRequest` option adds
one).

## License

MIT. See [LICENSE](LICENSE).
