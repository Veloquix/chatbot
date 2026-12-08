/**
 * A stand-in for the connection, for this repository's tests and its demo page. Not part of the package.
 *
 * It behaves like the service as far as the widget can tell: `connect` answers a session and replays the
 * transcript, `send` echoes the person's line back as a frame, and the test (or the demo's scripted bot)
 * pushes whatever frames it likes with `push`.
 */
import { ChatCancelledError, ChatSessionError, type ChatClientEvents, type ChatClientLike } from "./client.js";
import type { ChatConnectionOptions, ChatConnectionStatus, ChatFrame, ChatSession } from "./types.js";

export type FakeChatClient = ChatClientLike & {
  /** Every text `send` was called with, in order. */
  readonly sent: string[];
  /** The instance ids `connect` was asked to pick up (undefined for a new chat). */
  readonly connects: Array<string | undefined>;
  /** Delivers a frame as the service would, and keeps it for the next transcript. */
  push(frame: Partial<ChatFrame> & Pick<ChatFrame, "type">): ChatFrame;
  /** Fires one of the client's events directly. */
  emit<K extends keyof ChatClientEvents>(event: K, ...args: Parameters<ChatClientEvents[K]>): void;
  /** What the next `connect` does instead of succeeding. Cleared once used. */
  failNextConnect(error: Error): void;
  /** What the next `send` does instead of succeeding. Cleared once used. */
  failNextSend(error: Error): void;
  /** Loses the connection for good, as when the network goes away. */
  drop(error?: Error): void;
};

export type FakeChatClientOptions = {
  /** Called after each message the person sends, so a scripted bot can answer. */
  onSend?: (text: string, client: FakeChatClient) => void;
  /** Called after each connect that started a new chat. */
  onStart?: (client: FakeChatClient) => void;
  /** How long `connect` takes, in milliseconds. Default 0 (the next microtask). */
  connectDelay?: number;
};

let frameSequence = 0;
let instanceSequence = 0;

export function createFakeClient(connection: ChatConnectionOptions, options: FakeChatClientOptions = {}): FakeChatClient {
  const listeners: { [K in keyof ChatClientEvents]: Set<ChatClientEvents[K]> } = {
    transcript: new Set(),
    frame: new Set(),
    status: new Set(),
    idleWarning: new Set(),
    idle: new Set(),
    closed: new Set(),
  };
  const transcripts = new Map<string, ChatFrame[]>();
  let status: ChatConnectionStatus = "idle";
  let instanceId: string | undefined;
  let connectFailure: Error | undefined;
  let sendFailure: Error | undefined;
  let attempt = 0;

  const emit = <K extends keyof ChatClientEvents>(event: K, ...args: Parameters<ChatClientEvents[K]>) => {
    for (const listener of [...listeners[event]]) {
      (listener as (...a: Parameters<ChatClientEvents[K]>) => void)(...args);
    }
  };
  const setStatus = (next: ChatConnectionStatus) => {
    if (status !== next) {
      status = next;
      emit("status", next);
    }
  };

  const client: FakeChatClient = {
    sent: [],
    connects: [],
    get status() {
      return status;
    },
    on(event, listener) {
      listeners[event].add(listener);
      return () => void listeners[event].delete(listener);
    },
    async connect(wanted) {
      const mine = (attempt += 1);
      client.connects.push(wanted);
      setStatus("connecting");
      await new Promise((resolve) => setTimeout(resolve, options.connectDelay ?? 0));
      if (mine !== attempt) {
        throw new ChatCancelledError();
      }
      if (connectFailure) {
        const failure = connectFailure;
        connectFailure = undefined;
        setStatus("idle");
        throw failure;
      }
      if (wanted && !transcripts.has(wanted)) {
        setStatus("idle");
        throw new ChatSessionError(404);
      }
      const started = !wanted;
      instanceId = wanted ?? `instance-${(instanceSequence += 1)}`;
      if (started) {
        transcripts.set(instanceId, []);
      }
      const session: ChatSession = {
        channelId: connection.channelId,
        instanceId,
        hubUrl: "wss://fake.invalid/hub",
        reconnected: !started,
      };
      setStatus("connected");
      emit("transcript", [...(transcripts.get(instanceId) ?? [])]);
      if (started) {
        options.onStart?.(client);
      }
      return session;
    },
    async send(text) {
      if (status !== "connected") {
        throw new Error("The chat is not connected.");
      }
      if (sendFailure) {
        const failure = sendFailure;
        sendFailure = undefined;
        throw failure;
      }
      client.sent.push(text);
      client.push({ type: "message", speaker: "user", text });
      options.onSend?.(text, client);
    },
    stillHere() {
      emit("idleWarning", false);
    },
    async stop() {
      attempt += 1;
      setStatus("idle");
    },
    push(partial) {
      const frame: ChatFrame = {
        id: `frame-${(frameSequence += 1)}`,
        speaker: partial.type === "message" ? "bot" : "system",
        timestamp: new Date().toISOString(),
        ...partial,
      };
      if (instanceId) {
        transcripts.get(instanceId)?.push(frame);
      }
      if (status === "connected") {
        emit("frame", frame);
      }
      return frame;
    },
    emit,
    failNextConnect(error) {
      connectFailure = error;
    },
    failNextSend(error) {
      sendFailure = error;
    },
    drop(error) {
      setStatus("disconnected");
      emit("closed", error);
    },
  };
  return client;
}
