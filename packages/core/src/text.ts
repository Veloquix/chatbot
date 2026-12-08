/**
 * Every word the widget says for itself. Pass any of them in the `text` option to reword or translate;
 * what the bot and your agents say comes from the conversation, not from here.
 */
export type ChatbotText = {
  /** Accessible name of the floating button while the chat is closed. */
  openChat: string;
  closeChat: string;
  /** Accessible name of the "⋯" menu. */
  options: string;
  newConversation: string;
  /** Label above the text input when the bot gives no hint. */
  inputLabel: string;
  inputPlaceholder: string;
  send: string;
  /** Shown while the bot is answering. */
  thinking: string;
  /** Shown while a message is on its way to a person. */
  sending: string;
  /** The bot is busy and wants nothing from the visitor yet. */
  working: string;
  /** The same, while talking to a person. */
  waiting: string;
  reconnecting: string;
  disconnected: string;
  reconnect: string;
  idleWarning: string;
  stillHere: string;
  /** Accessible name of a group of answer buttons when the bot gives no hint. */
  chooseResponse: string;
  noChoices: string;
  yes: string;
  no: string;
  /** A phone number to tap. `{number}` is replaced. */
  call: string;
  /** Beside the number, when the bot gives no instructions of its own. */
  callHint: string;
  /** Placeholder of the text input while a call is being waited for. */
  callPlaceholder: string;
  /** The conversation is over and the service gave no reason. */
  ended: string;
  /** The chat is unavailable. */
  failed: string;
  /** Follows `failed` when `supportEmail` is set. `{email}` becomes a link. */
  failedSupport: string;
  errorConnect: string;
  errorSend: string;
  errorConnection: string;
  /** The conversation is being handed to a person, and the service sent no line of its own. */
  handedOff: string;
  /** A person joined, and the service sent no line of its own. `{name}` is replaced. */
  agentJoined: string;
  /** Stands in for `{name}` when the person has none. */
  someone: string;
};

export const defaultText: ChatbotText = {
  openChat: "Open chat",
  closeChat: "Close chat",
  options: "Chat options",
  newConversation: "Start a new conversation",
  inputLabel: "Message",
  inputPlaceholder: "Type a message",
  send: "Send",
  thinking: "Thinking…",
  sending: "Sending…",
  working: "The assistant is working…",
  waiting: "Waiting…",
  reconnecting: "Reconnecting…",
  disconnected: "The chat was disconnected.",
  reconnect: "Reconnect",
  idleWarning: "Still there? This chat will close soon if nobody says anything.",
  stillHere: "I'm still here",
  chooseResponse: "Choose a response",
  noChoices: "No response choices are available.",
  yes: "Yes",
  no: "No",
  call: "Call {number}",
  callHint: "Keep this chat open while you call: the call joins it, and this box goes away once you're connected.",
  callPlaceholder: "Or type a message",
  ended: "This conversation has ended.",
  failed: "Something went wrong and this chat could not continue.",
  failedSupport: "Email {email} and we will help you from there.",
  errorConnect: "The chat could not be reached.",
  errorSend: "Your message could not be sent.",
  errorConnection: "The connection to the chat was lost.",
  handedOff: "Connecting you to someone…",
  agentJoined: "{name} joined",
  someone: "Someone",
};

/** The defaults with `overrides` laid over them. Anything that isn't a non-empty string is ignored. */
export function resolveText(overrides: Partial<ChatbotText> | undefined): ChatbotText {
  const text = { ...defaultText };
  if (overrides && typeof overrides === "object") {
    for (const key of Object.keys(defaultText) as Array<keyof ChatbotText>) {
      const value = overrides[key];
      if (typeof value === "string" && value) {
        text[key] = value;
      }
    }
  }
  return text;
}
