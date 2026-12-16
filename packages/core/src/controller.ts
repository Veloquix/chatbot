import { ChatCancelledError, ChatClient, ChatSessionError, connectionMode, type ChatClientLike } from "./client.js";
import {
  answers,
  applyFrame,
  applyTranscript,
  defaultConversationText,
  freshConversation,
  greetingId,
  isPending,
  pendingId,
  type ConversationState,
  type ConversationText,
} from "./conversation.js";
import { browserStorage, clearInstance, loadInstance, saveInstance, type ChatStorage } from "./storage.js";
import type { ChatConnectionOptions, ChatConnectionStatus, ChatExpectedInput, ChatMessage, ChatSession } from "./types.js";

export type ChatControllerOptions = ChatConnectionOptions & {
  /** Shown as the first bot line, before anything has been said. */
  greeting?: string;
  /** Remember the chat (its instance id) in `storage` so a reload picks it back up. Default true. */
  persist?: boolean;
  /** Where `persist` keeps it. Default: the page's localStorage when there is one. */
  storage?: ChatStorage;
  /** The lines shown when the service sends a frame without text of its own. */
  conversationText?: Partial<ConversationText>;
  /**
   * Builds the connection. The default is a `ChatClient`; tests and demos hand in something else with the
   * same shape.
   */
  createClient?: (options: ChatConnectionOptions) => ChatClientLike;
};

/** Something went wrong that the person should hear about. */
export type ChatProblem = {
  /** What failed: opening the chat, sending a message, or the connection itself. */
  kind: "connect" | "send" | "connection";
  /** The service's own words for the person, when it gave any. Without them, show your own wording for `kind`. */
  message?: string;
};

/** Everything a chat UI renders from. A new object whenever anything in it changes. */
export type ChatState = {
  messages: ChatMessage[];
  /** What the bot is waiting for: decides the input, or the buttons, to show. */
  expected: ChatExpectedInput;
  /** Something was sent and nothing has come back yet. */
  busy: boolean;
  /** The conversation is over; only "start a new conversation" remains. */
  ended: boolean;
  /** Why it ended, in the service's words, when it said. */
  endedReason: string | undefined;
  /** It is over because the service couldn't take it, not because the bot finished. */
  failed: boolean;
  /** The conversation is with a person now, or waiting for one. */
  handedOff: boolean;
  error: ChatProblem | undefined;
  status: ChatConnectionStatus;
  /** The connection is about to be dropped for inactivity; `stillHere` keeps it. */
  idleWarning: boolean;
  /** The chat's id on the service, once it has one. */
  instanceId: string | undefined;
};

/**
 * A conversation without a UI: it connects, keeps the transcript, and says what to show. The widget is built
 * on it, and so can your own interface be.
 *
 * Read `state`, be told of changes with `subscribe`, and call `setActive(true)` when the chat is on screen:
 * a connection is held only while active. Every method is bound, so they can be passed around freely.
 */
export class ChatController {
  private readonly options: ChatControllerOptions;
  private readonly client: ChatClientLike;
  private readonly listeners = new Set<(state: ChatState) => void>();
  private readonly unsubscribe: Array<() => void>;
  private fallbackStorage: ChatStorage | undefined;
  private conversation: ConversationState;
  private busy = false;
  private problem: ChatProblem | undefined;
  private status: ChatConnectionStatus = "idle";
  private idleWarning = false;
  private snapshot: ChatState;
  private active = false;
  private destroyed = false;
  /** Bumped whenever what is under way stops mattering: deactivating, starting over, destroying. */
  private generation = 0;
  private opening: Promise<void> | undefined;
  private openingGeneration = -1;

  constructor(options: ChatControllerOptions) {
    this.options = { ...options };
    this.conversation = freshConversation(this.options.greeting);
    this.snapshot = this.build();
    this.client = (this.options.createClient ?? ((connection) => new ChatClient(connection)))(this.options);
    this.unsubscribe = [
      this.client.on("transcript", (frames) => {
        this.busy = false;
        this.conversation = applyTranscript(this.conversation, frames, this.options.greeting, this.text);
        this.commit();
      }),
      this.client.on("frame", (frame) => {
        if (answers(frame, this.conversation.handedOff)) {
          this.busy = false;
        }
        this.conversation = applyFrame(this.conversation, frame, this.text);
        this.commit();
      }),
      this.client.on("status", (status) => {
        this.status = status;
        if (status !== "connected") {
          this.busy = false;
        }
        this.commit();
      }),
      this.client.on("idleWarning", (on) => {
        this.idleWarning = on;
        this.commit();
      }),
      this.client.on("closed", (error) => {
        if (error) {
          report("The connection to the chat was lost", error, this.options);
          this.problem = { kind: "connection", message: wordsFor(error) };
          this.commit();
        }
      }),
    ];
  }

