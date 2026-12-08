"use client";

import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from "react";

import { chatbotIdentity, createChatbot, type ChatbotInstance, type ChatbotOptions } from "@veloquix/chatbot";

export type ChatbotProps = Omit<ChatbotOptions, "open"> & {
  /**
   * Whether the chat is open. Set it, together with `onOpenChange`, to drive the chat from your own state;
   * leave it out and the chat keeps track itself.
   */
  open?: boolean;
  /** Whether the chat starts open, when `open` is left out. Default false. */
  defaultOpen?: boolean;
  /** `display="inline"` only: styles for the element the chat fills (give it a height). */
  style?: CSSProperties;
  /** Called with the widget once it is on the page. */
  onReady?: (chatbot: ChatbotInstance) => void;
};

/** What a ref to `<Chatbot />` gives you. */
export type ChatbotHandle = {
  open(): void;
  close(): void;
  toggle(): void;
  /** The widget itself, once it is on the page: `instance.controller` is the conversation. */
  readonly instance: ChatbotInstance | undefined;
};

type Changes = Partial<ChatbotOptions> & Record<string, unknown>;

/** The widget's options, out of the component's props. */
function optionsFrom(props: ChatbotProps): Changes {
  const { open, defaultOpen, style, onReady, ...options } = props;
  void defaultOpen;
  void style;
  void onReady;
  const changes: Changes = { ...options };
  if (open !== undefined) {
    changes.open = open;
  }
  return changes;
}

/**
 * The Veloquix chat. Floating displays (the default) draw themselves at the end of the page's body and this
 * component renders nothing where it stands, so it can go anywhere in your tree; `display="inline"` renders
 * an element here and fills it.
 *
 * It is safe to render on a server: the widget is only created in the browser, after mounting.
 */
export const Chatbot = forwardRef<ChatbotHandle, ChatbotProps>(function Chatbot(props, ref) {
  const host = useRef<HTMLDivElement | null>(null);
  const instance = useRef<ChatbotInstance | undefined>(undefined);
  const latest = useRef(props);
  const applied = useRef<string[]>([]);
  const inline = props.display === "inline";
  const identity = chatbotIdentity(props);

  // The effects below read props through this, so they see the newest without re-running for each one.
  useEffect(() => {
    latest.current = props;
  });

  // One widget per identity (channel, way in, inline or floating). A new identity is a new chat.
  useEffect(() => {
    const current = latest.current;
    const options = optionsFrom(current);
    applied.current = Object.keys(options);
    let created: ChatbotInstance;
    try {
      created = createChatbot({
        ...(options as ChatbotOptions),
        target: current.display === "inline" ? (host.current ?? undefined) : current.target,
        open: current.open ?? current.defaultOpen,
      });
    } catch (error) {
      // A chat that can't start must not take the page down with it.
      console.error(error instanceof Error ? error.message : error);
      return undefined;
    }
    instance.current = created;
    current.onReady?.(created);
    return () => {
      instance.current = undefined;
      created.destroy();
    };
  }, [identity]);

  // After every render, hand the widget the options as they are now. It acts only on what changed.
  useEffect(() => {
    const changes = optionsFrom(props);
    delete changes.target;
    // An option that was there last time and is gone now is taken away, not left as it was.
    for (const key of applied.current) {
      if (!(key in changes) && key !== "target" && key !== "open") {
        changes[key] = undefined;
      }
    }
    applied.current = Object.keys(changes);
    instance.current?.update(changes);
  });

  useImperativeHandle(
    ref,
    () => ({
      open: () => instance.current?.open(),
      close: () => instance.current?.close(),
      toggle: () => instance.current?.toggle(),
      get instance() {
        return instance.current;
      },
    }),
    [],
  );

  return inline ? createElement("div", { ref: host, className: "vq-chatbot-host", style: props.style }) : null;
});
