import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { optionsFromDataset } from "./cdn.js";
import { createFakeClient } from "./testing.js";

const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function dataset(attributes: Record<string, string>): DOMStringMap {
  const script = document.createElement("script");
  for (const [name, value] of Object.entries(attributes)) {
    script.setAttribute(name, value);
  }
  return script.dataset;
}

const connection = {
  channelId: "c1",
  css: false,
  persist: false,
  createClient: (options: Parameters<typeof createFakeClient>[0]) => createFakeClient(options),
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  window.VeloquixChatbot?.destroy();
  document.head.querySelectorAll("link").forEach((link) => link.remove());
  vi.restoreAllMocks();
});

describe("a script tag's attributes", () => {
  it("become options, each in its own type", () => {
    const options = optionsFromDataset(
      dataset({
        "data-channel-id": "c1",
        "data-browser-token": "wcp_x",
        "data-endpoint": "https://chat",
        "data-title": "Support",
        "data-display": "drawer",
        "data-position": "bottom-left",
        "data-color-scheme": "auto",
        "data-trigger": "#help",
        "data-open": "",
        "data-persist": "false",
        "data-show-menu": "0",
        "data-idle-timeout-minutes": "30",
        "data-theme": '{"accent":"#0f766e","radius":16}',
        "data-text": '{"send":"Go"}',
        "data-metadata": '{"plan":"pro"}',
        "data-credentials": "same-origin",
      }),
    );
    expect(options).toEqual({
      channelId: "c1",
      browserToken: "wcp_x",
      endpoint: "https://chat",
      title: "Support",
      display: "drawer",
      position: "bottom-left",
      colorScheme: "auto",
      trigger: "#help",
      open: true,
      persist: false,
      showMenu: false,
      idleTimeoutMinutes: 30,
      theme: { accent: "#0f766e", radius: 16 },
      text: { send: "Go" },
      metadata: { plan: "pro" },
      credentials: "same-origin",
    });
  });

  it("read the whole configuration from data-config, with single attributes laid over it", () => {
    const options = optionsFromDataset(
      dataset({
        "data-config": '{"channelId":"c1","sessionUrl":"/chat/sessions","title":"From JSON","theme":{"radius":4},"launcher":false}',
        "data-title": "From the attribute",
        "data-accent": "#111",
      }),
    );
    expect(options).toEqual({
      channelId: "c1",
      sessionUrl: "/chat/sessions",
      title: "From the attribute",
      theme: { radius: 4, accent: "#111" },
      launcher: false,
    });
  });

  it("understand the launcher three ways", () => {
    expect(optionsFromDataset(dataset({ "data-launcher": "false" })).launcher).toBe(false);
    expect(optionsFromDataset(dataset({ "data-launcher": "Chat with us" })).launcher).toEqual({ text: "Chat with us" });
    expect(optionsFromDataset(dataset({ "data-launcher": '{"text":"Hi","icon":"/i.svg"}' })).launcher).toEqual({ text: "Hi", icon: "/i.svg" });
    expect(optionsFromDataset(dataset({ "data-launcher": "" })).launcher).toBe(true);
  });

  it("say where the stylesheet is, or that there is none to fetch", () => {
    expect(optionsFromDataset(dataset({ "data-css": "false" })).css).toBe(false);
    expect(optionsFromDataset(dataset({ "data-css": "/my/chat.css" })).css).toBe("/my/chat.css");
    expect(optionsFromDataset(dataset({})).css).toBeUndefined();
  });

  it("report what they can't make sense of and carry on", () => {
    const options = optionsFromDataset(
      dataset({ "data-channel-id": "c1", "data-theme": "{not json", "data-idle-timeout-minutes": "soon", "data-credentials": "sometimes" }),
    );
    expect(options).toEqual({ channelId: "c1" });
    expect(console.error).toHaveBeenCalledTimes(3);
  });
});

