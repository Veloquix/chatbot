import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, createSSRApp, defineComponent, h, nextTick, reactive, ref, type App, type Component } from "vue";
import { renderToString } from "vue/server-renderer";

import type { ChatClientLike, ChatConnectionOptions, ChatbotInstance } from "@veloquix/chatbot";

import { createFakeClient, type FakeChatClient } from "../../core/src/testing.js";
import { Chatbot, VeloquixChatbot, useChatbot, type ChatbotExposed, type UseChatbotResult } from "./index.js";

const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));

let clients: FakeChatClient[] = [];
const createClient = (connection: ChatConnectionOptions): ChatClientLike => {
  const client = createFakeClient(connection);
  clients.push(client);
  return client;
};
const base = { channelId: "c1", persist: false, createClient };

let container: HTMLElement;
let app: App | undefined;

function mount(component: Component, use?: (app: App) => void): void {
  app = createApp(component);
  use?.(app);
  app.mount(container);
}

beforeEach(() => {
  clients = [];
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.restoreAllMocks();
});

describe("<VeloquixChatbot />", () => {
  it("draws the floating widget on the body and nothing where it stands", async () => {
    mount({ render: () => h(Chatbot, { ...base, title: "Support" }) });
    await nextTick();
    expect(container.querySelector(".vq-chatbot")).toBeNull();
    expect(document.querySelectorAll("body > .vq-chatbot")).toHaveLength(1);
    expect(document.querySelector(".vq-chatbot__title")?.textContent).toBe("Support");
    app?.unmount();
    app = undefined;
    expect(document.querySelector(".vq-chatbot")).toBeNull();
  });

  it("changes the widget in place as props change, deep inside the theme too", async () => {
    const state = reactive({ title: "Support", theme: { accent: "#0f766e" } as { accent?: string; radius?: number } });
    mount({ render: () => h(Chatbot, { ...base, title: state.title, theme: state.theme }) });
    await nextTick();
    const widget = document.querySelector<HTMLElement>(".vq-chatbot");
    expect(widget?.style.getPropertyValue("--vq-chatbot-accent")).toBe("#0f766e");

    state.title = "Help";
    state.theme.accent = "#111";
    state.theme.radius = 4;
    await nextTick();
    expect(document.querySelector(".vq-chatbot")).toBe(widget);
    expect(document.querySelector(".vq-chatbot__title")?.textContent).toBe("Help");
    expect(widget?.style.getPropertyValue("--vq-chatbot-accent")).toBe("#111");
    expect(widget?.style.getPropertyValue("--vq-chatbot-radius")).toBe("4px");
    expect(clients).toHaveLength(1);
  });

  it("starts over for a different channel", async () => {
    const channel = ref("c1");
    mount({ render: () => h(Chatbot, { ...base, channelId: channel.value }) });
    await nextTick();
    const widget = document.querySelector(".vq-chatbot");
    channel.value = "c2";
    await nextTick();
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
    expect(document.querySelector(".vq-chatbot")).not.toBe(widget);
    expect(clients).toHaveLength(2);
  });

  it("works with v-model:open in both directions", async () => {
    const open = ref(false);
    mount({ render: () => h(Chatbot, { ...base, open: open.value, "onUpdate:open": (next: boolean) => (open.value = next) }) });
    await nextTick();
    const panel = () => document.querySelector<HTMLElement>(".vq-chatbot__panel");
    expect(panel()?.hidden).toBe(true);

    document.querySelector<HTMLElement>(".vq-chatbot__launcher")?.click();
    expect(open.value).toBe(true);
    await nextTick();
    expect(panel()?.hidden).toBe(false);

    open.value = false;
    await nextTick();
    expect(panel()?.hidden).toBe(true);
  });

  it("leaves booleans that weren't given alone, and takes them when they are", async () => {
    const flags = reactive<{ launcher?: boolean; showMenu?: boolean }>({});
    mount({ render: () => h(Chatbot, { ...base, ...flags }) });
    await nextTick();
    expect(document.querySelector<HTMLElement>(".vq-chatbot__launcher")?.hidden).toBe(false);
    expect(document.querySelector<HTMLElement>(".vq-chatbot__menu")?.hidden).toBe(false);
    flags.launcher = false;
    flags.showMenu = false;
    await nextTick();
    expect(document.querySelector<HTMLElement>(".vq-chatbot__launcher")?.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>(".vq-chatbot__menu")?.hidden).toBe(true);
  });

  it("exposes open, close, toggle and the widget, and says when it is ready", async () => {
    const exposed = ref<ChatbotExposed>();
    const ready = vi.fn<(chatbot: ChatbotInstance) => void>();
    mount({ render: () => h(Chatbot, { ...base, ref: exposed, onReady: ready }) });
    await nextTick();
    expect(ready).toHaveBeenCalledWith(exposed.value?.instance());
    exposed.value?.open();
    expect(exposed.value?.instance()?.isOpen).toBe(true);
    exposed.value?.toggle();
    expect(exposed.value?.instance()?.isOpen).toBe(false);
  });

  it("fills an element of its own when inline, and passes class and style on to it", async () => {
    mount({ render: () => h(Chatbot, { ...base, display: "inline", class: "support-chat", style: { height: "480px" } }) });
    await tick();
    const host = container.querySelector<HTMLElement>(".vq-chatbot-host");
    expect(host?.classList.contains("support-chat")).toBe(true);
    expect(host?.style.height).toBe("480px");
    expect(host?.querySelector(".vq-chatbot--inline .vq-chatbot__panel")).not.toBeNull();
    expect(clients[0]?.status).toBe("connected");
  });

  it("renders on a server without touching anything", async () => {
    const floating = await renderToString(createSSRApp({ render: () => h(Chatbot, base) }));
    expect(floating).toBe("<!---->");
    const inline = await renderToString(createSSRApp({ render: () => h(Chatbot, { ...base, display: "inline" }) }));
    expect(inline).toBe('<div class="vq-chatbot-host"></div>');
    expect(clients).toHaveLength(0);
  });

  it("says why, rather than breaking the page, when the options can't work", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mount({ render: () => h(Chatbot, { channelId: "c1" }) });
    await nextTick();
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/endpoint for a public channel/));
    expect(document.querySelector(".vq-chatbot")).toBeNull();
  });
});

