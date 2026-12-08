import type { ChatControllerOptions } from "../controller.js";
import type { ChatStorage } from "../storage.js";
import type { ChatbotText } from "../text.js";
import type { ChatbotTheme } from "../theme.js";
import type { ChatColorScheme, ChatConnectionOptions } from "../types.js";

/**
 * How the chat appears:
 *
 * - `popup`: a panel floating above the launcher, in a corner of the window. The default.
 * - `drawer`: a panel the full height of the window, along its side.
 * - `modal`: a panel in the middle of the window, over a dimmed page.
 * - `inline`: a panel inside an element of yours (`target`), always there.
 *
 * On a phone-sized window the first three all fill the screen.
 */
export type ChatbotDisplay = "popup" | "drawer" | "modal" | "inline";

/** Which corner the launcher and the popup sit in, and which side a drawer comes from. */
export type ChatbotPosition = "bottom-right" | "bottom-left";

/** The floating button. */
export type ChatbotLauncher = {
  /** Words beside the icon, which turn the round button into a pill: "Chat with us". */
  text?: string;
  /** The address of an image to use instead of the built-in icon. */
  icon?: string;
  /** Accessible name. Default: `text`, or "Open chat". */
  label?: string;
};

/** Something of yours that opens and closes the chat when clicked: an element, or a CSS selector for some. */
export type ChatbotTrigger = string | Element;

export type ChatbotOptions = ChatConnectionOptions & {
  /** Default `"popup"`. */
  display?: ChatbotDisplay;
  /**
   * The element the widget is put in: an element or a CSS selector. Required for `inline`. The floating
   * displays default to the end of the page's body, which is nearly always right.
   */
  target?: string | HTMLElement;
  /** Default `"bottom-right"`. */
  position?: ChatbotPosition;
  /**
   * The floating button. `false` leaves it out, for when something of your own opens the chat (`trigger`, or
   * the `open()` method). An object changes how it looks. Default `true`. Ignored by `inline`.
   */
  launcher?: boolean | ChatbotLauncher;
  /** Elements of yours that toggle the chat when clicked. A selector also covers elements added later. */
  trigger?: ChatbotTrigger | ChatbotTrigger[];
  /** Whether the chat is open. At creation this is the starting state; in `update` it opens or closes. */
  open?: boolean;
  /**
   * Called when the chat opens or closes because of the visitor (the launcher, a trigger, the close button,
   * Escape) or because of `open()`, `close()` or `toggle()`. Not called for `update({ open })`: whoever
   * asked for that already knows.
   */
  onOpenChange?: (open: boolean) => void;

  /** Header text. Default "Chat". */
  title?: string;
  /** Shown as the first bot line of a new conversation. */
  greeting?: string;
  /** Offered as a mail link when the chat is unavailable. */
  supportEmail?: string;
  /** The "⋯" menu in the header (start a new conversation). Default true. */
  showMenu?: boolean;

  /** Default `"light"`. `"auto"` follows the visitor's operating system. */
  colorScheme?: ChatColorScheme;
  /** Colours and sizes. See `ChatbotTheme`; everything in it is also a CSS custom property. */
  theme?: ChatbotTheme;
  /** Rewords or translates what the widget says for itself. */
  text?: Partial<ChatbotText>;
  /** Added to the widget's outermost element. */
  className?: string;

  /** Remember the chat across page loads. Default true. */
  persist?: boolean;
  /** Where `persist` keeps the chat's id. Default: the page's localStorage. */
  storage?: ChatStorage;
  /** Replaces the connection. For tests and demos. */
  createClient?: ChatControllerOptions["createClient"];
};

const displays: readonly ChatbotDisplay[] = ["popup", "drawer", "modal", "inline"];

export function displayOf(options: Pick<ChatbotOptions, "display">): ChatbotDisplay {
  return displays.includes(options.display as ChatbotDisplay) ? (options.display as ChatbotDisplay) : "popup";
}

export function positionOf(options: Pick<ChatbotOptions, "position">): ChatbotPosition {
  return options.position === "bottom-left" ? "bottom-left" : "bottom-right";
}

export function colorSchemeOf(options: Pick<ChatbotOptions, "colorScheme">): ChatColorScheme {
  return options.colorScheme === "dark" || options.colorScheme === "auto" ? options.colorScheme : "light";
}

/**
 * What makes a widget this widget rather than another: the channel, the way in, and whether it floats.
 * Everything else can change in place with `update`. Two option sets with the same identity are the same
 * chat; when it differs, the old widget is destroyed and a new one made (the React and Vue components and
 * the script-tag build all do so for you).
 */
export function chatbotIdentity(options: ChatbotOptions): string {
  return JSON.stringify([
    options.channelId ?? "",
    options.browserToken ?? "",
    options.endpoint ?? "",
    options.sessionUrl ?? "",
    displayOf(options) === "inline" ? "inline" : "floating",
  ]);
}

/** Deep equality over plain data; functions and elements compare by identity. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => same(item, b[index]));
  }
  if (!isPlain(a) || !isPlain(b)) {
    return false;
  }
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => same(a[key], b[key]));
}

function isPlain(value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}
