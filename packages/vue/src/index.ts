/**
 * `@veloquix/chatbot-vue`: the Veloquix chat for Vue 3.
 *
 * - `app.use(VeloquixChatbot, { … })` registers `<VeloquixChatbot />` everywhere, with those options as its
 *   defaults. Or import the `Chatbot` component and use it directly.
 * - `useChatbot()` is the conversation without the widget, for building your own.
 * - Import `@veloquix/chatbot-vue/style.css` once, anywhere.
 *
 * Everything in `@veloquix/chatbot` is re-exported, so this is the only package an app imports from.
 */
import type { Plugin } from "vue";

import type { ChatbotOptions } from "@veloquix/chatbot";

import { Chatbot, chatbotDefaultsKey } from "./Chatbot.js";

/**
 * The plugin. The options are optional: they become the defaults of every `<VeloquixChatbot />` in the app,
 * so the channel can be configured once, where the app is created.
 */
export const VeloquixChatbot: Plugin<[defaults?: Partial<ChatbotOptions>]> = {
  install(app, defaults = {}) {
    app.provide(chatbotDefaultsKey, defaults);
    app.component("VeloquixChatbot", Chatbot);
  },
};

declare module "vue" {
  interface GlobalComponents {
    VeloquixChatbot: typeof Chatbot;
  }
}

export { Chatbot, chatbotDefaultsKey, type ChatbotExposed } from "./Chatbot.js";
export { useChatbot, type UseChatbotOptions, type UseChatbotResult } from "./useChatbot.js";
export * from "@veloquix/chatbot";
