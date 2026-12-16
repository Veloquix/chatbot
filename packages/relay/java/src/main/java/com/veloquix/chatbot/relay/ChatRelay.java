package com.veloquix.chatbot.relay;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * The server side of a relayed Veloquix chat.
 *
 * <p>The chat widget, given a {@code sessionUrl}, asks your server for a session instead of asking
 * Veloquix. Your route works out who is signed in and hands that to {@link #openSession}, which opens the
 * session with Veloquix in that person's name and gives you the answer to send back.
 *
 * <pre>{@code
 * ChatRelay relay = ChatRelay.builder()
 *     .endpoint(endpoint)
 *     .channelId(channelId)
 *     .relayKey(relayKey)
 *     .build();
 *
 * RelayAnswer answer = relay.openSession(instanceId, ChatUser.of(account.id()).name(account.name()));
 * // write answer.status(), answer.contentType() and answer.body() to your response
 * }</pre>
 *
 * <p>Make one and keep it: it is safe to share between threads, and holds the application's token between
 * calls when you use one.
 */
public final class ChatRelay {

    /** Where application tokens come from unless the builder says otherwise. */
    public static final String DEFAULT_AUTHORITY = "https://auth.veloquix.com";

    private static final String DEFAULT_HUB_PATH = "/v1/webchat/hub";
    private static final Pattern GUID =
            Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", Pattern.CASE_INSENSITIVE);
    private static final ObjectMapper JSON = new ObjectMapper();

    private final String endpoint;
    private final String channelId;
    private final String relayKey;
    private final String clientId;
    private final String clientSecret;
    private final String authority;
    private final Supplier<String> tokenProvider;
    private final RelayTransport transport;

    private final Object tokenLock = new Object();
    private String token;
    private Instant tokenExpires = Instant.MIN;

    private ChatRelay(Builder builder) {
        if (builder.endpoint == null || builder.endpoint.isEmpty()) {
            throw new ChatRelayException(
                    "endpoint is required: the Veloquix chat endpoint for your deployment.");
        }
        if (builder.channelId == null || !GUID.matcher(builder.channelId).matches()) {
            throw new ChatRelayException("channelId \"" + builder.channelId + "\" is not a channel id.");
        }
        if (isEmpty(builder.relayKey)
                && builder.tokenProvider == null
                && (isEmpty(builder.clientId) || isEmpty(builder.clientSecret))) {
            throw new ChatRelayException(
                    "relayKey is required: the channel's relay key, from the portal. "
                            + "(Or clientId and clientSecret, or tokenProvider, to use an application.)");
        }
        this.endpoint = trimEnd(builder.endpoint);
        this.channelId = builder.channelId;
        this.relayKey = builder.relayKey;
        this.clientId = builder.clientId;
        this.clientSecret = builder.clientSecret;
        this.authority = trimEnd(isEmpty(builder.authority) ? DEFAULT_AUTHORITY : builder.authority);
        this.tokenProvider = builder.tokenProvider;
        this.transport = builder.transport != null ? builder.transport : jdkTransport(builder.timeout);
    }

    /**
     * Starts describing a relay.
     *
     * @return a builder
     */
    public static Builder builder() {
        return new Builder();
    }

    /**
     * Opens a chat for the user, or picks one back up, and returns the answer for the widget: 200 with the
     * session, 400 when the chat has ended (with the reason), 404 when it is gone or was never this
     * person's.
     *
     * @param instanceId the chat to pick back up, as the widget sent it; null or empty starts one
     * @param user who the chat is for
     * @return what to send back to the widget
     * @throws ChatRelayException when the fault is on your side, or Veloquix is unreachable
     */
    public RelayAnswer openSession(String instanceId, ChatUser user) {
        if (user == null || user.id() == null || user.id().isBlank()) {
            throw new ChatRelayException("user.id is required: who is this chat for?");
        }
        boolean picksUp = !isEmpty(instanceId);
        if (picksUp && !GUID.matcher(instanceId).matches()) {
            // Not something Veloquix ever issued: as good as gone, and not worth asking about.
            return new RelayAnswer(404, "{}");
        }

        ObjectNode asked = JSON.createObjectNode();
        asked.put("instanceId", picksUp ? instanceId : null);
        asked.set("user", wire(user));
        String body = asked.toString();
        String url = endpoint + "/v1/webchat/" + channelId + "/vouched-sessions";

        boolean keyed = !isEmpty(relayKey);
        RelayTransport.Response response = post(url, body, false);
        // A relay key is the whole credential: there is no token to renew when it is refused.
        if (response.status() == 401 && !keyed) {
            // The token may have been revoked or outlived its welcome: once more with a new one.
            response = post(url, body, true);
        }
        int status = response.status();
        String text = response.body() == null ? "" : response.body();

        switch (status) {
            case 200 -> {
                ObjectNode ticket = parse(text);
                if (ticket == null || !ticket.path("instanceId").isTextual()) {
                    throw new ChatRelayException("Veloquix answered without a session.", 200);
                }
                if (!ticket.path("hubUrl").isTextual()) {
                    // So the widget needs nothing but your route to find its way.
                    String hubPath = ticket.path("hubPath").isTextual() ? ticket.path("hubPath").asText() : DEFAULT_HUB_PATH;
                    ticket.put("hubUrl", endpoint + "/" + hubPath.replaceFirst("^/+", ""));
                }
                return new RelayAnswer(200, ticket.toString());
            }
            case 400 -> {
                ObjectNode refusal = parse(text);
                if (refusal != null && refusal.path("reason").isTextual()) {
                    return new RelayAnswer(400, JSON.createObjectNode().put("reason", refusal.path("reason").asText()).toString());
                }
                throw new ChatRelayException("Veloquix would not take the request (400): " + clip(text), 400);
            }
            case 403, 404 -> {
                if (picksUp) {
                    // Gone, or someone else's: either way this person has no such chat, and the widget starts another.
                    return new RelayAnswer(404, "{}");
                }
                throw status == 404
                        ? new ChatRelayException(
                                "No Relay channel with this ID was found (404). Check channelId and endpoint, "
                                        + "and confirm the channel uses Relay.",
                                404)
                        : new ChatRelayException("Veloquix refused to open a chat on this channel (403): " + clip(text), 403);
            }
            case 401 -> throw keyed
                    ? new ChatRelayException(
                            "Veloquix refused the relay key (401). Check relayKey, or rotate the key on the "
                                    + "channel in the portal.",
                            401)
                    : new ChatRelayException(
                            "Veloquix refused the application's token (401). Check the client id and secret, "
                                    + "and that the application belongs to the channel's account.",
                            401);
            default -> throw new ChatRelayException("The chat service failed (" + status + "): " + clip(text), status);
        }
    }

    private RelayTransport.Response post(String url, String body, boolean fresh) {
        Map<String, String> headers = !isEmpty(relayKey)
                ? Map.of(
                        "Content-Type", "application/json",
                        "Accept", "application/json",
                        "X-WebChat-Token", relayKey)
                : Map.of(
                        "Content-Type", "application/json",
                        "Accept", "application/json",
                        "Authorization", "Bearer " + bearer(fresh));
        return send(url, headers, body);
    }

    private String bearer(boolean fresh) {
        if (tokenProvider != null) {
            return tokenProvider.get();
        }
        synchronized (tokenLock) {
            if (!fresh && token != null && tokenExpires.isAfter(Instant.now())) {
                return token;
            }
            token = null;
            String form = "grant_type=client_credentials"
                    + "&client_id=" + URLEncoder.encode(clientId, StandardCharsets.UTF_8)
                    + "&client_secret=" + URLEncoder.encode(clientSecret, StandardCharsets.UTF_8);
            Map<String, String> headers =
                    Map.of("Content-Type", "application/x-www-form-urlencoded", "Accept", "application/json");
            RelayTransport.Response response = send(authority + "/connect/token", headers, form);

            ObjectNode granted = parse(response.body());
            String issued = granted != null && granted.path("access_token").isTextual() ? granted.path("access_token").asText() : "";
            if (response.status() != 200 || issued.isEmpty()) {
                String why = granted == null ? clip(response.body()) : granted.path("error_description").asText(granted.path("error").asText(clip(response.body())));
                throw new ChatRelayException(
                        "Veloquix would not issue a token for the application (" + response.status() + "): " + why,
                        response.status());
            }
            long seconds = granted.path("expires_in").isNumber() ? granted.path("expires_in").asLong() : 300;
            // Renewed a minute early, so a token is never used in its last moments.
            token = issued;
            tokenExpires = Instant.now().plusSeconds(Math.max(seconds - 60, 0));
            return issued;
        }
    }

    private RelayTransport.Response send(String url, Map<String, String> headers, String body) {
        try {
            return transport.post(url, headers, body);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw unreachable(url, interrupted);
        } catch (IOException | RuntimeException failure) {
            if (failure instanceof ChatRelayException already) {
                throw already;
            }
            throw unreachable(url, failure);
        }
    }

    private static ChatRelayException unreachable(String url, Exception failure) {
        URI target = URI.create(url);
        String origin = target.getScheme() + "://" + target.getAuthority();
        return new ChatRelayException("Veloquix could not be reached at " + origin + ": " + failure.getMessage(), null, failure);
    }

    /** The user as Veloquix takes it: the id, and whatever else was actually given. */
    private static ObjectNode wire(ChatUser user) {
        ObjectNode sent = JSON.createObjectNode().put("id", user.id());
        putIfGiven(sent, "name", user.name());
        putIfGiven(sent, "email", user.email());
        putIfGiven(sent, "phone", user.phone());
        putIfGiven(sent, "locale", user.locale());
        if (!user.attributes().isEmpty()) {
            ObjectNode attributes = sent.putObject("attributes");
            user.attributes().forEach(attributes::put);
        }
        return sent;
    }

    private static void putIfGiven(ObjectNode node, String name, String value) {
        if (!isEmpty(value)) {
            node.put(name, value);
        }
    }

    private static ObjectNode parse(String text) {
        try {
            JsonNode parsed = isEmpty(text) ? null : JSON.readTree(text);
            return parsed instanceof ObjectNode object ? object : null;
        } catch (JsonProcessingException notJson) {
            return null;
        }
    }

    private static RelayTransport jdkTransport(Duration timeout) {
        HttpClient client = HttpClient.newBuilder().connectTimeout(timeout).build();
        return (url, headers, body) -> {
            HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(timeout)
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
            headers.forEach(request::header);
            HttpResponse<String> response = client.send(request.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            return new RelayTransport.Response(response.statusCode(), response.body());
        };
    }

    private static boolean isEmpty(String value) {
        return value == null || value.isEmpty();
    }

    private static String trimEnd(String value) {
        return value.replaceFirst("/+$", "");
    }

    private static String clip(String text) {
        String trimmed = text == null ? "" : text.strip();
        return trimmed.length() > 300 ? trimmed.substring(0, 300) : trimmed;
    }

    /** Describes a {@link ChatRelay}: where Veloquix is, which channel, and its relay key. */
    public static final class Builder {

        private String endpoint;
        private String channelId;
        private String relayKey;
        private String clientId;
        private String clientSecret;
        private String authority;
        private Supplier<String> tokenProvider;
        private RelayTransport transport;
        private Duration timeout = Duration.ofSeconds(10);

        private Builder() {}

        /**
         * The Veloquix chat endpoint for your deployment.
         *
         * @param endpoint the endpoint's address
         * @return this builder
         */
        public Builder endpoint(String endpoint) {
            this.endpoint = endpoint;
            return this;
        }

        /**
         * The chat channel's id.
         *
         * @param channelId the id
         * @return this builder
         */
        public Builder channelId(String channelId) {
            this.channelId = channelId;
            return this;
        }

        /**
         * The channel's relay key ({@code wcb_…}). The portal shows it once, when the channel is created, and
         * can rotate it. Keep it in your server's secret store.
         *
         * @param relayKey the relay key
         * @return this builder
         */
        public Builder relayKey(String relayKey) {
            this.relayKey = relayKey;
            return this;
        }

        /**
         * Instead of a relay key: your application's client id, from the portal.
         *
         * @param clientId the client id
         * @return this builder
         */
        public Builder clientId(String clientId) {
            this.clientId = clientId;
            return this;
        }

        /**
         * Instead of a relay key: your application's client secret. Keep it in your server's secret store.
         *
         * @param clientSecret the secret
         * @return this builder
         */
        public Builder clientSecret(String clientSecret) {
            this.clientSecret = clientSecret;
            return this;
        }

        /**
         * Where application tokens come from. Default {@link ChatRelay#DEFAULT_AUTHORITY}. Not used with a
         * relay key.
         *
         * @param authority the authority's address
         * @return this builder
         */
        public Builder authority(String authority) {
            this.authority = authority;
            return this;
        }

        /**
         * Instead of a relay key: your own way of getting an application token.
         *
         * @param tokenProvider returns a token each time one is needed
         * @return this builder
         */
        public Builder tokenProvider(Supplier<String> tokenProvider) {
            this.tokenProvider = tokenProvider;
            return this;
        }

        /**
         * How long to wait for Veloquix. Default ten seconds. Not used with a transport of your own.
         *
         * @param timeout the longest wait
         * @return this builder
         */
        public Builder timeout(Duration timeout) {
            this.timeout = timeout;
            return this;
        }

        /**
         * Sends the requests, instead of the JDK's HTTP client.
         *
         * @param transport the transport
         * @return this builder
         */
        public Builder transport(RelayTransport transport) {
            this.transport = transport;
            return this;
        }

        /**
         * Builds the relay.
         *
         * @return the relay
         * @throws ChatRelayException when something it needs is missing
         */
        public ChatRelay build() {
            return new ChatRelay(this);
        }
    }
}
