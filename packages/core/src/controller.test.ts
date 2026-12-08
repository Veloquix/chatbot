import { afterEach, describe, expect, it, vi } from "vitest";

import { ChatSessionError } from "./client.js";
import { ChatController, type ChatControllerOptions, type ChatState } from "./controller.js";
import { memoryStorage } from "./storage.js";
import { createFakeClient, type FakeChatClient, type FakeChatClientOptions } from "./testing.js";

const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function setup(options: Partial<ChatControllerOptions> = {}, fake: FakeChatClientOptions = {}) {
  let client!: FakeChatClient;
  const storage = options.storage ?? memoryStorage();
  const controller = new ChatController({
    channelId: "c1",
    storage,
    createClient: (connection) => (client = createFakeClient(connection, fake)),
    ...options,
  });
  const states: ChatState[] = [];
  controller.subscribe((state) => states.push(state));
  return { controller, client, storage, states };
}

const warn = () => vi.spyOn(console, "warn").mockImplementation(() => undefined);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("connecting", () => {
  it("holds no connection until it is active, and starts with the greeting", async () => {
    const { controller, client } = setup({ greeting: "Hi!" });
    await tick();
    expect(client.connects).toEqual([]);
    expect(controller.state.status).toBe("idle");
    expect(controller.state.messages.map((m) => m.text)).toEqual(["Hi!"]);
  });

  it("connects when activated and remembers the chat", async () => {
    const { controller, client, storage } = setup();
    controller.setActive(true);
    await tick();
    expect(client.connects).toEqual([undefined]);
    expect(controller.state.status).toBe("connected");
    expect(controller.state.instanceId).toBeDefined();
    expect(storage.getItem("vq-chatbot:instance:c1")).toBe(controller.state.instanceId);
  });

  it("remembers nothing when told not to persist", async () => {
    const { controller, storage } = setup({ persist: false });
    controller.setActive(true);
    await tick();
    expect(controller.state.status).toBe("connected");
    expect(storage.getItem("vq-chatbot:instance:c1")).toBeNull();
  });

  it("drops the connection when deactivated and picks the same chat up again", async () => {
    const { controller, client } = setup();
    controller.setActive(true);
    await tick();
    const instance = controller.state.instanceId;
    client.push({ type: "message", text: "Hello!" });
    controller.setActive(false);
    await tick();
    expect(controller.state.status).toBe("idle");

    controller.setActive(true);
    await tick();
    expect(client.connects).toEqual([undefined, instance]);
    expect(controller.state.messages.map((m) => m.text)).toEqual(["Hello!"]);
  });

  it("picks a remembered chat back up after a reload", async () => {
    const storage = memoryStorage();
    storage.setItem("vq-chatbot:instance:c1", "gone-1");
    const { controller, client } = setup({ storage });
    controller.setActive(true);
    await tick(20);
    // The fake has never heard of "gone-1": it answers 404, and the controller starts a fresh chat.
    expect(client.connects).toEqual(["gone-1", undefined]);
    expect(controller.state.status).toBe("connected");
    expect(controller.state.ended).toBe(false);
    expect(storage.getItem("vq-chatbot:instance:c1")).toBe(controller.state.instanceId);
  });

  it("shows the ending when the chat was over, in the service's words", async () => {
    const storage = memoryStorage();
    storage.setItem("vq-chatbot:instance:c1", "old-1");
    const { controller, client } = setup({ storage });
    client.failNextConnect(new ChatSessionError(400, "You were away too long."));
    controller.setActive(true);
    await tick();
    expect(controller.state.ended).toBe(true);
    expect(controller.state.failed).toBe(false);
    expect(controller.state.endedReason).toBe("You were away too long.");
    expect(controller.state.messages[controller.state.messages.length - 1]).toMatchObject({ speaker: "system", text: "You were away too long." });
    expect(controller.state.error).toBeUndefined();
  });

  it("calls a chat that never got going failed, and explains to the developer", async () => {
    const warned = warn();
    const { controller, client } = setup({ browserToken: "wcp_x", endpoint: "https://chat" });
    client.failNextConnect(new ChatSessionError(403, undefined, "Origin is not allowed for this webchat."));
    controller.setActive(true);
    await tick();
    expect(controller.state).toMatchObject({ ended: true, failed: true, error: { kind: "connect" } });
    expect(controller.state.error?.message).toBeUndefined();
    expect(warned).toHaveBeenCalledTimes(1);
    expect(String(warned.mock.calls[0]?.[0])).toMatch(/allowed origins.*Origin is not allowed/);
  });

  it("keeps a conversation that was under way when reconnecting fails", async () => {
    warn();
    const { controller, client } = setup();
    controller.setActive(true);
    await tick();
    await controller.send("hello");
    client.drop(new Error("WebSocket closed with status code: 1006"));
    expect(controller.state).toMatchObject({ status: "disconnected", error: { kind: "connection" } });

    client.failNextConnect(new Error("Failed to fetch"));
    await controller.connect();
    expect(controller.state).toMatchObject({ ended: false, failed: false, error: { kind: "connect" } });
    expect(controller.state.messages.map((m) => m.text)).toEqual(["hello"]);

    await controller.connect();
    expect(controller.state).toMatchObject({ status: "connected", error: undefined });
  });

  it("is not thrown by being closed while it was still connecting", async () => {
    const warned = warn();
    const { controller, client } = setup({}, { connectDelay: 20 });
    controller.setActive(true);
    await tick(2);
    controller.setActive(false);
    await tick(40);
    expect(controller.state).toMatchObject({ status: "idle", ended: false, failed: false, error: undefined });
    expect(warned).not.toHaveBeenCalled();

    // And opening again right away connects, rather than waiting on the attempt that was given up.
    controller.setActive(true);
    controller.setActive(false);
    controller.setActive(true);
    await tick(60);
    expect(controller.state.status).toBe("connected");
    expect(client.connects.length).toBeGreaterThanOrEqual(2);
  });
});

