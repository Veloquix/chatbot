import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChatSessionError } from "../client.js";
import { createFakeClient, type FakeChatClient } from "../testing.js";
import { createChatbot, type ChatbotInstance } from "./chatbot.js";
import type { ChatbotOptions } from "./options.js";

const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const texts = (selector: string) => all(selector).map((element) => element.textContent);

let client: FakeChatClient;
const made: ChatbotInstance[] = [];

function make(options: Partial<ChatbotOptions> = {}): ChatbotInstance {
  const chatbot = createChatbot({
    channelId: "c1",
    persist: false,
    createClient: (connection) => (client = createFakeClient(connection)),
    ...options,
  });
  made.push(chatbot);
  return chatbot;
}

async function opened(options: Partial<ChatbotOptions> = {}): Promise<ChatbotInstance> {
  const chatbot = make({ open: true, ...options });
  await tick();
  return chatbot;
}

beforeEach(() => {
  document.body.innerHTML = "";
});

afterEach(() => {
  made.splice(0).forEach((chatbot) => chatbot.destroy());
  vi.restoreAllMocks();
});

describe("the floating widget", () => {
  it("starts as a launcher at the end of the body, closed and unconnected", async () => {
    const chatbot = make({ title: "Support" });
    await tick();
    expect(document.body.lastElementChild).toBe(chatbot.element);
    expect(chatbot.element.className).toBe("vq-chatbot vq-chatbot--popup vq-chatbot--floating vq-chatbot--bottom-right vq-chatbot--light");
    expect($(".vq-chatbot__panel")?.hidden).toBe(true);
    expect($(".vq-chatbot__launcher")?.getAttribute("aria-label")).toBe("Open chat");
    expect($(".vq-chatbot__launcher")?.getAttribute("aria-expanded")).toBe("false");
    expect(chatbot.isOpen).toBe(false);
    expect(client.connects).toEqual([]);
  });

  it("opens from the launcher, connects, and says so to whoever asked", async () => {
    const onOpenChange = vi.fn();
    const chatbot = make({ title: "Support", greeting: "Hi!", onOpenChange });
    $(".vq-chatbot__launcher")?.click();
    await tick();
    expect(chatbot.isOpen).toBe(true);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(chatbot.element.classList.contains("vq-chatbot--open")).toBe(true);
    const panel = $(".vq-chatbot__panel");
    expect(panel?.hidden).toBe(false);
    expect(panel?.getAttribute("role")).toBe("dialog");
    expect($(".vq-chatbot__title")?.textContent).toBe("Support");
    expect(texts(".vq-chatbot__message--bot")).toEqual(["Hi!"]);
    expect(client.connects).toEqual([undefined]);
    expect($(".vq-chatbot__launcher")?.getAttribute("aria-label")).toBe("Close chat");
    // Opening is the person's doing, so the text input takes focus.
    expect(document.activeElement).toBe($(".vq-chatbot__input"));

    $(".vq-chatbot__close")?.click();
    await tick();
    expect(chatbot.isOpen).toBe(false);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(client.status).toBe("idle");
    expect(document.activeElement).toBe($(".vq-chatbot__launcher"));
  });

  it("does not take focus when it merely starts open", async () => {
    await opened();
    expect(document.activeElement).toBe(document.body);
  });

  it("closes on Escape", async () => {
    const chatbot = make();
    chatbot.open();
    await tick();
    $(".vq-chatbot__input")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(chatbot.isOpen).toBe(false);
  });

  it("can do without its launcher and be opened by the page's own elements", async () => {
    document.body.innerHTML = '<a href="#" id="help"><b>Help</b></a>';
    const chatbot = make({ launcher: false, trigger: "#help" });
    expect($(".vq-chatbot__launcher")?.hidden).toBe(true);
    expect(chatbot.element.classList.contains("vq-chatbot--no-launcher")).toBe(true);
    expect($("#help")?.getAttribute("aria-expanded")).toBe("false");

    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    $("#help b")?.dispatchEvent(click);
    expect(chatbot.isOpen).toBe(true);
    expect(click.defaultPrevented).toBe(true);
    expect($("#help")?.getAttribute("aria-expanded")).toBe("true");

    // A selector also covers elements that turn up later.
    const late = document.createElement("button");
    late.id = "help";
    document.body.prepend(late);
    late.click();
    expect(chatbot.isOpen).toBe(false);

    chatbot.update({ trigger: undefined });
    late.click();
    expect(chatbot.isOpen).toBe(false);
    expect(late.hasAttribute("aria-expanded")).toBe(false);
  });

  it("takes an element as a trigger too, and ignores a selector that isn't one", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const button = document.createElement("button");
    document.body.append(button);
    const chatbot = make({ trigger: [button, "##nonsense"] });
    expect(warned).toHaveBeenCalledTimes(1);
    button.click();
    expect(chatbot.isOpen).toBe(true);
    chatbot.destroy();
    button.click();
    expect(button.hasAttribute("aria-expanded")).toBe(false);
  });

  it("shows the launcher's words and picture when given", () => {
    make({ launcher: { text: "Chat with us", icon: "https://example.com/icon.svg" } });
    const launcher = $(".vq-chatbot__launcher");
    expect(launcher?.classList.contains("vq-chatbot__launcher--text")).toBe(true);
    expect(launcher?.querySelector("img")?.getAttribute("src")).toBe("https://example.com/icon.svg");
    expect(launcher?.querySelector(".vq-chatbot__launcher-text")?.textContent).toBe("Chat with us");
    expect(launcher?.getAttribute("aria-label")).toBe("Chat with us");
  });

  it("wears its display, position and scheme as classes, and changes them in place", () => {
    const chatbot = make({ display: "drawer", position: "bottom-left", colorScheme: "dark", className: "mine" });
    expect(chatbot.element.className).toBe("vq-chatbot vq-chatbot--drawer vq-chatbot--floating vq-chatbot--bottom-left vq-chatbot--dark mine");
    chatbot.update({ display: "modal", position: "bottom-right", colorScheme: "auto", className: undefined });
    expect(chatbot.element.className).toBe("vq-chatbot vq-chatbot--modal vq-chatbot--floating vq-chatbot--bottom-right vq-chatbot--auto");
    expect($(".vq-chatbot__panel")?.getAttribute("aria-modal")).toBe("true");
  });

  it("dims the page behind a modal and closes when the dimmed part is clicked", async () => {
    const chatbot = make({ display: "modal" });
    expect($(".vq-chatbot__backdrop")?.hidden).toBe(true);
    chatbot.open();
    expect($(".vq-chatbot__backdrop")?.hidden).toBe(false);
    $(".vq-chatbot__backdrop")?.click();
    expect(chatbot.isOpen).toBe(false);
  });

  it("opens and closes through update without echoing it back", () => {
    const onOpenChange = vi.fn();
    const chatbot = make({ onOpenChange });
    chatbot.update({ open: true });
    expect(chatbot.isOpen).toBe(true);
    chatbot.update({ title: "Help" });
    expect(chatbot.isOpen).toBe(true);
    chatbot.update({ open: false });
    expect(chatbot.isOpen).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("leaves the page as it found it when destroyed", async () => {
    const chatbot = await opened();
    chatbot.destroy();
    expect($(".vq-chatbot")).toBeNull();
    expect(client.status).toBe("idle");
    chatbot.open();
    chatbot.update({ title: "x" });
    expect($(".vq-chatbot")).toBeNull();
  });
});

describe("theming", () => {
  it("writes a theme onto the widget as custom properties, and takes them away again", () => {
    const chatbot = make({ theme: { accent: "#0f766e", radius: 20, launcherSize: 64 } });
    const { style } = chatbot.element;
    expect(style.getPropertyValue("--vq-chatbot-accent")).toBe("#0f766e");
    expect(style.getPropertyValue("--vq-chatbot-radius")).toBe("20px");
    expect(style.getPropertyValue("--vq-chatbot-launcher-size")).toBe("64px");

    chatbot.update({ theme: { accent: "#111" } });
    expect(style.getPropertyValue("--vq-chatbot-accent")).toBe("#111");
    expect(style.getPropertyValue("--vq-chatbot-radius")).toBe("");

    chatbot.update({ theme: undefined });
    expect(chatbot.element.getAttribute("style") ?? "").toBe("");
  });

  it("uses the theme's dark values in the dark scheme", () => {
    const chatbot = make({ theme: { background: "#fff", dark: { background: "#000" } } });
    expect(chatbot.element.style.getPropertyValue("--vq-chatbot-background")).toBe("#fff");
    chatbot.update({ colorScheme: "dark" });
    expect(chatbot.element.style.getPropertyValue("--vq-chatbot-background")).toBe("#000");
  });

  it("notices a theme object that was changed in place", () => {
    const theme = { accent: "#111" };
    const chatbot = make({ theme });
    theme.accent = "#222";
    chatbot.update({ theme });
    expect(chatbot.element.style.getPropertyValue("--vq-chatbot-accent")).toBe("#222");
  });

  it("says things your way", async () => {
    const chatbot = await opened({ text: { send: "Envoyer", inputPlaceholder: "Votre message", newConversation: "Recommencer" } });
    expect($(".vq-chatbot__send")?.textContent).toBe("Envoyer");
    expect($(".vq-chatbot__input")?.getAttribute("placeholder")).toBe("Votre message");
    chatbot.update({ text: { send: "Senden" } });
    expect($(".vq-chatbot__send")?.textContent).toBe("Senden");
    expect($(".vq-chatbot__input")?.getAttribute("placeholder")).toBe("Type a message");
  });
});

describe("the conversation", () => {
  it("sends what is typed and shows the exchange", async () => {
    await opened();
    const input = $<HTMLInputElement>(".vq-chatbot__input");
    const send = $<HTMLButtonElement>(".vq-chatbot__send");
    expect(input?.disabled).toBe(false);
    expect(send?.disabled).toBe(true);

    input!.value = "hello";
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    expect(send?.disabled).toBe(false);
    $<HTMLFormElement>(".vq-chatbot__composer")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await tick();

    expect(client.sent).toEqual(["hello"]);
    expect(input?.value).toBe("");
    expect(texts(".vq-chatbot__message--user")).toEqual(["hello"]);
    expect($(".vq-chatbot__typing")?.textContent).toBe("Thinking…");
    expect(input?.disabled).toBe(true);

    client.push({ type: "message", text: "Hi <b>there</b>" });
    // Whatever the bot says is text, never markup.
    expect(texts(".vq-chatbot__message--bot")).toEqual(["Hi <b>there</b>"]);
    expect($(".vq-chatbot__message--bot b")).toBeNull();
    expect($(".vq-chatbot__typing")).toBeNull();
    expect(input?.disabled).toBe(false);
  });

  it("turns a question with choices into buttons, sending the value and showing the label", async () => {
    await opened();
    client.push({
      type: "input",
      speaker: "bot",
      expecting: { type: "Selection", hint: "Pick a topic", options: [{ value: "billing", label: "Billing" }, { value: "tech", label: "Technical" }] },
    });
    expect($(".vq-chatbot__composer")?.hidden).toBe(true);
    expect($(".vq-chatbot__choices")?.getAttribute("aria-label")).toBe("Pick a topic");
    expect(texts(".vq-chatbot__choice")).toEqual(["Billing", "Technical"]);

    all(".vq-chatbot__choice")[1]?.click();
    await tick();
    expect(client.sent).toEqual(["tech"]);
    expect(texts(".vq-chatbot__message--user")).toEqual(["tech"]);
  });

  it("offers yes and no for a yes-or-no question, in your words", async () => {
    await opened({ text: { yes: "Oui", no: "Non" } });
    client.push({ type: "input", speaker: "bot", expecting: { type: "Boolean", options: [] } });
    expect(texts(".vq-chatbot__choice")).toEqual(["Oui", "Non"]);
    all(".vq-chatbot__choice")[0]?.click();
    await tick();
    expect(client.sent).toEqual(["yes"]);
  });

  it("gives the input the type and limits the bot asked for", async () => {
    await opened();
    const input = $<HTMLInputElement>(".vq-chatbot__input");
    client.push({ type: "input", speaker: "bot", expecting: { type: "Number", hint: "How many?", minimum: "1", maximum: "9", options: [] } });
    expect(input?.type).toBe("number");
    expect([input?.min, input?.max, input?.step]).toEqual(["1", "9", "any"]);
    expect($(".vq-chatbot__hint")?.textContent).toBe("How many?");
    expect($(".vq-chatbot__hint")?.hidden).toBe(false);

    client.push({ type: "input", speaker: "bot", expecting: { type: "Email", options: [] } });
    expect(input?.type).toBe("email");
    expect(input?.hasAttribute("min")).toBe(false);
    expect($(".vq-chatbot__hint")?.hidden).toBe(true);
    expect(input?.getAttribute("aria-label")).toBe("Message");
  });

  it("shows the number to call, and still lets the person type", async () => {
    await opened();
    client.push({ type: "input", speaker: "bot", expecting: { type: "PhoneCall", options: [{ value: "+15551234567", label: "+1 (555) 123-4567" }] } });
    const link = $<HTMLAnchorElement>(".vq-chatbot__call-link");
    expect(link?.getAttribute("href")).toBe("tel:+15551234567");
    expect(link?.textContent).toBe("Call +1 (555) 123-4567");
    expect($(".vq-chatbot__composer")?.hidden).toBe(false);
    expect($(".vq-chatbot__input")?.getAttribute("placeholder")).toBe("Or type a message");
  });

  it("names the agent and marks the hand-off", async () => {
    await opened();
    client.push({ type: "handedOff", text: "Connecting you to someone…" });
    client.push({ type: "agentJoined", name: "Sam", text: "Sam joined the chat." });
    client.push({ type: "message", speaker: "agent", name: "Sam", text: "Hi, Sam here." });
    expect(texts(".vq-chatbot__system")).toEqual(["Connecting you to someone…", "Sam joined the chat."]);
    expect($(".vq-chatbot__message--agent .vq-chatbot__name")?.textContent).toBe("Sam");
    expect($(".vq-chatbot__message--agent")?.textContent).toBe("SamHi, Sam here.");
  });

  it("says the bot is working when it wants nothing yet", async () => {
    await opened();
    client.push({ type: "input", speaker: "bot", expecting: { type: "None", options: [] } });
    expect($(".vq-chatbot__composer")?.hidden).toBe(true);
    expect(all(".vq-chatbot__status").find((element) => !element.hidden)?.textContent).toBe("The assistant is working…");
  });

  it("ends with the reason and a way to start again", async () => {
    await opened({ greeting: "Hi!" });
    client.push({ type: "message", text: "Bye then." });
    client.push({ type: "ended", text: "This conversation ended while you were away." });
    expect($(".vq-chatbot__composer")?.hidden).toBe(true);
    expect($(".vq-chatbot__ended")?.hidden).toBe(false);
    expect($(".vq-chatbot__ended .vq-chatbot__status")?.textContent).toBe("This conversation ended while you were away.");

    $<HTMLButtonElement>(".vq-chatbot__ended .vq-chatbot__button")?.click();
    await tick(20);
    expect($(".vq-chatbot__ended")?.hidden).toBe(true);
    expect(texts(".vq-chatbot__message")).toEqual(["Hi!"]);
    expect(client.connects).toEqual([undefined, undefined]);
  });

  it("starts over from the menu", async () => {
    await opened();
    client.push({ type: "message", text: "Hello" });
    const menuButton = $<HTMLButtonElement>(".vq-chatbot__menu-button");
    menuButton?.click();
    expect($(".vq-chatbot__menu-list")?.hidden).toBe(false);
    expect(menuButton?.getAttribute("aria-expanded")).toBe("true");
    $<HTMLButtonElement>(".vq-chatbot__menu-item")?.click();
    await tick(20);
    expect($(".vq-chatbot__menu-list")?.hidden).toBe(true);
    expect(texts(".vq-chatbot__message")).toEqual([]);
  });

  it("can leave the menu out", async () => {
    await opened({ showMenu: false });
    expect($(".vq-chatbot__menu")?.hidden).toBe(true);
  });

  it("says once, kindly, when the chat can't be reached, with where to write instead", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    make({ supportEmail: "help@example.com" });
    client.failNextConnect(new ChatSessionError(401));
    $(".vq-chatbot__launcher")?.click();
    await tick();
    const ended = $(".vq-chatbot__ended");
    expect(ended?.hidden).toBe(false);
    expect(ended?.querySelector(".vq-chatbot__error")?.textContent).toBe(
      "Something went wrong and this chat could not continue. Email help@example.com and we will help you from there.",
    );
    expect(ended?.querySelector("a")?.getAttribute("href")).toBe("mailto:help@example.com");
    // Not said twice: the banner stays out of it.
    expect(all(".vq-chatbot__footer > .vq-chatbot__error").every((element) => element.hidden)).toBe(true);
  });

  it("offers to reconnect after a drop, and warns before going idle", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await opened();
    client.push({ type: "message", text: "Hello" });
    client.emit("idleWarning", true);
    const notices = () => all(".vq-chatbot__notice").filter((element) => !element.hidden);
    expect(notices().map((element) => element.querySelector("span")?.textContent)).toEqual([
      "Still there? This chat will close soon if nobody says anything.",
    ]);
    notices()[0]?.querySelector("button")?.click();
    expect(notices()).toHaveLength(0);

    client.drop(new Error("lost"));
    expect(notices().map((element) => element.querySelector("span")?.textContent)).toEqual(["The chat was disconnected."]);
    expect(all(".vq-chatbot__footer > .vq-chatbot__error").find((element) => !element.hidden)?.textContent).toBe(
      "The connection to the chat was lost.",
    );
    notices()[0]?.querySelector("button")?.click();
    await tick();
    expect(notices()).toHaveLength(0);
    expect(texts(".vq-chatbot__message")).toEqual(["Hello"]);
  });
});