  /** The current state. The same object until something changes, so it can be compared by identity. */
  get state(): ChatState {
    return this.snapshot;
  }

  /** `state` as a function, for stores that want one (React's `useSyncExternalStore`). */
  readonly getSnapshot = (): ChatState => this.snapshot;

  /** Calls `listener` with the new state after every change. Returns the function that stops it. */
  readonly subscribe = (listener: (state: ChatState) => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  get isActive(): boolean {
    return this.active;
  }

  /**
   * Hold a connection while true. A launcher passes its open state, so a closed chat costs nothing; the
   * service keeps the conversation, and activating again picks it up.
   */
  readonly setActive = (active: boolean): void => {
    if (this.destroyed || active === this.active) {
      return;
    }
    this.active = active;
    if (active) {
      if (!this.conversation.ended && this.client.status === "idle") {
        void this.connect();
      }
    } else {
      this.generation += 1;
      void this.client.stop();
    }
  };

  /** Connects (or reconnects) to the chat. Called for you while active; call it after a drop. */
  readonly connect = (): Promise<void> => {
    if (this.destroyed) {
      return Promise.resolve();
    }
    const generation = this.generation;
    if (this.opening && this.openingGeneration === generation) {
      return this.opening;
    }
    // Whatever was under way belongs to an earlier generation: let it wind down, then open.
    return this.follow(generation, () => this.open(generation));
  };

  /** Says something. `displayText` is what the transcript shows, when it differs (a button's label for its value). */
  readonly send = async (text: string, displayText?: string): Promise<void> => {
    const said = text?.trim();
    if (!said || this.busy || this.conversation.ended || this.destroyed) {
      return;
    }
    if (this.problem) {
      this.problem = undefined;
      this.commit();
    }
    const connected = () => this.client.status === "connected";
    if (!connected()) {
      await this.connect();
      if (!connected()) {
        return;
      }
    }
    this.busy = true;
    this.conversation = {
      ...this.conversation,
      messages: [...this.conversation.messages, { id: pendingId(), speaker: "user", text: displayText?.trim() || said }],
    };
    this.commit();
    try {
      await this.client.send(said);
    } catch (reason) {
      report("The message could not be sent", reason, this.options);
      this.busy = false;
      this.problem = { kind: "send", message: wordsFor(reason) };
      this.conversation = { ...this.conversation, messages: this.conversation.messages.filter((m) => !isPending(m)) };
      this.commit();
    }
  };

  /** The person said they're still here: the idle clock starts over. */
  readonly stillHere = (): void => {
    this.client.stillHere();
  };

  /** Forgets this conversation and, while active, starts another. */
  readonly startNewConversation = (): Promise<void> => {
    if (this.destroyed) {
      return Promise.resolve();
    }
    this.generation += 1;
    const generation = this.generation;
    clearInstance(this.storage, this.options.channelId);
    const stopped = this.client.stop();
    return this.follow(generation, async () => {
      await stopped;
      if (generation !== this.generation) {
        return;
      }
      this.conversation = freshConversation(this.options.greeting);
      this.problem = undefined;
      this.busy = false;
      this.commit();
      if (this.active) {
        await this.open(generation);
      }
    });
  };

  /**
   * Changes options in place. Functions, metadata and texts take effect from the next time they are used.
   * A new greeting replaces the old one only while nothing has been said. For a different channel, make a
   * new controller.
   */
  readonly update = (changes: Partial<ChatControllerOptions>): void => {
    const greeting = this.options.greeting;
    Object.assign(this.options, changes);
    if (this.options.greeting !== greeting) {
      const untouched = this.conversation.seen.length === 0 && this.conversation.messages.every((m) => m.id === greetingId);
      if (untouched) {
        this.conversation = { ...this.conversation, messages: freshConversation(this.options.greeting).messages };
        this.commit();
      }
    }
  };

  /** Drops the connection and every listener. The controller is of no use afterwards. */
  readonly destroy = (): void => {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.active = false;
    this.generation += 1;
    this.unsubscribe.forEach((stop) => stop());
    this.listeners.clear();
    void this.client.stop();
  };

  private get storage(): ChatStorage | undefined {
    return this.options.storage ?? (this.fallbackStorage ??= browserStorage());
  }

  private get persists(): boolean {
    return this.options.persist ?? true;
  }

  private get text(): ConversationText {
    return { ...defaultConversationText, ...this.options.conversationText };
  }

  /** Runs `task` once whatever is under way has settled, and makes it what `connect` waits on. */
  private follow(generation: number, task: () => Promise<void>): Promise<void> {
    const settled = (this.opening ?? Promise.resolve()).catch(() => undefined);
    const run = settled.then(() => (generation === this.generation ? task() : undefined));
    this.opening = run;
    this.openingGeneration = generation;
    const done = () => {
      if (this.opening === run) {
        this.opening = undefined;
      }
    };
    run.then(done, done);
    return run;
  }

  private async open(generation: number): Promise<void> {
    if (this.problem) {
      this.problem = undefined;
      this.commit();
    }
    const channelId = this.options.channelId;
    const remembered = this.conversation.instanceId ?? (this.persists ? loadInstance(this.storage, channelId) : undefined);
    try {
      try {
        this.remember(await this.client.connect(remembered));
      } catch (reason) {
        if (generation !== this.generation) {
          return;
        }
        if (reason instanceof ChatSessionError && reason.unknown && remembered) {
          // Gone (a day old, or never ours): start fresh.
          clearInstance(this.storage, channelId);
          this.conversation = freshConversation(this.options.greeting);
          this.commit();
          this.remember(await this.client.connect(undefined));
        } else if (reason instanceof ChatSessionError && reason.over) {
          this.conversation = {
            ...this.conversation,
            ended: true,
            endedReason: reason.reason,
            messages: [
              ...this.conversation.messages,
              { id: `over-${Date.now()}`, speaker: "system", text: reason.reason ?? this.text.ended },
            ],
          };
          this.commit();
        } else {
          throw reason;
        }
      }
    } catch (reason) {
      if (generation !== this.generation || reason instanceof ChatCancelledError) {
        return;
      }
      report("The chat could not be opened", reason, this.options);
      this.problem = { kind: "connect", message: wordsFor(reason) };
      if (!this.conversation.messages.some((m) => m.speaker === "user")) {
        // Nothing was said yet, so there is nothing to keep: the chat is unavailable rather than interrupted.
        this.conversation = { ...this.conversation, failed: true, ended: true };
      }
      this.commit();
    }
  }

  private remember(session: ChatSession): void {
    if (this.persists) {
      saveInstance(this.storage, this.options.channelId, session.instanceId);
    }
    if (this.conversation.instanceId !== session.instanceId) {
      this.conversation = { ...this.conversation, instanceId: session.instanceId };
      this.commit();
    }
  }

  private build(): ChatState {
    const { messages, expected, ended, endedReason, failed, handedOff, instanceId } = this.conversation;
    return {
      messages,
      expected,
      busy: this.busy,
      ended,
      endedReason,
      failed,
      handedOff,
      error: this.problem,
      status: this.status,
      idleWarning: this.idleWarning,
      instanceId,
    };
  }

  private commit(): void {
    const next = this.build();
    const previous = this.snapshot;
    const changed = (Object.keys(next) as Array<keyof ChatState>).some((key) => next[key] !== previous[key]);
    if (!changed) {
      return;
    }
    this.snapshot = next;
    for (const listener of [...this.listeners]) {
      listener(next);
    }
  }
}

/** The service's own words for the person, when an error carries any. */
function wordsFor(error: unknown): string | undefined {
  if (error instanceof ChatSessionError) {
    return error.reason;
  }
  if (error instanceof Error) {
    // What the hub refuses a message with arrives wrapped: "…invoking 'send' on the server. HubException: <words>".
    const match = /HubException: (.+)$/s.exec(error.message);
    return match?.[1]?.trim() || undefined;
  }
  return undefined;
}

/** Tells whoever is setting the widget up what went wrong. Visitors get friendlier words from the UI. */
function report(what: string, error: unknown, options: ChatConnectionOptions): void {
  if (error instanceof ChatCancelledError || typeof console === "undefined") {
    return;
  }
  console.warn(`[veloquix-chatbot] ${what}: ${explain(error, options)}`);
}

function explain(error: unknown, options: ChatConnectionOptions): string {
  if (!(error instanceof ChatSessionError)) {
    return error instanceof Error ? error.message : String(error);
  }
  const said = error.reason ?? error.detail;
  const suffix = said ? ` The route said: ${said}` : "";
  if (connectionMode(options) === "relayed") {
    return `your session route answered ${error.status}.${suffix}`;
  }
  if (error.passRequired) {
    return `the visitor check did not produce a pass Veloquix accepts (${error.status}).${suffix}`;
  }
  switch (error.status) {
    case 401:
      return `Veloquix refused the session request (401). A public channel needs no token: check channelId and endpoint, and that the channel's type is "Public".${suffix}`;
    case 403:
      return `this page's origin is not one of the channel's allowed origins (403). Add ${originOf()} to them in the portal.${suffix}`;
    case 404:
      return `no public chat channel was found (404). Check channelId and endpoint, and that the channel's type is "Public".${suffix}`;
    default:
      return `the session request failed (${error.status}).${suffix}`;
  }
}

function originOf(): string {
  return typeof location === "undefined" ? "it" : location.origin;
}