describe("the plugin", () => {
  it("registers the component everywhere, with the options given to app.use as its defaults", async () => {
    const Page = defineComponent({ template: '<VeloquixChatbot title="From the prop" />' });
    mount(
      { render: () => h(Page) },
      (created) => created.use(VeloquixChatbot, { ...base, title: "From the plugin", theme: { accent: "#0f766e" }, launcher: { text: "Chat" } }),
    );
    await nextTick();
    expect(document.querySelectorAll("body > .vq-chatbot")).toHaveLength(1);
    // A prop wins over the plugin's default; what no prop names comes from the plugin.
    expect(document.querySelector(".vq-chatbot__title")?.textContent).toBe("From the prop");
    expect(document.querySelector<HTMLElement>(".vq-chatbot")?.style.getPropertyValue("--vq-chatbot-accent")).toBe("#0f766e");
    expect(document.querySelector(".vq-chatbot__launcher-text")?.textContent).toBe("Chat");
  });
});

describe("useChatbot", () => {
  let latest: UseChatbotResult;
  const probe = (options: Parameters<typeof useChatbot>[0]) =>
    defineComponent({
      setup() {
        latest = useChatbot(options);
        return () => h("output", latest.state.value.messages.map((message) => message.text).join("|"));
      },
    });

  it("is the conversation as a ref: it connects once mounted and follows what is said", async () => {
    mount(probe({ ...base, greeting: "Hi!" }));
    await tick();
    expect(latest.state.value.status).toBe("connected");
    expect(container.textContent).toBe("Hi!");

    await latest.send("hello");
    clients[0]?.push({ type: "message", text: "Hello there" });
    await nextTick();
    expect(container.textContent).toBe("Hi!|hello|Hello there");
    expect(latest.state.value.busy).toBe(false);
  });

  it("follows reactive options, and lets go when its component goes", async () => {
    const options = reactive({ ...base, greeting: "Hi!", active: false });
    mount(probe(() => options));
    await tick();
    expect(clients[0]?.connects).toEqual([]);

    options.greeting = "Welcome!";
    options.active = true;
    await tick();
    expect(container.textContent).toBe("Welcome!");
    expect(clients[0]?.status).toBe("connected");

    app?.unmount();
    app = undefined;
    expect(clients[0]?.status).toBe("idle");
  });
});
