/**
 * `@veloquix/chatbot`: the Veloquix chat widget, with no framework attached.
 *
 * - `createChatbot(options)` puts the widget on a page. Import `@veloquix/chatbot/style.css` with it.
 * - `ChatController` is the conversation without a UI, for building your own.
 * - `ChatClient` is the connection alone.
 */
export { createChatbot, type ChatbotInstance } from "./widget/chatbot.js";
export {
  chatbotIdentity,
  type ChatbotDisplay,
  type ChatbotLauncher,
  type ChatbotOptions,
  type ChatbotPosition,
  type ChatbotTrigger,
} from "./widget/options.js";

export { applyTheme, themeKeys, themeProperty, themeVariables, type ChatbotTheme, type ChatbotThemeValues } from "./theme.js";
export { defaultText, resolveText, type ChatbotText } from "./text.js";

export { ChatController, type ChatControllerOptions, type ChatProblem, type ChatState } from "./controller.js";
export {
  applyFrame,
  applyTranscript,
  defaultConversationText,
  freeTextInput,
  freshConversation,
  type ConversationState,
  type ConversationText,
} from "./conversation.js";

export {
  ChatCancelledError,
  ChatClient,
  ChatSessionError,
  connectionMode,
  connectionProblem,
  openSession,
  passNeedsTab,
  requestPassInBrowser,
  type ChatClientEvents,
  type ChatClientLike,
} from "./client.js";
export { browserStorage, memoryStorage, type ChatStorage } from "./storage.js";

export type {
  ChatColorScheme,
  ChatConnectionMode,
  ChatConnectionOptions,
  ChatConnectionStatus,
  ChatExpectedInput,
  ChatFrame,
  ChatFrameType,
  ChatInputType,
  ChatMessage,
  ChatOption,
  ChatPassRequest,
  ChatPrepareRequest,
  ChatPreparedRequest,
  ChatRequestPass,
  ChatSession,
  ChatSessionTicket,
  ChatSpeaker,
} from "./types.js";
