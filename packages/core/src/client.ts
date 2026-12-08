import {
  HttpTransportType,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection,
} from "@microsoft/signalr";

import type {
  ChatConnectionMode,
  ChatConnectionOptions,
  ChatConnectionStatus,
  ChatFrame,
  ChatSession,
  ChatSessionTicket,
} from "./types.js";

/** A session route said no: `status` 400 means the chat is over (`reason` says why); 404, unknown or expired. */
export class ChatSessionError extends Error {
  constructor(
    readonly status: number,
    /** Why, in words meant for the person, when the service gave any. */
    readonly reason?: string,
    /** Whatever else the route answered, for whoever is setting the widget up. Never shown to visitors. */
    readonly detail?: string,
  ) {
    super(reason ?? `The chat session request failed (${status}).`);
    this.name = "ChatSessionError";
  }

  /** The chat has ended and can't be picked back up. */
  get over(): boolean {
    return this.status === 400;
  }

  /** The chat is unknown or has expired; start a new one. */
  get unknown(): boolean {
    return this.status === 404;
  }
}

/** A connection attempt was given up on purpose: `stop()` or another `connect()` overtook it. */
export class ChatCancelledError extends Error {
  constructor() {
    super("The connection attempt was cancelled.");
    this.name = "ChatCancelledError";
  }
}

export type ChatClientEvents = {
  /** The whole conversation so far, sent on every connect. Replaces whatever the client showed. */
  transcript: (frames: ChatFrame[]) => void;
  /** One new frame. */
  frame: (frame: ChatFrame) => void;
  status: (status: ChatConnectionStatus) => void;
  /** The idle warning is on (true) or cleared (false). */
  idleWarning: (on: boolean) => void;
  /** The connection was dropped for inactivity; `connect` picks the chat back up. */
  idle: () => void;
  /** The connection closed on an error and will not come back on its own. */
  closed: (error: Error | undefined) => void;
};

/** The part of `ChatClient` a conversation needs. Anything with this shape can stand in for it (tests, demos). */
export type ChatClientLike = {
  readonly status: ChatConnectionStatus;
  on<K extends keyof ChatClientEvents>(event: K, listener: ChatClientEvents[K]): () => void;
  connect(instanceId?: string): Promise<ChatSession>;
  send(text: string, metadata?: Record<string, string>): Promise<void>;
  stillHere(): void;
  stop(): Promise<void>;
};

type Listeners = { [K in keyof ChatClientEvents]: Set<ChatClientEvents[K]> };

const defaultIdleTimeoutMinutes = 15;
const defaultIdleWarningMinutes = 2;
const minute = 60_000;
const defaultHubPath = "/v1/webchat/hub";

/** Which way in the options describe: a browser token means anonymous, anything else relayed. */
export function connectionMode(options: ChatConnectionOptions): ChatConnectionMode {
  return options.browserToken ? "anonymous" : "relayed";
}

/** What is missing or wrong in the connection options, in words. Undefined when they can be used. */
export function connectionProblem(options: ChatConnectionOptions): string | undefined {
  if (!options.channelId) {
    return "channelId is required.";
  }
  if (options.browserToken) {
    if (options.browserToken.startsWith("wcb_")) {
      return "browserToken holds a backend token (wcb_…). Backend tokens are secrets and must never reach a browser: use the channel's browser token (wcp_…), or a relayed chat (sessionUrl).";
    }
    if (!options.endpoint) {
      return "endpoint is required with browserToken: the Veloquix chat endpoint shown with the channel in the portal.";
    }
    return undefined;
  }
  if (!options.sessionUrl && !options.openSession) {
    return "Give browserToken and endpoint for an anonymous chat, or sessionUrl for a relayed one.";
  }
  return undefined;
}

/**
 * One chat: a session from a session route, then one WebSocket to the Veloquix hub. Everything the person
 * sees arrives as frames (the transcript on connect, then one at a time); what they say goes up with `send`.
 * The client keeps nothing but the connection.
 *
 * The options object is read when it is needed rather than copied, so changing a field on it (new metadata,
 * a fresh `prepareRequest`) takes effect on the next request.
 */
export class ChatClient implements ChatClientLike {
  private readonly options: ChatConnectionOptions;
  private readonly listeners: Listeners = {
    transcript: new Set(),
    frame: new Set(),
    status: new Set(),
    idleWarning: new Set(),
    idle: new Set(),
    closed: new Set(),
  };
  private connection: HubConnection | undefined;
  private currentSession: ChatSession | undefined;
  private currentStatus: ChatConnectionStatus = "idle";
  private warningTimer: ReturnType<typeof setTimeout> | undefined;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private warningOn = false;
  /** Counts connects and stops, so an attempt that was overtaken knows it. */
  private attempt = 0;

