/**
 * The script-tag build: `chatbot.js`, with `chatbot.css` beside it.
 *
 *   <script src="https://…/chatbot.js" async
 *           data-channel-id="…"
 *           data-endpoint="https://…"></script>
 *
 * A script tag with `data-channel-id` starts the chat by itself; every option that is plain data can be given
 * as a `data-*` attribute, or all of them at once as JSON in `data-config`. Without `data-channel-id` nothing
 * happens until the page calls `VeloquixChatbot.init({ … })`.
 *
 * The stylesheet is fetched from beside the script unless the page already has it (or says `css: false`), so
 * one tag is enough, and a page that wants its own copy of the CSS just links it.
 *
 * `simon.js` is this same file built with the Veloquix chat endpoint filled in, for Simon customers: its tag
 * needs only `data-channel-id`.
 */
import { createChatbot, type ChatbotInstance } from "./widget/chatbot.js";
import { chatbotIdentity, type ChatbotOptions } from "./widget/options.js";

declare const __VQ_CHATBOT_VERSION__: string | undefined;
declare const __VQ_CHATBOT_ENDPOINT__: string | undefined;

export type VeloquixChatbotOptions = ChatbotOptions & {
  /**
   * The stylesheet. Default: `chatbot.css` from beside the script, unless the page already loaded one.
   * A URL loads that file instead; `false` loads nothing (you ship the CSS yourself).
   */
  css?: string | boolean;
};

export type VeloquixChatbotApi = {
  readonly version: string;
  /** The widget `init` made, while there is one. */
  readonly instance: ChatbotInstance | undefined;
  /**
   * Puts the chat on the page. Called again, it changes the options of the chat that is there (options left
   * out keep their values) and only starts over when the channel or the way in is different.
   */
  init(options: Partial<VeloquixChatbotOptions>): void;
  /** Makes one more widget, independent of the one `init` manages. The stylesheet must already be on the page. */
  create(options: ChatbotOptions): ChatbotInstance;
  open(): void;
  close(): void;
  toggle(): void;
  /** Changes options of the chat that is there. */
  update(options: Partial<VeloquixChatbotOptions>): void;
  /** Takes the chat off the page. `init` can put it back. */
  destroy(): void;
};

declare global {
  interface Window {
    VeloquixChatbot?: VeloquixChatbotApi;
  }
}

const prefix = "[veloquix-chatbot]";
const version = typeof __VQ_CHATBOT_VERSION__ === "string" ? __VQ_CHATBOT_VERSION__ : "dev";
/** The endpoint a build was made for (`simon.js`). A chat that names an endpoint or a session route keeps its own. */
const builtInEndpoint = typeof __VQ_CHATBOT_ENDPOINT__ === "string" && __VQ_CHATBOT_ENDPOINT__ ? __VQ_CHATBOT_ENDPOINT__ : undefined;
// document.currentScript is only set while this classic script first runs.
const script = document.currentScript instanceof HTMLScriptElement ? document.currentScript : null;
const scriptUrl = script?.src || undefined;

let options: VeloquixChatbotOptions | undefined;
let instance: ChatbotInstance | undefined;
/** Bumped by every init and destroy, so a mount that was waiting for the stylesheet knows it was overtaken. */
let generation = 0;

/** The stylesheet marks the page with a custom property, so it is found however it got there. */
function stylesheetPresent(): boolean {
  return getComputedStyle(document.documentElement).getPropertyValue("--vq-chatbot-stylesheet").trim() !== "";
}

/** Resolves when the stylesheet has loaded or failed, or when waiting any longer would be silly. */
function settled(links: HTMLLinkElement[], milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    let waiting = links.length;
    const one = () => {
      waiting -= 1;
      if (waiting <= 0) {
        resolve();
      }
    };
    for (const link of links) {
      link.addEventListener("load", one, { once: true });
      link.addEventListener("error", one, { once: true });
    }
    // A stylesheet that never answers must not keep the chat off the page.
    setTimeout(resolve, milliseconds);
    if (waiting === 0) {
      resolve();
    }
  });
}

/** Resolves once the widget can be drawn styled: at once when the CSS is there, else when it has loaded. */
async function stylesheetReady(css: string | boolean | undefined): Promise<void> {
  if (css === false) {
    return;
  }
  const named = typeof css === "string";
  if (!named && stylesheetPresent()) {
    return;
  }
  const wanted = named ? css : scriptUrl ? new URL("chatbot.css", scriptUrl).href : undefined;
  if (!wanted) {
    console.warn(`${prefix} Can't tell where chatbot.css is. Link it yourself, or pass its address as "css".`);
    return;
  }
  const href = new URL(wanted, document.baseURI).href;

  // The page may link the very same file itself (to pin it, say) and it may still be on its way in.
  const existing = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"]')).find(
    (link) => link.href === href,
  );
  if (existing) {
    if (!existing.sheet) {
      await settled([existing], 4000);
    }
    return;
  }

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.setAttribute("data-vq-chatbot-css", "");
  link.addEventListener(
    "error",
    () => console.error(`${prefix} The stylesheet ${link.href} could not be loaded; the chat will look unstyled.`),
    { once: true },
  );
  // First in the head, so that any stylesheet of the page's own comes later and wins a tie.
  document.head.prepend(link);
  await settled([link], 4000);
}

function whenBodyExists(): Promise<void> {
  if (document.body) {
    return Promise.resolve();
  }
  return new Promise((resolve) => document.addEventListener("DOMContentLoaded", () => resolve(), { once: true }));
}

function widgetOptions(all: VeloquixChatbotOptions): ChatbotOptions {
  const rest: VeloquixChatbotOptions = { ...all };
  delete rest.css;
  return rest;
}

