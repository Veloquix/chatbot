package com.veloquix.chatbot.relay;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

class ChatRelayTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ENDPOINT = "https://chat.example";
    private static final String AUTHORITY = "https://auth.example";
    private static final JsonNode SPEC = load();
    private static final String CHANNEL = SPEC.at("/options/channelId").asText();
    private static final RelayTransport.Response TICKET = new RelayTransport.Response(
            200, "{\"instanceId\":\"2b1e6c1a-9f4d-4c8e-8a21-3d5f7b9c0e11\",\"hubPath\":\"/v1/webchat/hub\"}");

    private static JsonNode load() {
        try {
            return JSON.readTree(Files.readString(Path.of("..", "..", "..", "spec", "relay.json")));
        } catch (IOException failure) {
            throw new IllegalStateException(failure);
        }
    }

    private record Session(String url, Map<String, String> headers, JsonNode body) {}

    /** A stand-in for Veloquix: the token endpoint, and the chat endpoint answering as scripted. */
    private static final class Veloquix implements RelayTransport {
        private final List<Response> script;
        final List<Map<String, String>> tokens = new ArrayList<>();
        final List<Session> sessions = new ArrayList<>();

        Veloquix(List<Response> script) {
            this.script = script;
        }

        @Override
        public Response post(String url, Map<String, String> headers, String body) throws IOException {
            if (url.equals(AUTHORITY + SPEC.at("/token/path").asText())) {
                Map<String, String> form = new LinkedHashMap<>();
                for (String pair : body.split("&")) {
                    String[] parts = pair.split("=", 2);
                    form.put(parts[0], URLDecoder.decode(parts[1], StandardCharsets.UTF_8));
                }
                tokens.add(form);
                return new Response(200, SPEC.at("/token/response").toString().replace("{n}", String.valueOf(tokens.size())));
            }
            sessions.add(new Session(url, headers, JSON.readTree(body)));
            return script.get(sessions.size() - 1);
        }
    }

    private static ChatRelay relayFor(RelayTransport veloquix) {
        return ChatRelay.builder()
                .endpoint(ENDPOINT + "/")
                .channelId(CHANNEL)
                .clientId(SPEC.at("/options/clientId").asText())
                .clientSecret(SPEC.at("/options/clientSecret").asText())
                .authority(AUTHORITY)
                .transport(veloquix)
                .build();
    }

    private static ChatUser user(JsonNode given) {
        ChatUser user = ChatUser.of(given.path("id").asText());
        user.name(given.path("name").asText(null)).email(given.path("email").asText(null));
        user.phone(given.path("phone").asText(null)).locale(given.path("locale").asText(null));
        given.path("attributes").properties().forEach(entry -> user.attribute(entry.getKey(), entry.getValue().asText()));
        return user;
    }

    @TestFactory
    Stream<DynamicTest> doesWhatTheSpecSays() {
        return StreamSupport.stream(SPEC.get("cases").spliterator(), false)
                .map(scenario -> DynamicTest.dynamicTest(scenario.get("name").asText(), () -> run(scenario)));
    }

    @TestFactory
    Stream<DynamicTest> doesWhatTheSpecSaysWithARelayKey() {
        return StreamSupport.stream(SPEC.at("/relayKey/cases").spliterator(), false)
                .map(scenario -> DynamicTest.dynamicTest(scenario.get("name").asText(), () -> runWithARelayKey(scenario)));
    }

    private static void runWithARelayKey(JsonNode scenario) throws IOException {
        String channel = SPEC.at("/relayKey/options/channelId").asText();
        String key = SPEC.at("/relayKey/options/relayKey").asText();
        Veloquix veloquix = new Veloquix(script(scenario));
        ChatRelay relay = ChatRelay.builder()
                .endpoint(ENDPOINT + "/")
                .channelId(channel)
                .relayKey(key)
                .authority(AUTHORITY)
                .transport(veloquix)
                .build();
        String instanceId = scenario.get("instanceId").asText(null);
        ChatUser user = user(scenario.get("user"));

        if (scenario.has("error")) {
            ChatRelayException failure = assertThrows(ChatRelayException.class, () -> relay.openSession(instanceId, user));
            String says = scenario.at("/error/says").asText();
            assertTrue(failure.getMessage().contains(says), () -> failure.getMessage() + " does not say " + says);
            assertEquals(scenario.at("/error/status").isInt() ? (Integer) scenario.at("/error/status").asInt() : null, failure.status());
        } else {
            RelayAnswer answer = relay.openSession(instanceId, user);
            assertEquals(scenario.at("/answer/status").asInt(), answer.status());
            assertEquals(JSON.readTree(scenario.at("/answer/json").toString().replace("{endpoint}", ENDPOINT)), JSON.readTree(answer.body()));
        }

        assertTrue(veloquix.tokens.isEmpty());
        assertEquals(scenario.get("upstream").size(), veloquix.sessions.size());
        Session last = veloquix.sessions.get(veloquix.sessions.size() - 1);
        assertEquals(ENDPOINT + SPEC.get("path").asText().replace("{channelId}", channel), last.url());
        assertEquals(key, last.headers().get(SPEC.at("/relayKey/header").asText()));
        assertNull(last.headers().get("Authorization"));
        if (scenario.has("request")) {
            assertEquals(scenario.get("request"), last.body());
        }
    }

    @Test
    void usesTheRelayKeyRatherThanTheApplicationWhenGivenBoth() {
        String key = SPEC.at("/relayKey/options/relayKey").asText();
        Veloquix veloquix = new Veloquix(List.of(TICKET));
        ChatRelay relay = ChatRelay.builder()
                .endpoint(ENDPOINT)
                .channelId(CHANNEL)
                .relayKey(key)
                .clientId(SPEC.at("/options/clientId").asText())
                .clientSecret(SPEC.at("/options/clientSecret").asText())
                .authority(AUTHORITY)
                .transport(veloquix)
                .build();
        relay.openSession(null, ChatUser.of("u-1"));
        assertTrue(veloquix.tokens.isEmpty());
        assertEquals(key, veloquix.sessions.get(0).headers().get(SPEC.at("/relayKey/header").asText()));
        assertNull(veloquix.sessions.get(0).headers().get("Authorization"));
    }

    private static List<RelayTransport.Response> script(JsonNode scenario) {
        List<RelayTransport.Response> script = new ArrayList<>();
        for (JsonNode scripted : scenario.get("upstream")) {
            script.add(new RelayTransport.Response(
                    scripted.get("status").asInt(),
                    scripted.has("json") ? scripted.get("json").toString() : scripted.path("text").asText("")));
        }
        return script;
    }

    private static void run(JsonNode scenario) throws IOException {
        Veloquix veloquix = new Veloquix(script(scenario));
        ChatRelay relay = relayFor(veloquix);
        String instanceId = scenario.get("instanceId").asText(null);
        ChatUser user = user(scenario.get("user"));

        if (scenario.has("error")) {
            ChatRelayException failure = assertThrows(ChatRelayException.class, () -> relay.openSession(instanceId, user));
            String says = scenario.at("/error/says").asText();
            assertTrue(failure.getMessage().contains(says), () -> failure.getMessage() + " does not say " + says);
            assertEquals(scenario.at("/error/status").isInt() ? (Integer) scenario.at("/error/status").asInt() : null, failure.status());
        } else {
            RelayAnswer answer = relay.openSession(instanceId, user);
            assertEquals(scenario.at("/answer/status").asInt(), answer.status());
            assertEquals("application/json", answer.contentType());
            assertEquals(JSON.readTree(scenario.at("/answer/json").toString().replace("{endpoint}", ENDPOINT)), JSON.readTree(answer.body()));
        }

        int upstream = scenario.get("upstream").size();
        assertEquals(upstream, veloquix.sessions.size());
        assertEquals(scenario.has("tokens") ? scenario.get("tokens").asInt() : (upstream > 0 ? 1 : 0), veloquix.tokens.size());
        for (Map<String, String> token : veloquix.tokens) {
            assertEquals(JSON.convertValue(SPEC.at("/token/form"), Map.class), token);
        }
        if (veloquix.sessions.isEmpty()) {
            return;
        }
        Session last = veloquix.sessions.get(veloquix.sessions.size() - 1);
        assertEquals(ENDPOINT + SPEC.get("path").asText().replace("{channelId}", CHANNEL), last.url());
        assertEquals("Bearer " + scenario.path("bearer").asText("token-1"), last.headers().get("Authorization"));
        assertEquals("application/json", last.headers().get("Content-Type"));
        if (scenario.has("request")) {
            assertEquals(scenario.get("request"), last.body());
        }
    }

    @Test
    void asksForATokenOnceAndKeepsIt() {
        Veloquix veloquix = new Veloquix(List.of(TICKET, TICKET, TICKET));
        ChatRelay relay = relayFor(veloquix);
        for (String id : List.of("u-1", "u-2", "u-3")) {
            relay.openSession(null, ChatUser.of(id));
        }
        assertEquals(1, veloquix.tokens.size());
        assertEquals(3, veloquix.sessions.size());
    }

    @Test
    void usesYourOwnTokenWhenYouBringOne() {
        Veloquix veloquix = new Veloquix(List.of(TICKET));
        ChatRelay relay = ChatRelay.builder()
                .endpoint(ENDPOINT)
                .channelId(CHANNEL)
                .tokenProvider(() -> "my-own-token")
                .transport(veloquix)
                .build();
        relay.openSession("", ChatUser.of("u-1"));
        assertTrue(veloquix.tokens.isEmpty());
        assertEquals("Bearer my-own-token", veloquix.sessions.get(0).headers().get("Authorization"));
    }

    @Test
    void saysSoWhenNoTokenIsIssued() {
        ChatRelay relay = relayFor((url, headers, body) -> new RelayTransport.Response(
                401, "{\"error\":\"invalid_client\",\"error_description\":\"The client credentials are invalid.\"}"));
        ChatRelayException failure = assertThrows(ChatRelayException.class, () -> relay.openSession(null, ChatUser.of("u-1")));
        assertTrue(failure.getMessage().contains("would not issue a token"));
        assertTrue(failure.getMessage().contains("The client credentials are invalid."));
        assertEquals(401, failure.status());
    }

    @Test
    void saysSoWhenVeloquixCannotBeReached() {
        ChatRelay relay = relayFor((url, headers, body) -> {
            throw new IOException("connection refused");
        });
        ChatRelayException failure = assertThrows(ChatRelayException.class, () -> relay.openSession(null, ChatUser.of("u-1")));
        assertTrue(failure.getMessage().contains("could not be reached at https://auth.example"));
        assertNull(failure.status());
        assertInstanceOf(IOException.class, failure.getCause());
    }

    @Test
    void willNotBeBuiltWithoutWhatItNeeds() {
        assertTrue(assertThrows(ChatRelayException.class, () -> ChatRelay.builder().channelId(CHANNEL).clientId("a").clientSecret("b").build())
                .getMessage().contains("endpoint is required"));
        assertTrue(assertThrows(ChatRelayException.class, () -> ChatRelay.builder().endpoint(ENDPOINT).channelId("support").clientId("a").clientSecret("b").build())
                .getMessage().contains("is not a channel id"));
        String bare = assertThrows(ChatRelayException.class, () -> ChatRelay.builder().endpoint(ENDPOINT).channelId(CHANNEL).build())
                .getMessage();
        assertTrue(bare.startsWith("relayKey is required") && bare.contains("clientId and clientSecret"), bare);
        assertTrue(assertThrows(ChatRelayException.class, () -> ChatRelay.builder().endpoint(ENDPOINT).channelId(CHANNEL).clientId("only-half").build())
                .getMessage().contains("relayKey is required"));
    }
}