describe("talking", () => {
  it("shows what was sent at once, then the service's copy in its place", async () => {
    const { controller, client, states } = setup();
    controller.setActive(true);
    await tick();
    states.length = 0;

    const sending = controller.send("  hello  ");
    await sending;
    expect(client.sent).toEqual(["hello"]);
    const echoed = states.find((state) => state.messages.some((m) => m.id.startsWith("pending-")));
    expect(echoed?.busy).toBe(true);
    expect(controller.state.messages).toHaveLength(1);
    expect(controller.state.messages[0]).toMatchObject({ speaker: "user", text: "hello" });
    expect(controller.state.messages[0]?.id.startsWith("frame-")).toBe(true);
    // The bot hasn't answered yet.
    expect(controller.state.busy).toBe(true);

    client.push({ type: "message", text: "Hi there" });
    expect(controller.state.busy).toBe(false);
    expect(controller.state.messages.map((m) => m.text)).toEqual(["hello", "Hi there"]);
  });

  it("shows a button's label while sending its value", async () => {
    const { controller, client, states } = setup();
    controller.setActive(true);
    await tick();
    await controller.send("yes", "Yes please");
    expect(client.sent).toEqual(["yes"]);
    expect(states.some((state) => state.messages.some((m) => m.text === "Yes please"))).toBe(true);
  });

  it("connects first when something is sent before the chat is open", async () => {
    const { controller, client } = setup();
    await controller.send("hello");
    expect(client.connects).toEqual([undefined]);
    expect(client.sent).toEqual(["hello"]);
  });

  it("sends nothing empty, nothing while waiting, nothing after the end", async () => {
    const { controller, client } = setup();
    controller.setActive(true);
    await tick();
    await controller.send("   ");
    await controller.send("one");
    await controller.send("two");
    expect(client.sent).toEqual(["one"]);

    client.push({ type: "ended", text: "Bye." });
    await controller.send("three");
    expect(client.sent).toEqual(["one"]);
    expect(controller.state).toMatchObject({ ended: true, endedReason: "Bye.", busy: false });
  });

  it("takes the line back when sending fails, with the service's words when it gave any", async () => {
    warn();
    const { controller, client } = setup();
    controller.setActive(true);
    await tick();
    client.failNextSend(
      new Error("An unexpected error occurred invoking 'send' on the server. HubException: Messages are at most 4000 characters."),
    );
    await controller.send("too long");
    expect(controller.state.messages).toEqual([]);
    expect(controller.state.busy).toBe(false);
    expect(controller.state.error).toEqual({ kind: "send", message: "Messages are at most 4000 characters." });

    client.failNextSend(new Error("socket hung up"));
    await controller.send("again");
    expect(controller.state.error).toEqual({ kind: "send", message: undefined });

    await controller.send("third time");
    expect(controller.state.error).toBeUndefined();
  });

  it("merges nothing of its own into state when a frame changes nothing visible", async () => {
    const { controller, client, states } = setup();
    controller.setActive(true);
    await tick();
    const frame = client.push({ type: "message", text: "Once" });
    states.length = 0;
    client.emit("frame", frame);
    expect(states).toHaveLength(0);
  });

  it("passes the idle warning along and resets it", async () => {
    const { controller, client } = setup();
    controller.setActive(true);
    await tick();
    client.emit("idleWarning", true);
    expect(controller.state.idleWarning).toBe(true);
    controller.stillHere();
    expect(controller.state.idleWarning).toBe(false);
  });
});

