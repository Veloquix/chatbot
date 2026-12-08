import type { ChatExpectedInput, ChatFrame, ChatMessage } from "./types.js";

export const freeTextInput: ChatExpectedInput = { type: "FreeText", options: [] };

/** A conversation as built up from frames. Plain data; `applyFrame` and `applyTranscript` are its reducers. */
export type ConversationState = {
  instanceId: string | undefined;
  messages: ChatMessage[];
  expected: ChatExpectedInput;
  handedOff: boolean;
  ended: boolean;
  /** Why it ended, in the service's words, when it said. */
  endedReason: string | undefined;
  /** It is over because the service couldn't take it, not because the bot finished. */
  failed: boolean;
  /** Frame ids already shown, so a replayed transcript doesn't double anything up. */
  seen: string[];
};

/** The lines shown when a frame carries no text of its own. `{name}` is replaced in `agentJoined`. */
export type ConversationText = {
  handedOff: string;
  agentJoined: string;
  someone: string;
  ended: string;
};

export const defaultConversationText: ConversationText = {
  handedOff: "Connecting you to someone…",
  agentJoined: "{name} joined",
  someone: "Someone",
  ended: "This conversation has ended.",
};

export const greetingId = "greeting";
const maxSeen = 500;

export function freshConversation(greeting: string | undefined): ConversationState {
  return {
    instanceId: undefined,
    messages: greeting ? [{ id: greetingId, speaker: "bot", text: greeting }] : [],
    expected: freeTextInput,
    handedOff: false,
    ended: false,
    endedReason: undefined,
    failed: false,
    seen: [],
  };
}

let pendingSequence = 0;

/** An id for a line shown before the service has echoed it back. */
export function pendingId(): string {
  pendingSequence += 1;
  return `pending-${Date.now().toString(36)}-${pendingSequence}`;
}

export const isPending = (message: ChatMessage): boolean => message.id.startsWith("pending-");

function line(frame: ChatFrame, speaker: ChatMessage["speaker"], text: string): ChatMessage {
  const message: ChatMessage = { id: `frame-${frame.id}`, speaker, text, timestamp: frame.timestamp };
  const name = frame.name?.trim();
  if (name) {
    message.name = name;
  }
  return message;
}

/** One frame onto the state. A frame already seen changes nothing. */
export function applyFrame(
  state: ConversationState,
  frame: ChatFrame,
  text: ConversationText = defaultConversationText,
): ConversationState {
  if (!frame?.id || state.seen.includes(frame.id)) {
    return state;
  }
  const seen = [...state.seen, frame.id].slice(-maxSeen);
  const base = { ...state, seen };
  const said = frame.text?.trim() || undefined;

  switch (frame.type) {
    case "message": {
      if (!said) {
        return base;
      }
      if (frame.speaker === "user") {
        // Our own line coming back: it takes the place of the local echo, if one is waiting.
        const pending = state.messages.findIndex(isPending);
        const messages = [...state.messages];
        if (pending >= 0) {
          messages.splice(pending, 1, line(frame, "user", said));
        } else {
          messages.push(line(frame, "user", said));
        }
        return { ...base, messages };
      }
      return { ...base, messages: [...state.messages, line(frame, frame.speaker, said)] };
    }
    case "input":
      return frame.expecting
        ? { ...base, expected: { ...frame.expecting, options: frame.expecting.options ?? [] } }
        : base;
    case "handedOff":
      return {
        ...base,
        handedOff: true,
        expected: freeTextInput,
        messages: [...state.messages, line(frame, "system", said ?? text.handedOff)],
      };
    case "agentJoined":
      return {
        ...base,
        messages: [
          ...state.messages,
          line(frame, "system", said ?? text.agentJoined.replace("{name}", frame.name?.trim() || text.someone)),
        ],
      };
    case "ended":
      if (state.handedOff) {
        // The person left: back to the bot on the same chat, and the next message goes through the flow again.
        return {
          ...base,
          handedOff: false,
          expected: freeTextInput,
          messages: [...state.messages, line(frame, "system", said ?? text.ended)],
        };
      }
      return {
        ...base,
        ended: true,
        endedReason: said,
        messages: [...state.messages, line(frame, "system", said ?? text.ended)],
      };
    default:
      return base;
  }
}

/** The whole conversation, as the hub sends it on connect: rebuilt from scratch, the greeting first. */
export function applyTranscript(
  state: ConversationState,
  frames: ChatFrame[],
  greeting: string | undefined,
  text: ConversationText = defaultConversationText,
): ConversationState {
  let next: ConversationState = { ...freshConversation(greeting), instanceId: state.instanceId };
  for (const frame of frames) {
    next = applyFrame(next, frame, text);
  }
  return next;
}

/** True when this frame answers what the person sent, so "thinking…" can stop. */
export function answers(frame: ChatFrame, handedOff: boolean): boolean {
  if (frame.type === "message") {
    return frame.speaker !== "user" || handedOff;
  }
  return frame.type === "input" || frame.type === "ended" || frame.type === "handedOff";
}
