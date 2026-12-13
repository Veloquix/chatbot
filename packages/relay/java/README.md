# chatbot-relay

Open Veloquix chat sessions for signed-in users from your Java server.

## Install

Add the Veloquix Maven repository and set the dependency version to a published [release](https://code.veloquix.com/Veloquix/chatbot/releases).

```xml
<repositories>
  <repository>
    <id>veloquix</id>
    <url>https://code.veloquix.com/api/packages/Veloquix/maven</url>
  </repository>
</repositories>

<dependencies>
  <dependency>
    <groupId>com.veloquix</groupId>
    <artifactId>chatbot-relay</artifactId>
    <version>RELEASE_VERSION</version>
  </dependency>
</dependencies>
```

Requires Java 21 or later.

## Add the session route

Get the Relay channel ID and your BotRunner application's client ID and secret from the portal. Configure the relay with your Veloquix chat endpoint, such as `https://omni-ingress.live.veloquix.com`. Create the relay once so it can reuse the application token.

```java
import com.veloquix.chatbot.relay.ChatRelay;
import com.veloquix.chatbot.relay.ChatUser;
import com.veloquix.chatbot.relay.RelayAnswer;

ChatRelay relay = ChatRelay.builder()
    .endpoint(System.getenv("VELOQUIX_CHAT_ENDPOINT"))
    .channelId(System.getenv("VELOQUIX_CHANNEL_ID"))
    .clientId(System.getenv("VELOQUIX_CLIENT_ID"))
    .clientSecret(System.getenv("VELOQUIX_CLIENT_SECRET"))
    .build();
```

In your authenticated `POST /chat/sessions` handler, read `instanceId` (which may be null) from the request JSON and get the user's stable ID from their authenticated session.

```java
RelayAnswer answer = relay.openSession(instanceId, ChatUser.of(signedInUserId));
```

Send `answer.status()`, `answer.contentType()`, and `answer.body()` back to the browser. Set the widget's `sessionUrl` to `/chat/sessions`. The widget connects to the hub URL in the reply for chat messages.

See the [Relay setup guide](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/Relay.md) for route security, identity fields, and reply handling. See [`ChatRelay.Builder`](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/packages/relay/java/src/main/java/com/veloquix/chatbot/relay/ChatRelay.java) for advanced settings.

[MIT license](https://code.veloquix.com/Veloquix/chatbot/src/branch/trunk/LICENSE)
