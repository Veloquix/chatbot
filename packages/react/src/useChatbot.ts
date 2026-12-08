"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { ChatController, type ChatControllerOptions, type ChatState } from "@veloquix/chatbot";

export type UseChatbotOptions = ChatControllerOptions & {
  /**
   * Hold a connection while true. Pass your own "is the chat on screen" state so that a chat nobody is
   * looking at costs nothing. Default true.
   */
  active?: boolean;
};

export type UseChatbotResult = ChatState & {
  send: ChatController["send"];
  connect: ChatController["connect"];
  stillHere: ChatController["stillHere"];
  startNewConversation: ChatController["startNewConversation"];
  /** The controller underneath, for anything the fields above don't cover. */
  controller: ChatController;
};

function split(options: UseChatbotOptions): { active: boolean; rest: ChatControllerOptions } {
  const { active = true, ...rest } = options;
  return { active, rest };
}

/**
 * The conversation without the widget: everything needed to draw a chat of your own. The state it returns
 * (`messages`, `expected`, `busy`, `ended`, …) changes as the conversation does; `send` says something.
 *
 * A different `channelId`, `browserToken`, `endpoint` or `sessionUrl` is a different chat and starts over.
 * Everything else can change from render to render.
 */
export function useChatbot(options: UseChatbotOptions): UseChatbotResult {
  const { active, rest } = split(options);
  const identity = JSON.stringify([rest.channelId, rest.browserToken ?? "", rest.endpoint ?? "", rest.sessionUrl ?? ""]);

  const [held, setHeld] = useState(() => ({ identity, controller: new ChatController(rest) }));
  let controller = held.controller;
  if (held.identity !== identity) {
    controller = new ChatController(rest);
    setHeld({ identity, controller });
  }

  const applied = useRef<string[]>([]);
  useEffect(() => {
    const changes: Record<string, unknown> = { ...rest };
    // An option that was there last time and is gone now is taken away, not left as it was.
    for (const key of applied.current) {
      if (!(key in changes)) {
        changes[key] = undefined;
      }
    }
    applied.current = Object.keys(rest);
    controller.update(changes);
  });

  useEffect(() => {
    controller.setActive(active);
    return () => controller.setActive(false);
  }, [controller, active]);

  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);

  return useMemo(
    () => ({
      ...state,
      send: controller.send,
      connect: controller.connect,
      stillHere: controller.stillHere,
      startNewConversation: controller.startNewConversation,
      controller,
    }),
    [state, controller],
  );
}
