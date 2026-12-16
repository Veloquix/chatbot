import { StrictMode, act, createElement, createRef, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatClientLike, ChatConnectionOptions } from "@veloquix/chatbot";

import { createFakeClient, type FakeChatClient } from "../../core/src/testing.js";
import { Chatbot, useChatbot, type ChatbotHandle, type ChatbotProps, type UseChatbotResult } from "./index.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const settle = () => act(() => tick());

let clients: FakeChatClient[] = [];
const createClient = (connection: ChatConnectionOptions): ChatClientLike => {
  const client = createFakeClient(connection);
  clients.push(client);
  return client;
};
const base: ChatbotProps = { channelId: "c1", persist: false, createClient };

let container: HTMLElement;
let root: Root;
const render = (element: ReactElement) => act(() => root.render(element));
const chatbot = (props: Partial<ChatbotProps> = {}) => createElement(Chatbot, { ...base, ...props });

beforeEach(() => {
  clients = [];
  document.body.innerHTML = "";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.restoreAllMocks();
});

describe("<Chatbot />", () => {
  it("draws the floating widget on the body and nothing where it stands", async () => {
    await render(chatbot({ title: "Support" }));
    expect(container.innerHTML).toBe("");
    expect(document.querySelectorAll("body > .vq-chatbot")).toHaveLength(1);
    expect(document.querySelector(".vq-chatbot__title")?.textContent).toBe("Support");
  });

  it("makes one widget under StrictMode, and none are left after unmounting", async () => {
    await render(createElement(StrictMode, null, chatbot({ defaultOpen: true })));
    await settle();
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
    expect(clients.filter((client) => client.status === "connected")).toHaveLength(1);
    await render(createElement("p"));
    expect(document.querySelector(".vq-chatbot")).toBeNull();
    expect(clients.every((client) => client.status === "idle")).toBe(true);
  });

  it("changes the widget in place as props change, and takes away what is no longer given", async () => {
    await render(chatbot({ title: "Support", theme: { accent: "#0f766e" }, className: "mine" }));
    const widget = document.querySelector<HTMLElement>(".vq-chatbot");
    expect(widget?.style.getPropertyValue("--vq-chatbot-accent")).toBe("#0f766e");

    await render(chatbot({ title: "Help", position: "bottom-left" }));
    expect(document.querySelector(".vq-chatbot")).toBe(widget);
    expect(document.querySelector(".vq-chatbot__title")?.textContent).toBe("Help");
    expect(widget?.style.getPropertyValue("--vq-chatbot-accent")).toBe("");
    expect(widget?.classList.contains("mine")).toBe(false);
    expect(widget?.classList.contains("vq-chatbot--bottom-left")).toBe(true);
    expect(clients).toHaveLength(1);
  });

  it("starts over for a different channel", async () => {
    await render(chatbot());
    const widget = document.querySelector(".vq-chatbot");
    await render(chatbot({ channelId: "c2" }));
    expect(document.querySelectorAll(".vq-chatbot")).toHaveLength(1);
    expect(document.querySelector(".vq-chatbot")).not.toBe(widget);
    expect(clients).toHaveLength(2);
  });

  it("follows `open` and reports the person's own opening and closing", async () => {
    const onOpenChange = vi.fn();
    await render(chatbot({ open: false, onOpenChange }));
    expect(document.querySelector<HTMLElement>(".vq-chatbot__panel")?.hidden).toBe(true);

    await act(() => document.querySelector<HTMLElement>(".vq-chatbot__launcher")?.click());
    expect(onOpenChange).toHaveBeenCalledWith(true);

    await render(chatbot({ open: true, onOpenChange }));
    expect(document.querySelector<HTMLElement>(".vq-chatbot__panel")?.hidden).toBe(false);
    await render(chatbot({ open: false, onOpenChange }));
    expect(document.querySelector<HTMLElement>(".vq-chatbot__panel")?.hidden).toBe(true);
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });

  it("gives a ref the means to open it, and the widget itself", async () => {
    const ref = createRef<ChatbotHandle>();
    const onReady = vi.fn();
    await render(createElement(Chatbot, { ...base, ref, onReady }));
    expect(onReady).toHaveBeenCalledWith(ref.current?.instance);
    await act(() => ref.current?.open());
    expect(ref.current?.instance?.isOpen).toBe(true);
    await act(() => ref.current?.toggle());
    expect(ref.current?.instance?.isOpen).toBe(false);
  });

  it("fills an element of its own when inline", async () => {
    await render(chatbot({ display: "inline", style: { height: 480 } }));
    await settle();
    const host = container.querySelector<HTMLElement>(".vq-chatbot-host");
    expect(host?.style.height).toBe("480px");
    expect(host?.querySelector(".vq-chatbot--inline .vq-chatbot__panel")).not.toBeNull();
    expect(document.querySelector("body > .vq-chatbot")).toBeNull();
    expect(clients[0]?.status).toBe("connected");
  });

  it("renders on a server without touching anything", () => {
    expect(renderToString(chatbot())).toBe("");
    expect(renderToString(chatbot({ display: "inline" }))).toBe('<div class="vq-chatbot-host"></div>');
    expect(clients).toHaveLength(0);
  });

  it("says why, rather than breaking the page, when the options can't work", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await render(createElement(Chatbot, { channelId: "c1" }));
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/endpoint for a public channel/));
    expect(document.querySelector(".vq-chatbot")).toBeNull();
  });
});

describe("useChatbot", () => {
  let latest: UseChatbotResult;
  function Probe(props: { active?: boolean; channelId?: string; greeting?: string }) {
    latest = useChatbot({ channelId: props.channelId ?? "c1", persist: false, createClient, greeting: props.greeting, active: props.active });
    return createElement("output", null, latest.messages.map((message) => message.text).join("|"));
  }

  it("is the conversation as state: it connects while active and follows what is said", async () => {
    await render(createElement(Probe, { greeting: "Hi!" }));
    await settle();
    expect(latest.status).toBe("connected");
    expect(container.textContent).toBe("Hi!");

    await act(() => latest.send("hello"));
    await act(() => void clients[0]?.push({ type: "message", text: "Hello there" }));
    expect(container.textContent).toBe("Hi!|hello|Hello there");
    expect(latest.busy).toBe(false);
  });

  it("holds no connection while inactive, or after unmounting", async () => {
    await render(createElement(Probe, { active: false }));
    await settle();
    expect(clients[0]?.connects).toEqual([]);
    await render(createElement(Probe, { active: true }));
    await settle();
    expect(clients[0]?.status).toBe("connected");
    await render(createElement("p"));
    expect(clients[0]?.status).toBe("idle");
  });

  it("starts another conversation for another channel, and takes a new greeting in place", async () => {
    await render(createElement(Probe, { greeting: "Hi!" }));
    await settle();
    const first = latest.controller;
    await render(createElement(Probe, { greeting: "Welcome!" }));
    expect(latest.controller).toBe(first);
    expect(container.textContent).toBe("Welcome!");

    await render(createElement(Probe, { channelId: "c2" }));
    await settle();
    expect(latest.controller).not.toBe(first);
    expect(clients[clients.length - 1]?.status).toBe("connected");
    expect(clients[0]?.status).toBe("idle");
  });
});
