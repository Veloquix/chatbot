package com.veloquix.chatbot.relay;

/**
 * What to send back to the widget: write the status, the content type and the body to your response as
 * they are.
 *
 * @param status the HTTP status
 * @param body JSON, already serialized
 */
public record RelayAnswer(int status, String body) {

    /** The content type of the body: always JSON. */
    public String contentType() {
        return "application/json";
    }
}
