package com.veloquix.chatbot.relay;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Who the chat is for, as your server knows them. The bot and your agents see this as verified.
 *
 * <pre>{@code
 * ChatUser.of(account.id()).name(account.displayName()).email(account.email()).attribute("plan", "pro")
 * }</pre>
 */
public final class ChatUser {

    private final String id;
    private String name;
    private String email;
    private String phone;
    private String locale;
    private final Map<String, String> attributes = new LinkedHashMap<>();

    private ChatUser(String id) {
        this.id = id;
    }

    /**
     * A user, by the stable id the person has in your own system. Required; up to 200 characters.
     *
     * @param id the person's id
     * @return the user, to add to
     */
    public static ChatUser of(String id) {
        return new ChatUser(id);
    }

    /**
     * The person's name.
     *
     * @param name the name
     * @return this user
     */
    public ChatUser name(String name) {
        this.name = name;
        return this;
    }

    /**
     * The person's email address.
     *
     * @param email the address
     * @return this user
     */
    public ChatUser email(String email) {
        this.email = email;
        return this;
    }

    /**
     * The person's phone number.
     *
     * @param phone the number
     * @return this user
     */
    public ChatUser phone(String phone) {
        this.phone = phone;
        return this;
    }

    /**
     * The person's locale, as BCP-47: {@code en-US}.
     *
     * @param locale the locale
     * @return this user
     */
    public ChatUser locale(String locale) {
        this.locale = locale;
        return this;
    }

    /**
     * Something else the bot or an agent should know. Up to 32 of these.
     *
     * @param key what it is
     * @param value its value
     * @return this user
     */
    public ChatUser attribute(String key, String value) {
        attributes.put(key, value);
        return this;
    }

    String id() {
        return id;
    }

    String name() {
        return name;
    }

    String email() {
        return email;
    }

    String phone() {
        return phone;
    }

    String locale() {
        return locale;
    }

    Map<String, String> attributes() {
        return attributes;
    }
}
