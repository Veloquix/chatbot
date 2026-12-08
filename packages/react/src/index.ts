/**
 * `@veloquix/chatbot-react`: the Veloquix chat for React.
 *
 * - `<Chatbot />` is the widget. Import `@veloquix/chatbot-react/style.css` once, anywhere.
 * - `useChatbot()` is the conversation without the widget, for building your own.
 *
 * Everything in `@veloquix/chatbot` is re-exported, so this is the only package an app imports from.
 */
export { Chatbot, type ChatbotHandle, type ChatbotProps } from "./Chatbot.js";
export { useChatbot, type UseChatbotOptions, type UseChatbotResult } from "./useChatbot.js";
export * from "@veloquix/chatbot";