describe("window.VeloquixChatbot", () => {
  it("is there once the script has run, and announced", () => {
    expect(window.VeloquixChatbot?.version).toBe("dev");
    expect(window.VeloquixChatbot?.instance).toBeUndefined();
  });

  it("puts one chat on the page, and changes it in place when init is called again", async () => {
    const api = window.VeloquixChatbot!;
    api.init({ ...connection, title: "Support" });
    await tick();
    const first = api.instance;
    expect(first).toBeDefined();
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
    expect(document.querySelector(".vq-chatbot__title")?.textContent).toBe("Support");

    api.init({ theme: { accent: "#0f766e" } });
    await tick();
    expect(api.instance).toBe(first);
    expect(document.querySelector(".vq-chatbot__title")?.textContent).toBe("Support");
    expect(first?.element.style.getPropertyValue("--vq-chatbot-accent")).toBe("#0f766e");

    api.update({ title: "Help" });
    expect(document.querySelector(".vq-chatbot__title")?.textContent).toBe("Help");
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
  });

  it("starts over for a different channel, as open as it was", async () => {
    const api = window.VeloquixChatbot!;
    api.init(connection);
    await tick();
    const first = api.instance;
    api.open();
    expect(first?.isOpen).toBe(true);

    api.init({ channelId: "c2" });
    await tick();
    expect(api.instance).not.toBe(first);
    expect(api.instance?.isOpen).toBe(true);
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
  });

  it("opens, closes and toggles, even before the widget has been drawn", async () => {
    const api = window.VeloquixChatbot!;
    api.init(connection);
    api.open();
    await tick();
    expect(api.instance?.isOpen).toBe(true);
    api.toggle();
    expect(api.instance?.isOpen).toBe(false);
    api.close();
    api.toggle();
    expect(api.instance?.isOpen).toBe(true);
  });

  it("takes the chat away, and can bring it back", async () => {
    const api = window.VeloquixChatbot!;
    api.init(connection);
    await tick();
    api.destroy();
    expect(document.querySelector(".vq-chatbot")).toBeNull();
    expect(api.instance).toBeUndefined();
    api.open();
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/call init first/));

    api.init(connection);
    await tick();
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
  });

  it("says why instead of throwing when the options can't work", async () => {
    const api = window.VeloquixChatbot!;
    api.init({ title: "No channel" });
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/channelId is required/));

    api.init({ channelId: "c1", css: false });
    await tick();
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/endpoint for a public channel/));
    expect(document.querySelector(".vq-chatbot")).toBeNull();
  });

  it("fetches the stylesheet it was pointed at, first in the head, and waits for it", async () => {
    const own = document.createElement("style");
    document.head.append(own);
    const api = window.VeloquixChatbot!;
    api.init({ ...connection, css: "https://cdn.example/chatbot.css" });
    await tick();
    const link = document.head.querySelector<HTMLLinkElement>("link[data-vq-chatbot-css]");
    expect(link?.href).toBe("https://cdn.example/chatbot.css");
    expect(document.head.firstElementChild).toBe(link);
    // Not drawn unstyled: the widget waits for the stylesheet.
    expect(document.querySelector(".vq-chatbot")).toBeNull();
    link?.dispatchEvent(new Event("load"));
    await tick();
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
    own.remove();
  });

  it("waits for the page's own link to the same file instead of fetching it twice", async () => {
    const own = document.createElement("link");
    own.rel = "stylesheet";
    own.href = "https://cdn.example/1.2.3/chatbot.css";
    own.integrity = "sha384-abc";
    document.head.append(own);
    const api = window.VeloquixChatbot!;
    api.init({ ...connection, css: "https://cdn.example/1.2.3/chatbot.css" });
    await tick();
    expect(document.head.querySelectorAll("link")).toHaveLength(1);
    expect(document.querySelector(".vq-chatbot")).toBeNull();
    own.dispatchEvent(new Event("load"));
    await tick();
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
  });
});
