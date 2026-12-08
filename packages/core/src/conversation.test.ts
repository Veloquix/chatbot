import { describe, expect, it } from "vitest";

import { answers, applyFrame, applyTranscript, freeTextInput, freshConversation, type ConversationState } from "./conversation.js";
import type { ChatFrame } from "./types.js";

const base: ConversationState = { ...freshConversation(undefined), instanceId: "i1" };

let sequence = 0;
const frame = (type: ChatFrame["type"], extra: Partial<ChatFrame> = {}): ChatFrame => ({
  id: `f${(sequence += 1)}`,
  type,
  speaker: type === "message" ? "bot" : "system",
  timestamp: "2026-10-15T12:00:00Z",
  ...extra,
});

describe("frames", () => {
  it("shows what everyone said, with the agent's name", () => {
    let state = applyFrame(base, frame("message", { speaker: "user", text: "hi" }));
    state = applyFrame(state, frame("message", { speaker: "bot", text: "Hello!" }));
    state = applyFrame(state, frame("message", { speaker: "agent", name: "Sam", text: "I can help" }));
    expect(state.messages.map((m) => [m.speaker, m.text, m.name])).toEqual([
      ["user", "hi", undefined],
      ["bot", "Hello!", undefined],
      ["agent", "I can help", "Sam"],
    ]);
  });

  it("keeps one copy of a frame seen twice", () => {
    const said = frame("message", { text: "Once" });
    const state = applyFrame(applyFrame(base, said), said);
    expect(state.messages).toHaveLength(1);
  });

  it("replaces the local echo with the service's copy of what was sent", () => {
    const echoed: ConversationState = { ...base, messages: [{ id: "pending-1", speaker: "user", text: "Yes" }] };
    const state = applyFrame(echoed, frame("message", { speaker: "user", text: "yes" }));
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.text).toBe("yes");
    expect(state.messages[0]?.id).not.toBe("pending-1");
  });

  it("takes the bot's next question from an input frame", () => {
    const state = applyFrame(base, frame("input", { speaker: "bot", expecting: { type: "Boolean", options: [] } }));
    expect(state.expected.type).toBe("Boolean");
  });

  it("keeps the number to call from a call-in input frame", () => {
    const state = applyFrame(
      base,
      frame("input", {
        speaker: "bot",
        expecting: { type: "PhoneCall", hint: "Keep this chat open.", options: [{ value: "+15551234567", label: "+1 (555) 123-4567" }] },
      }),
    );
    expect(state.expected.type).toBe("PhoneCall");
    expect(state.expected.options[0]?.value).toBe("+15551234567");
  });

  it("ends a bot chat on ended, with the reason", () => {
    const state = applyFrame(base, frame("ended", { text: "This conversation ended while you were away." }));
    expect(state.ended).toBe(true);
    expect(state.endedReason).toBe("This conversation ended while you were away.");
    expect(state.messages[state.messages.length - 1]?.speaker).toBe("system");
  });

  it("goes back to the bot when the person leaves a handed-off chat", () => {
    let state = applyFrame(base, frame("handedOff", { text: "Connecting you…" }));
    expect(state.handedOff).toBe(true);
    state = applyFrame(state, frame("agentJoined", { name: "Sam", text: "Sam joined the chat." }));
    state = applyFrame(state, frame("ended", { text: "This conversation has ended." }));
    expect(state.handedOff).toBe(false);
    expect(state.ended).toBe(false);
    expect(state.expected).toEqual(freeTextInput);
  });

  it("uses your wording when a frame brings none of its own", () => {
    const text = { handedOff: "Un instant…", agentJoined: "{name} est là", someone: "Quelqu'un", ended: "Terminé." };
    let state = applyFrame(base, frame("handedOff"), text);
    state = applyFrame(state, frame("agentJoined", { name: "Sam" }), text);
    state = applyFrame(state, frame("agentJoined"), text);
    expect(state.messages.map((m) => m.text)).toEqual(["Un instant…", "Sam est là", "Quelqu'un est là"]);
  });

  it("knows which frames answer the person", () => {
    expect(answers(frame("message", { speaker: "bot", text: "Hi" }), false)).toBe(true);
    expect(answers(frame("message", { speaker: "user", text: "Hi" }), false)).toBe(false);
    // To a person, the message having arrived is all the answer there is.
    expect(answers(frame("message", { speaker: "user", text: "Hi" }), true)).toBe(true);
    expect(answers(frame("agentJoined"), false)).toBe(false);
    expect(answers(frame("ended"), false)).toBe(true);
  });
});

describe("transcript", () => {
  it("rebuilds the conversation from scratch with the greeting first", () => {
    const stale: ConversationState = { ...base, messages: [{ id: "pending-9", speaker: "user", text: "lost" }], handedOff: true };
    const state = applyTranscript(
      stale,
      [
        frame("message", { speaker: "user", text: "hi" }),
        frame("message", { speaker: "bot", text: "Hello!" }),
        frame("input", { speaker: "bot", expecting: { type: "FreeText", options: [] } }),
      ],
      "Welcome",
    );
    expect(state.instanceId).toBe("i1");
    expect(state.handedOff).toBe(false);
    expect(state.messages.map((m) => m.text)).toEqual(["Welcome", "hi", "Hello!"]);
  });
});
