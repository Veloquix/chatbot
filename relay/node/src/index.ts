/**
 * `@veloquix/chatbot-relay`: the server side of a relayed Veloquix chat.
 *
 * The chat widget, given a `sessionUrl`, asks your server for a session instead of asking Veloquix. Your
 * route works out who is signed in and hands that to `ChatRelay.openSession`, which opens the session with
 * Veloquix in that person's name and gives you the answer to send back.
 *
 *   const relay = new ChatRelay({ endpoint, channelId, relayKey });
 *
 *   app.post("/chat/sessions", requireLogin, express.json(), async (req, res) => {
 *     const answer = await relay.openSession(req.body?.instanceId, { id: req.user.id, name: req.user.name });
 *     res.status(answer.status).type(answer.contentType).send(answer.body);
 *   });
 */

/** Who the chat is for, as your server knows them. The bot and your agents see this as verified. */
export type ChatUser = {
  /** A stable id for the person in your own system. Required; up to 200 characters. */
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  /** BCP-47, for example `en-US`. */
  locale?: string;
  /** Anything else the bot or an agent should know. Up to 32 entries. */
  attributes?: Record<string, string>;
};

export type ChatRelayOptions = {
  /** The Veloquix chat endpoint for your deployment. */
  endpoint: string;
  /** The chat channel's id. */
  channelId: string;
  /**
   * The channel's relay key (`wcb_…`). The portal shows it once, when the channel is created, and can rotate
   * it. Keep it in your server's secret store.
   */
  relayKey?: string;
  /** Instead of `relayKey`: your application's client id, from the portal. */
  clientId?: string;
  /** Instead of `relayKey`: your application's client secret. Keep it in your server's secret store. */
  clientSecret?: string;
  /** Where application tokens come from. Default `https://auth.veloquix.com`. Not used with `relayKey`. */
  authority?: string;
  /** Instead of `relayKey`: your own way of getting an application token. */
  tokenProvider?: () => string | Promise<string>;
  /** A fetch implementation to use instead of the global one. */
  fetch?: typeof globalThis.fetch;
  /** How long to wait for Veloquix, in milliseconds. Default 10000. */
  timeoutMs?: number;
};

/** What to send back to the widget: write `status`, `contentType` and `body` to your response as they are. */
export type RelayAnswer = {
  status: number;
  /** JSON, already serialized. */
  body: string;
  contentType: "application/json";
};

/**
 * Something is wrong on your side of the relay (the configuration, the relay key, the channel) or Veloquix
 * could not be reached. Not for the visitor: let it become a 500, and read it in your logs.
 */
export class ChatRelayError extends Error {
  constructor(
    message: string,
    /** The HTTP status Veloquix answered with, when it answered. */
    readonly status?: number,
  ) {
    super(message);
    this.name = "ChatRelayError";
  }
}

const defaultAuthority = "https://auth.veloquix.com";
const defaultHubPath = "/v1/webchat/hub";
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const answer = (status: number, json: unknown): RelayAnswer => ({ status, body: JSON.stringify(json), contentType: "application/json" });
const trimEnd = (value: string) => value.replace(/\/+$/, "");
const clip = (text: string) => text.trim().slice(0, 300);

export class ChatRelay {
  private readonly endpoint: string;
  private readonly authority: string;
  private readonly fetch: typeof globalThis.fetch;
  private token: { value: string; expires: number } | undefined;