  constructor(options: ChatConnectionOptions) {
    this.options = options;
  }

  get session(): ChatSession | undefined {
    return this.currentSession;
  }

  get status(): ChatConnectionStatus {
    return this.currentStatus;
  }

  on<K extends keyof ChatClientEvents>(event: K, listener: ChatClientEvents[K]): () => void {
    const set = this.listeners[event] as Set<ChatClientEvents[K]>;
    set.add(listener);
    return () => void set.delete(listener);
  }

  /**
   * Gets a session (a new chat, or `instanceId` picked back up) and connects to it. Throws `ChatSessionError`
   * when the session route refuses: `over` for a chat that has ended, `unknown` for one that is gone, in which
   * case start again without an instance id. Throws `ChatCancelledError` when `stop()` or another `connect()`
   * overtook this one.
   */
  async connect(instanceId?: string): Promise<ChatSession> {
    await this.stop();
    const attempt = ++this.attempt;
    this.setStatus("connecting");

    let session: ChatSession;
    try {
      session = await openSession(this.options, instanceId);
    } catch (error) {
      if (attempt !== this.attempt) {
        throw new ChatCancelledError();
      }
      this.setStatus("idle");
      throw asError(error);
    }
    if (attempt !== this.attempt) {
      throw new ChatCancelledError();
    }
    this.currentSession = session;

    const url = `${session.hubUrl}?channel=${encodeURIComponent(session.channelId)}&instance=${encodeURIComponent(session.instanceId)}`;
    const connection = new HubConnectionBuilder()
      .withUrl(url, {
        // WebSockets only, and no negotiate round trip: the instance id is the credential, so there is
        // no header to carry and nothing for a CORS preflight to check.
        transport: HttpTransportType.WebSockets,
        skipNegotiation: true,
      })
      .withAutomaticReconnect([0, 2_000, 5_000, 10_000, 30_000])
      .configureLogging(LogLevel.Warning)
      .build();

    connection.on("transcript", (frames: ChatFrame[] | null) => {
      this.touch();
      this.emit("transcript", frames ?? []);
    });
    connection.on("receive", (frame: ChatFrame) => {
      this.touch();
      this.emit("frame", frame);
    });
    connection.onreconnecting(() => {
      if (this.connection === connection) {
        this.setStatus("reconnecting");
      }
    });
    connection.onreconnected(() => {
      if (this.connection !== connection) {
        return;
      }
      // The hub replays the transcript on every connect, so nothing missed meanwhile is lost.
      this.setStatus("connected");
      this.touch();
    });
    connection.onclose((error) => {
      if (this.connection !== connection) {
        return;
      }
      this.connection = undefined;
      this.clearIdleTimers();
      this.setStatus("disconnected");
      this.emit("closed", error);
    });

    this.connection = connection;
    try {
      await connection.start();
    } catch (error) {
      if (this.connection !== connection) {
        throw new ChatCancelledError();
      }
      this.connection = undefined;
      this.setStatus("idle");
      throw asError(error);
    }
    if (this.connection !== connection) {
      void connection.stop().catch(() => undefined);
      throw new ChatCancelledError();
    }
    this.setStatus("connected");
    this.touch();
    return session;
  }

  /** Says something. The reply arrives as frames, not on this call. */
  async send(text: string, metadata: Record<string, string> = {}): Promise<void> {
    const connection = this.connection;
    if (!connection || connection.state !== HubConnectionState.Connected) {
      throw new Error("The chat is not connected.");
    }
    this.touch();
    await connection.invoke("send", text, { ...this.options.metadata, ...metadata });
  }

  /** The person said they're still here: the idle clock starts over, nothing goes to the service. */
  stillHere(): void {
    this.touch();
  }

  /** Closes the connection. The chat itself stays open on the service for a day. */
  async stop(): Promise<void> {
    this.attempt += 1;
    const connection = this.connection;
    this.connection = undefined;
    this.clearIdleTimers();
    if (connection) {
      await connection.stop().catch(() => undefined);
    }
    if (this.currentStatus !== "idle") {
      this.setStatus("idle");
    }
  }

  private touch(): void {
    this.clearIdleTimers();
    const timeout = this.options.idleTimeoutMinutes ?? defaultIdleTimeoutMinutes;
    if (!this.connection || !(timeout > 0)) {
      return;
    }
    const warning = Math.min(this.options.idleWarningMinutes ?? defaultIdleWarningMinutes, timeout);
    if (warning > 0) {
      this.warningTimer = setTimeout(() => {
        this.warningOn = true;
        this.emit("idleWarning", true);
      }, (timeout - warning) * minute);
    }
    this.idleTimer = setTimeout(() => {
      void this.stop().then(() => {
        this.setStatus("disconnected");
        this.emit("idle");
      });
    }, timeout * minute);
  }

