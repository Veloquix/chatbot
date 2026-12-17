package com.veloquix.chatbot.relay;

import java.io.Serial;

/**
 * Something is wrong on your side of the relay (the configuration, the credentials, the channel) or
 * Veloquix could not be reached. Not for the visitor: let it become a 500, and read it in your logs.
 */
public final class ChatRelayException extends RuntimeException {

    @Serial
    private static final long serialVersionUID = 1L;

    private final Integer status;

    ChatRelayException(String message, Integer status, Throwable cause) {
        super(message, cause);
        this.status = status;
    }

    ChatRelayException(String message, Integer status) {
        this(message, status, null);
    }

    ChatRelayException(String message) {
        this(message, null, null);
    }

    /** The HTTP status Veloquix answered with, or null when it did not answer. */
    public Integer status() {
        return status;
    }
}
