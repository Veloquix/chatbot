/**
 * The server side of a relayed Veloquix chat: opens a chat session with Veloquix for the person your
 * site has signed in, and gives you the answer to send back to the chat widget.
 */
module com.veloquix.chatbot.relay {
    requires com.fasterxml.jackson.databind;
    requires java.net.http;

    exports com.veloquix.chatbot.relay;
}
