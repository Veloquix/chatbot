package com.veloquix.chatbot.relay;

import java.io.IOException;
import java.util.Map;

/**
 * Sends one request to Veloquix. The relay brings its own, built on the JDK's HTTP client; supply another
 * to go through an HTTP library of your choosing, or to stand in for Veloquix in a test.
 */
@FunctionalInterface
public interface RelayTransport {

    /**
     * Sends a POST and returns what came back, whatever the status.
     *
     * @param url where to send it
     * @param headers the headers to send
     * @param body the request body
     * @return the status and the body of the answer
     * @throws IOException when no answer came
     * @throws InterruptedException when the wait was interrupted
     */
    Response post(String url, Map<String, String> headers, String body) throws IOException, InterruptedException;

    /**
     * An answer from Veloquix.
     *
     * @param status the HTTP status
     * @param body the body, as text
     */
    record Response(int status, String body) {}
}
