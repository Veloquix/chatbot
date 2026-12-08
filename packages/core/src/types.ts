/** What the bot is waiting for. The widget picks the input (or buttons) to match. */
export type ChatInputType =
  | "None"
  | "FreeText"
  | "Number"
  | "Date"
  | "Time"
  | "Email"
  | "PhoneNumber"
  | "Boolean"
  | "Selection"
  /**
   * The bot is waiting for the person to call in: `options` holds the number(s) to dial (value E.164, label as
   * shown) and `hint` the instructions. The chat must stay open, since the call joins it; typing is still allowed.
   */
  | "PhoneCall";

export type ChatOption = {
  value: string;
  label: string;
};

export type ChatExpectedInput = {
  type: ChatInputType;
  hint?: string | null;
  minimum?: string | null;
  maximum?: string | null;
  step?: number | null;
  options: ChatOption[];
};

export type ChatSpeaker = "user" | "bot" | "agent" | "system";

export type ChatMessage = {
  id: string;
  speaker: ChatSpeaker;
  text: string;
  /** Display name, for agent messages. */
  name?: string;
  /** ISO-8601 timestamp, when the service supplied one. */
  timestamp?: string;
};

export type ChatFrameType = "message" | "input" | "handedOff" | "agentJoined" | "ended";

/**
 * One thing in the conversation, as the service keeps and pushes it. The transcript sent on connect is a list
 * of these; everything after arrives one at a time. Ids are stable, so a frame seen twice (replay, then live)
 * is kept once.
 */
export type ChatFrame = {
  id: string;
  type: ChatFrameType;
  speaker: ChatSpeaker;
  name?: string | null;
  text?: string | null;
  /** On an "input" frame: what the bot now waits for. */
  expecting?: ChatExpectedInput | null;
  timestamp: string;
};

/** What a session route answers: the chat the browser connects to. */
export type ChatSession = {
  channelId: string;
  instanceId: string;
  /** Absolute URL of the hub to connect to. */
  hubUrl: string;
  /** True when an existing chat was picked back up rather than started. */
  reconnected: boolean;
};

/**
 * A session as a session route may answer it: Veloquix's own answer (`hubPath`, relative to the endpoint) or
 * one your server completed (`hubUrl`, absolute).
 */
export type ChatSessionTicket = {
  channelId?: string;
  instanceId: string;
  hubUrl?: string;
  hubPath?: string;
  reconnected?: boolean;
};

export type ChatConnectionStatus = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected";

/** Colour scheme of the widget. `auto` follows the visitor's operating system. */
export type ChatColorScheme = "light" | "dark" | "auto";

/**
 * What `prepareRequest` may return: the request options to use, optionally with a different `url`
 * (for example to rewrite the host).
 */
export type ChatPreparedRequest = RequestInit & { url?: string };

export type ChatPrepareRequest = (url: string, init: RequestInit) => ChatPreparedRequest | Promise<ChatPreparedRequest>;

/**
 * How to reach a chat channel. There are two ways in, chosen by which fields are set:
 *
 * - **Anonymous**: `browserToken` and `endpoint`. The widget asks Veloquix for a session itself; Veloquix
 *   checks the page's origin against the channel's allowed origins. Visitors are not identified.
 * - **Relayed**: `sessionUrl` (or `openSession`). The widget asks *your* server for a session; your server
 *   knows who is signed in and opens the session with Veloquix on their behalf. No Veloquix credential ever
 *   reaches the browser.
 */
export type ChatConnectionOptions = {
  /** The chat channel's id. */
  channelId: string;
  /** Anonymous chats: the channel's browser token (`wcp_…`). Safe to publish; it only works from the allowed origins. */
  browserToken?: string;
  /**
   * The Veloquix chat endpoint for your region, shown with the channel in the portal. Required for anonymous
   * chats. For relayed chats it is only needed when your session route answers without a `hubUrl`.
   */
  endpoint?: string;
  /** Relayed chats: your own server's session route. */
  sessionUrl?: string;
  /** Relayed chats, instead of `sessionUrl`: your own code that gets a session (for example through your API client). */
  openSession?: (instanceId: string | undefined) => Promise<ChatSessionTicket>;
  /** Fetch credentials mode for `sessionUrl`. Default `"include"`, so your cookie reaches your server. */
  credentials?: RequestCredentials;
  /** Applied to the `sessionUrl` request, for example to add a CSRF or authorization header. */
  prepareRequest?: ChatPrepareRequest;
  /** A fetch implementation to use instead of the global one. */
  fetch?: typeof globalThis.fetch;
  /** Sent with every message, for the bot and for agents to see. */
  metadata?: Record<string, string>;
  /**
   * Drop the connection after this long with nothing said either way. The chat itself is kept for a day;
   * reconnecting picks it up. Default 15 minutes; 0 disables it.
   */
  idleTimeoutMinutes?: number;
  /** How long before the drop to raise the "still there?" prompt. Default 2 minutes. */
  idleWarningMinutes?: number;
};

export type ChatConnectionMode = "anonymous" | "relayed";