  constructor(private readonly options: ChatRelayOptions) {
    if (!options?.endpoint) {
      throw new ChatRelayError("endpoint is required: the Veloquix chat endpoint for your deployment.");
    }
    if (!guid.test(options.channelId ?? "")) {
      throw new ChatRelayError(`channelId "${options.channelId}" is not a channel id.`);
    }
    if (!options.relayKey && !options.tokenProvider && !(options.clientId && options.clientSecret)) {
      throw new ChatRelayError("relayKey is required: the channel's relay key, from the portal. (Or clientId and clientSecret, or tokenProvider, to use an application.)");
    }
    this.endpoint = trimEnd(options.endpoint);
    this.authority = trimEnd(options.authority ?? defaultAuthority);
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /**
   * Opens a chat for `user`, or picks `instanceId` back up, and resolves with the answer for the widget:
   * 200 with the session, 400 when the chat has ended (with the reason), 404 when it is gone or was never
   * this person's. Rejects with a `ChatRelayError` when the fault is on your side or Veloquix is unreachable.
   */
  async openSession(instanceId: string | null | undefined, user: ChatUser): Promise<RelayAnswer> {
    if (!user || typeof user.id !== "string" || !user.id.trim()) {
      throw new ChatRelayError("user.id is required: who is this chat for?");
    }
    const picksUp = typeof instanceId === "string" && instanceId !== "";
    if (picksUp && !guid.test(instanceId)) {
      // Not something Veloquix ever issued: as good as gone, and not worth asking about.
      return answer(404, {});
    }

    const body = JSON.stringify({ instanceId: picksUp ? instanceId : null, user: wire(user) });
    const url = `${this.endpoint}/v1/webchat/${this.options.channelId}/vouched-sessions`;
    const relayKey = this.options.relayKey;
    let response: Response;
    if (relayKey) {
      // The key is the whole credential: no token to ask for, and none to renew when it is refused.
      response = await this.post(url, body, { "X-WebChat-Token": relayKey });
    } else {
      response = await this.post(url, body, { Authorization: `Bearer ${await this.bearer(false)}` });
      if (response.status === 401) {
        // The token may have been revoked or outlived its welcome: once more with a new one.
        response = await this.post(url, body, { Authorization: `Bearer ${await this.bearer(true)}` });
      }
    }
    const text = await response.text().catch(() => "");

    switch (response.status) {
      case 200: {
        const ticket = parse(text);
        if (!ticket || typeof ticket.instanceId !== "string") {
          throw new ChatRelayError("Veloquix answered without a session.", 200);
        }
        if (typeof ticket.hubUrl !== "string") {
          // So the widget needs nothing but your route to find its way.
          ticket.hubUrl = `${this.endpoint}/${String(ticket.hubPath ?? defaultHubPath).replace(/^\/+/, "")}`;
        }
        return answer(200, ticket);
      }
      case 400: {
        const reason = parse(text)?.reason;
        if (typeof reason === "string") {
          return answer(400, { reason });
        }
        throw new ChatRelayError(`Veloquix would not take the request (400): ${clip(text)}`, 400);
      }
      case 403:
      case 404:
        if (picksUp) {
          // Gone, or someone else's: either way this person has no such chat, and the widget starts another.
          return answer(404, {});
        }
        throw response.status === 404
          ? new ChatRelayError("No Relay channel with this ID was found (404). Check channelId and endpoint and confirm the channel uses Relay.", 404)
          : new ChatRelayError(`Veloquix refused to open a chat on this channel (403): ${clip(text)}`, 403);
      case 401:
        if (relayKey) {
          throw new ChatRelayError("Veloquix refused the relay key (401). Check relayKey, or rotate the key on the channel in the portal.", 401);
        }
        throw new ChatRelayError("Veloquix refused the application's token (401). Check the client id and secret, and that the application belongs to the channel's account.", 401);
      default:
        throw new ChatRelayError(`The chat service failed (${response.status}): ${clip(text)}`, response.status);
    }
  }

  private async bearer(fresh: boolean): Promise<string> {
    if (this.options.tokenProvider) {
      return this.options.tokenProvider();
    }
    if (!fresh && this.token && this.token.expires > Date.now()) {
      return this.token.value;
    }
    this.token = undefined;
    const response = await this.send(`${this.authority}/connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: this.options.clientId ?? "",
        client_secret: this.options.clientSecret ?? "",
      }).toString(),
    });
    const text = await response.text().catch(() => "");
    const granted = parse(text);
    if (!response.ok || typeof granted?.access_token !== "string") {
      const why = granted?.error_description ?? granted?.error ?? clip(text);
      throw new ChatRelayError(`Veloquix would not issue a token for the application (${response.status}): ${String(why)}`, response.status);
    }
    const seconds = typeof granted.expires_in === "number" ? granted.expires_in : 300;
    // Renewed a minute early, so a token is never used in its last moments.
    this.token = { value: granted.access_token, expires: Date.now() + Math.max(seconds - 60, 0) * 1000 };
    return this.token.value;
  }

  private post(url: string, body: string, credential: Record<string, string>): Promise<Response> {
    return this.send(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...credential },
      body,
    });
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetch(url, { ...init, signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000) });
    } catch (error) {
      throw new ChatRelayError(`Veloquix could not be reached at ${new URL(url).origin}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/** The user as Veloquix takes it: the id, and whatever else was actually given. */
function wire(user: ChatUser): Record<string, unknown> {
  const sent: Record<string, unknown> = { id: user.id };
  for (const key of ["name", "email", "phone", "locale"] as const) {
    const value = user[key];
    if (typeof value === "string" && value !== "") {
      sent[key] = value;
    }
  }
  if (user.attributes && Object.keys(user.attributes).length > 0) {
    sent.attributes = user.attributes;
  }
  return sent;
}

function parse(text: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}
