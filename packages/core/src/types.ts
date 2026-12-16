import type { ChatStorage } from "./storage.js";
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

/** What a fresh visitor pass is asked for with. */
export type ChatPassRequest = {
  channelId: string;
  /** Veloquix's visitor check page for this channel and this page's origin. */
  url: string;
  /** The only origin a pass may arrive from. */
  expectedOrigin: string;
};

/** Gets a visitor pass: shows the check page somewhere and resolves with the token it posts back. */
export type ChatRequestPass = (request: ChatPassRequest) => Promise<string>;

/**
 * How to reach a chat channel. There are two ways in, chosen by which fields are set:
 *
 * - **Public**: `endpoint`. Veloquix checks the page's origin against the channel's allowed origins and
 *   opens an anonymous session. When the channel checks its visitors, a new visitor is shown a short browser
 *   check first and keeps the pass it earns.
 * - **Relay**: `sessionUrl` (or `openSession`). Your server opens the session for a signed-in user and returns
 *   the ticket. The widget connects to the Veloquix WebSocket at the returned `hubUrl`.
 *
 * A session route wins when both are set.
 */
export type ChatConnectionOptions = {
  /** The chat channel's id. */
  channelId: string;
  /**
   * @deprecated Public channels no longer use a token: Veloquix identifies the chat by `channelId` and checks
   * the page's origin. Still accepted so existing embeds keep working; Veloquix ignores it.
   */
  browserToken?: string;
  /**
   * The Veloquix chat endpoint for your region. Required for a public channel. Relay packages return `hubUrl`
   * instead. Custom session routes that return a relative `hubPath` can still use this endpoint as its base.
   */
  endpoint?: string;
  /** Relay: your own server's session route. */
  sessionUrl?: string;
  /** Relay: get a session through your own API client in place of `sessionUrl`. */
  openSession?: (instanceId: string | undefined) => Promise<ChatSessionTicket>;
  /** Fetch credentials mode for `sessionUrl`. Default `"include"`, so your cookie reaches your server. */
  credentials?: RequestCredentials;
  /** Applied to the `sessionUrl` request, for example to add a CSRF or authorization header. */
  prepareRequest?: ChatPrepareRequest;
  /** A fetch implementation to use instead of the global one. */
  fetch?: typeof globalThis.fetch;
  /**
   * Public channels that check their visitors: where the visitor pass is kept between chats. Default: the
   * page's localStorage when there is one. Without storage a pass is asked for each time.
   */
  passStorage?: ChatStorage;
  /**
   * Public channels that check their visitors: gets a fresh visitor pass when Veloquix asks for one (a new
   * visitor, or a pass it no longer accepts). Default: `requestPassInBrowser`, which shows the check in a
   * frame over the page, or in a tab on browsers that would not keep its cookie in a frame. Supply your own
   * to place the frame inside your chat window, or where there is no DOM.
   */
  requestPass?: ChatRequestPass;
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
