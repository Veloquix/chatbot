import { onMounted, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter, type ShallowRef } from "vue";

import { ChatController, type ChatControllerOptions, type ChatState } from "@veloquix/chatbot";

export type UseChatbotOptions = ChatControllerOptions & {
  /**
   * Hold a connection while true. Pass your own "is the chat on screen" state so that a chat nobody is
   * looking at costs nothing. Default true.
   */
  active?: boolean;
};

export type UseChatbotResult = {
  /** The conversation: `state.value.messages`, `.expected`, `.busy`, `.ended` and the rest. Replaced whole on every change. */
  state: Readonly<ShallowRef<ChatState>>;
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
 * The conversation without the widget: everything needed to draw a chat of your own. Call it in `setup`.
 *
 * The options may be a plain object, a ref or a getter; when they change, the controller is updated in
 * place. The channel and the way in are read once: for a different chat, use another component instance
 * (a `:key` does it).
 */
export function useChatbot(options: MaybeRefOrGetter<UseChatbotOptions>): UseChatbotResult {
  const initial = split(toValue(options));
  const controller = new ChatController(initial.rest);
  const state = shallowRef(controller.state);
  const unsubscribe = controller.subscribe((next) => {
    state.value = next;
  });

  // Connecting waits for the browser: nothing is opened while rendering on a server.
  let mounted = false;
  let applied = Object.keys(initial.rest);
  onMounted(() => {
    mounted = true;
    controller.setActive(split(toValue(options)).active);
  });

  watch(
    () => toValue(options),
    (current) => {
      const { active, rest } = split(current);
      const changes: Record<string, unknown> = { ...rest };
      // An option that was there last time and is gone now is taken away, not left as it was.
      for (const key of applied) {
        if (!(key in changes)) {
          changes[key] = undefined;
        }
      }
      applied = Object.keys(rest);
      controller.update(changes);
      if (mounted) {
        controller.setActive(active);
      }
    },
    { deep: true },
  );

  onScopeDispose(() => {
    unsubscribe();
    controller.destroy();
  });

  return {
    state,
    send: controller.send,
    connect: controller.connect,
    stillHere: controller.stillHere,
    startNewConversation: controller.startNewConversation,
    controller,
  };
}