function mount(wanted: VeloquixChatbotOptions): void {
  const mine = (generation += 1);
  void Promise.all([whenBodyExists(), stylesheetReady(wanted.css)]).then(() => {
    if (mine !== generation || options !== wanted) {
      return;
    }
    try {
      instance = createChatbot(widgetOptions(wanted));
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
  });
}

function setOpen(open: boolean): void {
  if (!options) {
    console.error(`${prefix} There is no chat yet: call init first.`);
    return;
  }
  // Changed in place: a mount still waiting for the stylesheet reads it when it gets there.
  options.open = open;
  if (open) {
    instance?.open();
  } else {
    instance?.close();
  }
}

const api: VeloquixChatbotApi = {
  version,
  get instance() {
    return instance;
  },
  init(given) {
    if (!given || typeof given !== "object") {
      console.error(`${prefix} init needs an options object.`);
      return;
    }
    const defined = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)) as Partial<VeloquixChatbotOptions>;
    const next = { ...options, ...defined } as VeloquixChatbotOptions;
    if (!next.channelId) {
      console.error(`${prefix} init skipped: channelId is required.`);
      return;
    }
    if (builtInEndpoint && !next.endpoint && !next.sessionUrl && !next.openSession) {
      next.endpoint = builtInEndpoint;
    }
    if (instance && options && chatbotIdentity(next) === chatbotIdentity(options)) {
      options = next;
      instance.update(widgetOptions(defined as VeloquixChatbotOptions));
      return;
    }
    // A different chat (or the first one): out with the old, in with the new, as open as the old one was.
    if (instance) {
      next.open = defined.open ?? instance.isOpen;
      instance.destroy();
      instance = undefined;
    }
    options = next;
    mount(next);
  },
  create: (given) => createChatbot(given),
  open: () => setOpen(true),
  close: () => setOpen(false),
  toggle: () => setOpen(!(instance ? instance.isOpen : options?.open === true)),
  update(changes) {
    if (!options) {
      console.error(`${prefix} There is no chat yet: call init first.`);
      return;
    }
    api.init(changes);
  },
  destroy() {
    generation += 1;
    instance?.destroy();
    instance = undefined;
    options = undefined;
  },
};

// ---- data-* attributes --------------------------------------------------

const stringOptions = [
  "channelId",
  "browserToken",
  "endpoint",
  "sessionUrl",
  "title",
  "greeting",
  "supportEmail",
  "display",
  "position",
  "target",
  "trigger",
  "colorScheme",
  "className",
] as const;
const booleanOptions = ["open", "persist", "showMenu"] as const;
const numberOptions = ["idleTimeoutMinutes", "idleWarningMinutes"] as const;
const objectOptions = ["theme", "text", "metadata"] as const;

function truth(value: string): boolean {
  return value === "" || value === "true" || value === "1";
}

function parseObject(name: string, value: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Reported below.
  }
  console.error(`${prefix} data-${name} is not a JSON object; ignoring it.`);
  return undefined;
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** The options a script tag spells out: `data-config` first, then each `data-*` attribute over it. */
export function optionsFromDataset(data: DOMStringMap): Partial<VeloquixChatbotOptions> {
  const result: Record<string, unknown> = data.config ? { ...parseObject("config", data.config) } : {};
  for (const name of stringOptions) {
    const value = data[name];
    if (value !== undefined && value !== "") {
      result[name] = value;
    }
  }
  for (const name of booleanOptions) {
    const value = data[name];
    if (value !== undefined) {
      result[name] = truth(value);
    }
  }
  for (const name of numberOptions) {
    const value = data[name];
    const parsed = value === undefined || value === "" ? NaN : Number(value);
    if (Number.isFinite(parsed)) {
      result[name] = parsed;
    } else if (value !== undefined) {
      console.error(`${prefix} data-${kebab(name)} is not a number; ignoring it.`);
    }
  }
  for (const name of objectOptions) {
    const value = data[name];
    const parsed = value ? parseObject(kebab(name), value) : undefined;
    if (parsed) {
      result[name] = parsed;
    }
  }

  if (data.credentials === "include" || data.credentials === "omit" || data.credentials === "same-origin") {
    result.credentials = data.credentials;
  } else if (data.credentials !== undefined) {
    console.error(`${prefix} data-credentials must be "include", "omit" or "same-origin"; ignoring it.`);
  }

  // data-launcher: "false" hides the button, JSON describes it, anything else is the words on it.
  const launcher = data.launcher;
  if (launcher !== undefined) {
    if (launcher === "false" || launcher === "0") {
      result.launcher = false;
    } else if (launcher.trim().startsWith("{")) {
      result.launcher = parseObject("launcher", launcher) ?? true;
    } else {
      result.launcher = launcher === "" || launcher === "true" || launcher === "1" ? true : { text: launcher };
    }
  }

  // data-accent: the one colour most pages want to set.
  if (data.accent) {
    result.theme = { ...(result.theme as Record<string, unknown> | undefined), accent: data.accent };
  }

  const css = data.css;
  if (css !== undefined && css !== "") {
    result.css = css === "false" || css === "0" ? false : css === "true" || css === "1" ? true : css;
  }
  return result as Partial<VeloquixChatbotOptions>;
}

// ---- Start-up -----------------------------------------------------------

// Loaded twice: the first copy stays in charge, and this tag's attributes go to it.
const existing = window.VeloquixChatbot;
const active = existing ?? api;
if (!existing) {
  window.VeloquixChatbot = api;
}
if (script && (script.dataset.channelId !== undefined || script.dataset.config !== undefined)) {
  active.init(optionsFromDataset(script.dataset));
}
if (!existing) {
  window.dispatchEvent(new CustomEvent("veloquix-chatbot:ready", { detail: api }));
}
