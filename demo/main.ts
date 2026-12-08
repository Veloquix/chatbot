// The playground: the widget from source, against a bot scripted in this page. See index.html.
import "../packages/core/src/chatbot.css";

import { createChatbot, type ChatbotInstance, type ChatbotOptions, type ChatbotTheme } from "../packages/core/src/index.js";
import { createFakeClient, type FakeChatClient } from "../packages/core/src/testing.js";

const presets: Record<string, ChatbotTheme> = {
  default: {},
  teal: {
    accent: "#0f766e",
    headerBackground: "#134e4a",
    botBubble: "#ecfdf5",
    radius: 20,
    bubbleRadius: 18,
    buttonRadius: 999,
    dark: { botBubble: "#12332f" },
  },
  violet: {
    accent: "#6d28d9",
    headerBackground: "#4c1d95",
    fontSize: 16,
    width: 440,
    height: 680,
    launcherSize: 64,
    offsetX: 32,
    offsetY: 32,
  },
  mono: {
    accent: "#111",
    headerBackground: "#111",
    botBubble: "#f2f2f2",
    border: "#111",
    radius: 0,
    bubbleRadius: 0,
    buttonRadius: 0,
    fontFamily: "Georgia, serif",
  },
};

/** A bot with just enough in it to show every kind of input the widget draws. */
function script(text: string, client: FakeChatClient): void {
  const said = text.trim().toLowerCase();
  const reply = (run: () => void, after = 500) => setTimeout(run, after);
  const ask = (line: string, expecting: Parameters<FakeChatClient["push"]>[0]["expecting"]) =>
    reply(() => {
      client.push({ type: "message", text: line });
      client.push({ type: "input", speaker: "bot", expecting });
    });

  if (handedOff) {
    if (said === "bye") {
      handedOff = false;
      reply(() => client.push({ type: "ended", text: "Sam left the chat. You are back with the assistant." }));
    } else {
      reply(() => client.push({ type: "message", speaker: "agent", name: "Sam", text: `Got it: "${text}". Say "bye" when you are done.` }), 900);
    }
    return;
  }

  switch (said) {
    case "menu":
      ask("What can I help you with?", {
        type: "Selection",
        hint: "Pick a topic",
        options: [
          { value: "billing", label: "Billing" },
          { value: "date", label: "Book a visit" },
          { value: "person", label: "Talk to a person" },
        ],
      });
      break;
    case "billing":
      ask("Which invoice is this about?", { type: "Number", hint: "Invoice number", minimum: "1", options: [] });
      break;
    case "date":
      ask("Which day suits you?", { type: "Date", hint: "Pick a day", options: [] });
      break;
    case "call":
      ask("Give us a ring and we will pick up where this chat is.", {
        type: "PhoneCall",
        options: [{ value: "+15551234567", label: "+1 (555) 123-4567" }],
      });
      break;
    case "person":
      handedOff = true;
      reply(() => client.push({ type: "handedOff", text: "Connecting you to someone…" }));
      reply(() => client.push({ type: "agentJoined", name: "Sam", text: "Sam joined the chat." }), 1800);
      reply(() => client.push({ type: "message", speaker: "agent", name: "Sam", text: "Hi, Sam here. What's going on?" }), 2400);
      break;
    case "end":
      reply(() => client.push({ type: "ended", text: "Thanks for stopping by. This conversation has ended." }));
      break;
    case "yes":
    case "no":
      ask(said === "yes" ? "Glad to hear it. Anything else?" : "Sorry about that. Try \"person\" to reach someone.", { type: "FreeText", options: [] });
      break;
    default:
      if (/^\d+$/.test(said)) {
        ask(`Invoice ${said} is paid in full. Did that answer it?`, { type: "Boolean", options: [] });
      } else {
        ask(`You said "${text}". Try "menu", "person", "call", "date" or "end".`, { type: "FreeText", options: [] });
      }
  }
}

let handedOff = false;
let chatbot: ChatbotInstance | undefined;

const query = new URLSearchParams(location.search);
const real = query.get("channelId");

const control = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const display = control<HTMLSelectElement>("display");
const position = control<HTMLSelectElement>("position");
const launcher = control<HTMLSelectElement>("launcher");
const colorScheme = control<HTMLSelectElement>("colorScheme");
const preset = control<HTMLSelectElement>("preset");
const theme = control<HTMLTextAreaElement>("theme");
const themeError = control<HTMLDivElement>("theme-error");
const inlineCard = control<HTMLDivElement>("inline-card");

function readTheme(): ChatbotTheme | undefined {
  try {
    themeError.textContent = "";
    return JSON.parse(theme.value || "{}") as ChatbotTheme;
  } catch (error) {
    themeError.textContent = `Not JSON yet: ${error instanceof Error ? error.message : String(error)}`;
    return undefined;
  }
}

function options(): ChatbotOptions {
  const connection: Pick<ChatbotOptions, "channelId" | "browserToken" | "endpoint" | "sessionUrl" | "createClient"> = real
    ? {
        channelId: real,
        browserToken: query.get("browserToken") ?? undefined,
        endpoint: query.get("endpoint") ?? undefined,
        sessionUrl: query.get("sessionUrl") ?? undefined,
      }
    : {
        channelId: "playground",
        createClient: (connectionOptions) =>
          createFakeClient(connectionOptions, {
            connectDelay: 300,
            onSend: script,
            onStart: () => {
              handedOff = false;
            },
          }),
      };
  return {
    ...connection,
    title: "Support",
    greeting: "Hi! How can we help?",
    supportEmail: "support@example.com",
    display: display.value as ChatbotOptions["display"],
    target: display.value === "inline" ? "#inline-host" : undefined,
    position: position.value as ChatbotOptions["position"],
    launcher: launcher.value === "false" ? false : launcher.value === "text" ? { text: "Chat with us" } : true,
    trigger: "#own-button",
    colorScheme: colorScheme.value as ChatbotOptions["colorScheme"],
    theme: readTheme(),
    persist: Boolean(real),
  };
}

function start(): void {
  const open = chatbot?.isOpen ?? query.has("open");
  chatbot?.destroy();
  inlineCard.hidden = display.value !== "inline";
  chatbot = createChatbot({ ...options(), open });
}

// Inline-or-floating belongs to a widget for life, so that one starts over; the rest changes in place.
display.addEventListener("change", start);
for (const select of [position, launcher, colorScheme]) {
  select.addEventListener("change", () => chatbot?.update(options()));
}
preset.addEventListener("change", () => {
  theme.value = JSON.stringify(presets[preset.value] ?? {}, null, 2);
  chatbot?.update({ theme: readTheme() });
});
theme.addEventListener("input", () => {
  const next = readTheme();
  if (next) {
    chatbot?.update({ theme: next });
  }
});

// The address can set the controls, which makes a state of the playground linkable.
for (const select of [display, position, launcher, colorScheme, preset]) {
  const wanted = query.get(select.id);
  if (wanted && Array.from(select.options).some((option) => option.value === wanted)) {
    select.value = wanted;
  }
}
theme.value = JSON.stringify(presets[preset.value] ?? {}, null, 2);
start();

// Handy from the console.
Object.assign(window, { chatbot: () => chatbot });