  private clearIdleTimers(): void {
    if (this.warningTimer) {
      clearTimeout(this.warningTimer);
      this.warningTimer = undefined;
    }
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
    if (this.warningOn) {
      this.warningOn = false;
      this.emit("idleWarning", false);
    }
  }

  private setStatus(status: ChatConnectionStatus): void {
    if (this.currentStatus === status) {
      return;
    }
    this.currentStatus = status;
    this.emit("status", status);
  }

  private emit<K extends keyof ChatClientEvents>(event: K, ...args: Parameters<ChatClientEvents[K]>): void {
    for (const listener of [...this.listeners[event]]) {
      (listener as (...a: Parameters<ChatClientEvents[K]>) => void)(...args);
    }
  }
}

/**
 * Asks for a session the way the options say to: Veloquix directly with the browser token, or your own
 * session route. Exported for tests and for code that manages the connection itself; `ChatClient.connect`
 * uses it.
 */
export async function openSession(options: ChatConnectionOptions, instanceId: string | undefined): Promise<ChatSession> {
  const problem = connectionProblem(options);
  if (problem) {
    throw new Error(problem);
  }
  if (connectionMode(options) === "relayed" && options.openSession) {
    return toSession(options, await options.openSession(instanceId));
  }

  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const { url, init } = await sessionRequest(options, instanceId);
  const response = await fetchImpl(url, init);
  if (!response.ok) {
    const { reason, detail } = await refusal(response);
    throw new ChatSessionError(response.status, reason, detail);
  }
  return toSession(options, (await response.json()) as Partial<ChatSessionTicket> | null);
}

function toSession(options: ChatConnectionOptions, ticket: Partial<ChatSessionTicket> | null | undefined): ChatSession {
  if (!ticket || typeof ticket.instanceId !== "string" || !ticket.instanceId) {
    throw new Error("The session route answered without an instance id.");
  }
  return {
    channelId: ticket.channelId ?? options.channelId,
    instanceId: ticket.instanceId,
    hubUrl: ticket.hubUrl ?? hubUrlFor(options, ticket.hubPath),
    reconnected: ticket.reconnected === true,
  };
}

async function sessionRequest(
  options: ChatConnectionOptions,
  instanceId: string | undefined,
): Promise<{ url: string; init: RequestInit }> {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (options.browserToken) {
    headers["X-WebChat-Token"] = options.browserToken;
    return {
      url: `${trimSlashes(options.endpoint ?? "")}/v1/webchat/${encodeURIComponent(options.channelId)}/sessions`,
      init: {
        method: "POST",
        headers,
        body: JSON.stringify({ instanceId: instanceId ?? null }),
        credentials: "omit",
        cache: "no-store",
      },
    };
  }

  let url = options.sessionUrl ?? "";
  let init: RequestInit = {
    method: "POST",
    headers,
    // The channel goes along so one route can serve several chats.
    body: JSON.stringify({ instanceId: instanceId ?? null, channelId: options.channelId }),
    credentials: options.credentials ?? "include",
    cache: "no-store",
  };
  if (options.prepareRequest) {
    const { url: rewritten, ...rest } = await options.prepareRequest(url, init);
    url = rewritten ?? url;
    init = rest;
  }
  return { url, init };
}

/** What a refusing route said: `reason` when it is the service's own words for the person, `detail` otherwise. */
async function refusal(response: Response): Promise<{ reason?: string; detail?: string }> {
  let body: string;
  try {
    body = (await response.text()).trim();
  } catch {
    return {};
  }
  if (!body) {
    return {};
  }
  try {
    const parsed = JSON.parse(body) as unknown;
    if (typeof parsed === "string") {
      return { detail: parsed.slice(0, 300) };
    }
    if (parsed && typeof parsed === "object") {
      const { reason, title, detail } = parsed as { reason?: unknown; title?: unknown; detail?: unknown };
      if (typeof reason === "string" && reason) {
        return { reason };
      }
      const said = typeof detail === "string" ? detail : typeof title === "string" ? title : undefined;
      return said ? { detail: said.slice(0, 300) } : {};
    }
    return {};
  } catch {
    return { detail: body.slice(0, 300) };
  }
}

function hubUrlFor(options: ChatConnectionOptions, hubPath: string | undefined): string {
  if (!options.endpoint) {
    throw new Error("The session route must say where the hub is (hubUrl), or the widget must be given the Veloquix endpoint.");
  }
  return `${trimSlashes(options.endpoint)}/${trimSlashes(hubPath ?? defaultHubPath)}`;
}

function trimSlashes(value: string): string {
  return value.replace(/^\/+|\/+$/g, "");
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}