describe("starting over", () => {
  it("forgets the chat and begins another", async () => {
    const { controller, client, storage } = setup({ greeting: "Hi!" });
    controller.setActive(true);
    await tick();
    const first = controller.state.instanceId;
    await controller.send("hello");
    client.push({ type: "ended", text: "Bye." });

    await controller.startNewConversation();
    expect(controller.state).toMatchObject({ ended: false, status: "connected" });
    expect(controller.state.messages.map((m) => m.text)).toEqual(["Hi!"]);
    expect(controller.state.instanceId).not.toBe(first);
    expect(client.connects).toEqual([undefined, undefined]);
    expect(storage.getItem("vq-chatbot:instance:c1")).toBe(controller.state.instanceId);
  });

  it("only forgets while inactive: nothing connects until the chat is opened", async () => {
    const storage = memoryStorage();
    storage.setItem("vq-chatbot:instance:c1", "old-1");
    const { controller, client } = setup({ storage });
    await controller.startNewConversation();
    expect(client.connects).toEqual([]);
    expect(storage.getItem("vq-chatbot:instance:c1")).toBeNull();
  });
});

describe("options", () => {
  it("takes a new greeting while nothing has been said, and leaves a conversation alone", async () => {
    const { controller, client } = setup({ greeting: "Hi!" });
    controller.update({ greeting: "Welcome!" });
    expect(controller.state.messages.map((m) => m.text)).toEqual(["Welcome!"]);

    controller.setActive(true);
    await tick();
    client.push({ type: "message", text: "How can I help?" });
    controller.update({ greeting: "Too late" });
    expect(controller.state.messages.map((m) => m.text)).toEqual(["Welcome!", "How can I help?"]);
  });

  it("hands the same state object back until something changes", async () => {
    const { controller } = setup();
    const before = controller.state;
    expect(controller.getSnapshot()).toBe(before);
    controller.update({ metadata: { page: "/pricing" } });
    expect(controller.state).toBe(before);
    controller.setActive(true);
    await tick();
    expect(controller.state).not.toBe(before);
  });

  it("goes quiet once destroyed", async () => {
    const { controller, client, states } = setup();
    controller.setActive(true);
    await tick();
    controller.destroy();
    states.length = 0;
    client.push({ type: "message", text: "anyone?" });
    await controller.send("hello");
    await controller.connect();
    expect(states).toHaveLength(0);
    expect(client.sent).toEqual([]);
    expect(client.status).toBe("idle");
  });
});
