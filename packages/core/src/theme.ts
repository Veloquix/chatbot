/**
 * The widget's look as data. Every key here is also a CSS custom property, `--vq-chatbot-<key-in-kebab-case>`:
 * `headerBackground` is `--vq-chatbot-header-background`. Set the properties in your own stylesheet, or hand
 * the widget a theme object and it sets them for you. A theme object wins over the stylesheet.
 */
export type ChatbotThemeValues = {
  /** Buttons, the visitor's bubbles and the launcher. */
  accent?: string;
  /** Text on the accent colour. */
  accentText?: string;
  /** Panel background. */
  background?: string;
  /** Body text. */
  text?: string;
  /** Hints, status lines and system lines. */
  muted?: string;
  /** Outer border and dividers. */
  border?: string;
  headerBackground?: string;
  headerText?: string;
  botBubble?: string;
  botBubbleText?: string;
  /** Messages from a person on your team. */
  agentBubble?: string;
  agentBubbleText?: string;
  /** The visitor's own messages. Defaults to the accent colour. */
  userBubble?: string;
  userBubbleText?: string;
  inputBackground?: string;
  inputBorder?: string;
  inputText?: string;
  errorBackground?: string;
  errorText?: string;
  /** The floating button. Defaults to the accent colour. */
  launcherBackground?: string;
  launcherText?: string;
  fontFamily?: string;
  /** Everything in the widget scales with this. A number is pixels. */
  fontSize?: number | string;
  /** Panel width. A number is pixels. */
  width?: number | string;
  /** Panel height (the most it takes; it shrinks to fit the window). A number is pixels. */
  height?: number | string;
  /** Corner radius of the panel. */
  radius?: number | string;
  /** Corner radius of message bubbles. */
  bubbleRadius?: number | string;
  /** Corner radius of buttons and the text input. */
  buttonRadius?: number | string;
  /** Diameter of the floating button. */
  launcherSize?: number | string;
  /** Distance from the side of the window. */
  offsetX?: number | string;
  /** Distance from the bottom of the window. */
  offsetY?: number | string;
  zIndex?: number;
};

/** A theme, with the values that differ in the dark colour scheme under `dark`. */
export type ChatbotTheme = ChatbotThemeValues & {
  dark?: ChatbotThemeValues;
};

type Kind = "text" | "length" | "number";

/** Every themeable key and how its value is written. Kept in step with the custom properties in chatbot.css. */
const themeKinds: { [K in keyof Required<ChatbotThemeValues>]: Kind } = {
  accent: "text",
  accentText: "text",
  background: "text",
  text: "text",
  muted: "text",
  border: "text",
  headerBackground: "text",
  headerText: "text",
  botBubble: "text",
  botBubbleText: "text",
  agentBubble: "text",
  agentBubbleText: "text",
  userBubble: "text",
  userBubbleText: "text",
  inputBackground: "text",
  inputBorder: "text",
  inputText: "text",
  errorBackground: "text",
  errorText: "text",
  launcherBackground: "text",
  launcherText: "text",
  fontFamily: "text",
  fontSize: "length",
  width: "length",
  height: "length",
  radius: "length",
  bubbleRadius: "length",
  buttonRadius: "length",
  launcherSize: "length",
  offsetX: "length",
  offsetY: "length",
  zIndex: "number",
};

export const themeKeys = Object.keys(themeKinds) as Array<keyof ChatbotThemeValues>;

/** The custom property a theme key sets: `headerBackground` → `--vq-chatbot-header-background`. */
export function themeProperty(key: keyof ChatbotThemeValues): string {
  return `--vq-chatbot-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

function write(key: keyof ChatbotThemeValues, value: unknown): string | undefined {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      return undefined;
    }
    return themeKinds[key] === "length" ? `${value}px` : String(value);
  }
  if (typeof value === "string") {
    return value.trim() || undefined;
  }
  return undefined;
}

/**
 * A theme as custom properties: `{ "--vq-chatbot-accent": "#0f766e", … }`. With `dark`, the theme's `dark`
 * values are laid over the rest. Keys the widget doesn't know are left out.
 */
export function themeVariables(theme: ChatbotTheme | undefined, dark = false): Record<string, string> {
  const variables: Record<string, string> = {};
  if (!theme || typeof theme !== "object") {
    return variables;
  }
  const layers: Array<ChatbotThemeValues | undefined> = [theme, dark ? theme.dark : undefined];
  for (const layer of layers) {
    if (!layer || typeof layer !== "object") {
      continue;
    }
    for (const key of themeKeys) {
      const value = write(key, layer[key]);
      if (value !== undefined) {
        variables[themeProperty(key)] = value;
      }
    }
  }
  return variables;
}

/**
 * Sets a theme's custom properties on an element, and clears the ones it no longer names. Goes through the
 * style object rather than the style attribute, so a strict Content-Security-Policy has nothing to object to.
 */
export function applyTheme(element: HTMLElement, theme: ChatbotTheme | undefined, dark = false): void {
  const variables = themeVariables(theme, dark);
  for (const key of themeKeys) {
    const property = themeProperty(key);
    const value = variables[property];
    if (value === undefined) {
      element.style.removeProperty(property);
    } else {
      element.style.setProperty(property, value);
    }
  }
}