describe("inline", () => {
  it("fills the element it is given, always open, with no launcher and no close button", async () => {
    document.body.innerHTML = '<div id="chat"></div>';
    const chatbot = make({ display: "inline", target: "#chat", trigger: "#chat" });
    await tick();
    expect(chatbot.element.parentElement?.id).toBe("chat");
    expect(chatbot.element.className).toBe("vq-chatbot vq-chatbot--inline vq-chatbot--bottom-right vq-chatbot--light vq-chatbot--open");
    expect($(".vq-chatbot__panel")?.getAttribute("role")).toBe("region");
    expect($(".vq-chatbot__launcher")?.hidden).toBe(true);
    expect($(".vq-chatbot__close")?.hidden).toBe(true);
    expect(client.connects).toEqual([undefined]);
    chatbot.close();
    expect(chatbot.isOpen).toBe(true);
  });

  it("needs somewhere to go", () => {
    expect(() => make({ display: "inline" })).toThrow(/needs a target/);
    expect(() => make({ display: "inline", target: "#nowhere" })).toThrow(/matches nothing/);
  });

  it("stays what it was made as", () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const chatbot = make();
    chatbot.update({ display: "inline" });
    expect(warned).toHaveBeenCalledTimes(1);
    expect(chatbot.element.classList.contains("vq-chatbot--popup")).toBe(true);
  });
});

describe("options that can't work", () => {
  it("are refused with the reason", () => {
    expect(() => createChatbot({ channelId: "" })).toThrow(/channelId is required/);
    expect(() => createChatbot({ channelId: "c1" })).toThrow(/browserToken and endpoint.*sessionUrl/);
    expect(() => createChatbot({ channelId: "c1", browserToken: "wcb_secret", endpoint: "https://chat" })).toThrow(/backend token/);
    expect(document.querySelector(".vq-chatbot")).toBeNull();
  });
});
