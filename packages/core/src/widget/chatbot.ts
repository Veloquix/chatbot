import { connectionProblem } from "../client.js";
import { ChatController, type ChatControllerOptions } from "../controller.js";
import { resolveText, type ChatbotText } from "../text.js";
import { applyTheme } from "../theme.js";
import { activeElement, chatIcon, closeIcon, el, focusableIn, setAttribute, show } from "./dom.js";
import {
  colorSchemeOf,
  displayOf,
  positionOf,
  same,
  type ChatbotLauncher,
  type ChatbotOptions,
  type ChatbotTrigger,
} from "./options.js";
import { createPanel, type PanelSettings } from "./panel.js";

/** A widget on the page, as `createChatbot` returns it. */
export type ChatbotInstance = {
  /** The widget's outermost element. */
  readonly element: HTMLElement;
  /** The conversation underneath: its state, and `send`, `startNewConversation` and the rest. */
  readonly controller: ChatController;
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  toggle(): void;
  /**
   * Changes options in place: theme, texts, title, launcher, trigger, position, `open`, and so on. Only the
   * options named are touched. The channel, the way in, and inline-or-floating belong to the widget for life;
   * for those, destroy it and create another.
   */
  update(changes: Partial<ChatbotOptions>): void;
  /** Takes the widget off the page and closes its connection. */
  destroy(): void;
};

const prefix = "[veloquix-chatbot]";

/**
 * Puts a chat on the page and returns the handle to it. Needs a browser: call it once the page has a body
 * (from an effect, `onMounted`, or after `DOMContentLoaded`). Throws when the options can't work, with the
 * reason.
 */
export function createChatbot(initial: ChatbotOptions): ChatbotInstance {
  if (typeof document === "undefined") {
    throw new Error(`${prefix} createChatbot needs a page to draw on. Call it in the browser, once the page has loaded.`);
  }
  let options: ChatbotOptions = { ...initial };
  const problem = options.createClient ? (options.channelId ? undefined : "channelId is required.") : connectionProblem(options);
  if (problem) {
    throw new Error(`${prefix} ${problem}`);
  }

  const inline = displayOf(options) === "inline";
  const mount = resolveTarget(options.target, inline);
  const controller = new ChatController(controllerOptions(options));
  const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : undefined;

  let text = resolveText(options.text);
  let open = inline || options.open === true;
  let destroyed = false;
  let returnFocusTo: Element | null = null;
  let launcherSignature = "";
  let themeSignature: unknown;
  let boundElements: Element[] = [];
  let selectors: string[] = [];

  const root = el("div", { "data-vq-chatbot": "" });
  const backdrop = el("div", { class: "vq-chatbot__backdrop", hidden: true });
  const panel = createPanel(controller, panelSettings(), () => setOpen(false));
  const launcher = el("button", {
    type: "button",
    class: "vq-chatbot__launcher",
    "aria-haspopup": "dialog",
    "aria-controls": panel.element.id,
  });
  root.append(backdrop, panel.element, launcher);

  function panelSettings(): PanelSettings {
    const display = displayOf(options);
    return {
      title: options.title || "Chat",
      text,
      showMenu: options.showMenu ?? true,
      closable: !inline,
      supportEmail: options.supportEmail || undefined,
      role: inline ? "region" : "dialog",
      modal: display === "modal",
    };
  }

  function isDark(): boolean {
    const scheme = colorSchemeOf(options);
    return scheme === "dark" || (scheme === "auto" && media?.matches === true);
  }

  function launcherSettings(): ChatbotLauncher {
    return typeof options.launcher === "object" && options.launcher !== null ? options.launcher : {};
  }

  function renderLauncher() {
    const settings = launcherSettings();
    // Only the popup keeps its launcher on screen while open, where it becomes the way to close.
    const closes = open && displayOf(options) === "popup";
    const signature = JSON.stringify([closes, settings.text ?? "", settings.icon ?? ""]);
    if (signature !== launcherSignature) {
      launcherSignature = signature;
      if (closes) {
        launcher.replaceChildren(closeIcon());
      } else {
        launcher.replaceChildren(
          settings.icon ? el("img", { class: "vq-chatbot__launcher-image", src: settings.icon, alt: "" }) : chatIcon(),
          ...(settings.text ? [el("span", { class: "vq-chatbot__launcher-text" }, settings.text)] : []),
        );
      }
      launcher.classList.toggle("vq-chatbot__launcher--text", !closes && Boolean(settings.text));
    }
    setAttribute(launcher, "aria-label", open ? text.closeChat : settings.label || settings.text || text.openChat);
    setAttribute(launcher, "aria-expanded", open ? "true" : "false");
  }

  /** Brings classes, theme, launcher and visibility in line with the options. Cheap when nothing changed. */
  function applyAppearance() {
    const display = displayOf(options);
    const hasLauncher = !inline && options.launcher !== false;
    const className = [
      "vq-chatbot",
      `vq-chatbot--${display}`,
      inline ? "" : "vq-chatbot--floating",
      `vq-chatbot--${positionOf(options)}`,
      `vq-chatbot--${colorSchemeOf(options)}`,
      open ? "vq-chatbot--open" : "",
      inline || hasLauncher ? "" : "vq-chatbot--no-launcher",
      options.className ?? "",
    ]
      .filter(Boolean)
      .join(" ");
    if (root.className !== className) {
      root.className = className;
    }

    const dark = isDark();
    const wanted = [options.theme, dark];
    if (!same(themeSignature, wanted)) {
      themeSignature = [options.theme ? structuredCloneSafe(options.theme) : undefined, dark];
      applyTheme(root, options.theme, dark);
    }

    show(launcher, hasLauncher);
    renderLauncher();
    show(panel.element, open);
    show(backdrop, open && display === "modal");
  }

  function restoreFocus() {
    const candidate = returnFocusTo instanceof HTMLElement && returnFocusTo.isConnected ? returnFocusTo : launcher;
    returnFocusTo = null;
    try {
      candidate.focus({ preventScroll: true });
    } catch {
      // Whatever opened the chat can no longer take focus; nothing to return it to.
    }
  }

  function setOpen(next: boolean, notify = true, opener?: Element) {
    if (destroyed || inline || next === open) {
      return;
    }
    const active = activeElement();
    const hadFocus = !next && active !== null && root.contains(active);
    if (next) {
      returnFocusTo = opener ?? (active && active !== document.body ? active : null);
    }
    open = next;
    applyAppearance();
    syncTriggers();
    controller.setActive(open);
    if (open) {
      panel.focus();
    } else if (hadFocus) {
      restoreFocus();
    }
    if (notify) {
      options.onOpenChange?.(open);
    }
  }

  // ---- Triggers: the customer's own elements that open and close the chat ----

  function toggleFrom(element: Element, event: Event) {
    if (element instanceof HTMLAnchorElement) {
      // A link used as a button shouldn't also navigate.
      event.preventDefault();
    }
    setOpen(!open, true, element);
  }

  function onTriggerClick(event: Event) {
    if (event.currentTarget instanceof Element) {
      toggleFrom(event.currentTarget, event);
    }
  }

  function onDocumentClick(event: Event) {
    const origin = event.target instanceof Element ? event.target : null;
    if (!origin || root.contains(origin)) {
      return;
    }
    for (const selector of selectors) {
      const match = origin.closest(selector);
      if (match) {
        toggleFrom(match, event);
        return;
      }
    }
  }

  function triggerElements(): Element[] {
    const matched = selectors.flatMap((selector) => Array.from(document.querySelectorAll(selector)));
    return [...boundElements, ...matched].filter((element) => !root.contains(element));
  }

  function syncTriggers() {
    for (const element of triggerElements()) {
      setAttribute(element, "aria-expanded", open ? "true" : "false");
    }
  }

  function unbindTriggers() {
    for (const element of triggerElements()) {
      element.removeAttribute("aria-expanded");
    }
    for (const element of boundElements) {
      element.removeEventListener("click", onTriggerClick);
    }
    document.removeEventListener("click", onDocumentClick);
    boundElements = [];
    selectors = [];
  }

  function bindTriggers() {
    unbindTriggers();
    if (inline) {
      return;
    }
    const wanted: ChatbotTrigger[] =
      options.trigger === undefined || options.trigger === null
        ? []
        : Array.isArray(options.trigger)
          ? options.trigger
          : [options.trigger];
    for (const trigger of wanted) {
      if (typeof trigger === "string") {
        if (validSelector(trigger)) {
          selectors.push(trigger);
        } else {
          console.warn(`${prefix} trigger "${trigger}" is not a valid CSS selector; ignoring it.`);
        }
      } else if (trigger && typeof trigger.addEventListener === "function") {
        trigger.addEventListener("click", onTriggerClick);
        boundElements.push(trigger);
      }
    }
    if (selectors.length > 0) {
      // Delegated, so elements that match later (a page that renders after us) work too.
      document.addEventListener("click", onDocumentClick);
    }
    syncTriggers();
  }

  // ---- Keyboard ----

  function onKeyDown(event: KeyboardEvent) {
    if (inline || !open) {
      return;
    }
    if (event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key !== "Tab" || displayOf(options) !== "modal") {
      return;
    }
    // A modal keeps Tab inside itself.
    const stops = focusableIn(panel.element);
    const first = stops[0];
    const last = stops[stops.length - 1];
    const active = activeElement();
    if (!first || !last) {
      event.preventDefault();
      panel.element.focus({ preventScroll: true });
    } else if (event.shiftKey && (active === first || active === panel.element)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const onSchemeChange = () => applyAppearance();
  const onLauncherClick = () => setOpen(!open, true, launcher);
  const onBackdropClick = () => setOpen(false);

  root.addEventListener("keydown", onKeyDown);
  launcher.addEventListener("click", onLauncherClick);
  backdrop.addEventListener("click", onBackdropClick);
  media?.addEventListener?.("change", onSchemeChange);
  const unsubscribe = controller.subscribe((state) => panel.render(state));

  applyAppearance();
  mount.append(root);
  bindTriggers();
  controller.setActive(open);

  return {
    element: root,
    controller,
    get isOpen() {
      return open;
    },
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open),
    update(changes) {
      if (destroyed || !changes) {
        return;
      }
      const previous = options;
      const next: ChatbotOptions = { ...previous, ...changes };
      if ((displayOf(next) === "inline") !== inline) {
        console.warn(`${prefix} display can't change between inline and floating in place. Destroy this chatbot and create another.`);
        next.display = previous.display;
      }
      options = next;
      controller.update(controllerOptions(options));

      const textChanged = !same(previous.text, options.text);
      if (textChanged) {
        text = resolveText(options.text);
      }
      if (
        textChanged ||
        previous.title !== options.title ||
        previous.showMenu !== options.showMenu ||
        previous.supportEmail !== options.supportEmail ||
        displayOf(previous) !== displayOf(options)
      ) {
        panel.configure(panelSettings());
      }
      if (!same(previous.trigger, options.trigger)) {
        bindTriggers();
      }
      if (!inline && typeof changes.open === "boolean" && changes.open !== open) {
        // The caller already knows: no onOpenChange for a change it asked for.
        setOpen(changes.open, false);
      } else {
        applyAppearance();
      }
    },
    destroy() {
      if (destroyed) {
        return;
      }
      destroyed = true;
      unsubscribe();
      unbindTriggers();
      media?.removeEventListener?.("change", onSchemeChange);
      root.removeEventListener("keydown", onKeyDown);
      panel.destroy();
      controller.destroy();
      root.remove();
    },
  };
}

function controllerOptions(options: ChatbotOptions): ChatControllerOptions {
  const text: ChatbotText = resolveText(options.text);
  // Every key is named, set or not, so an option that was taken away is cleared on the controller too.
  return {
    channelId: options.channelId,
    browserToken: options.browserToken,
    endpoint: options.endpoint,
    sessionUrl: options.sessionUrl,
    openSession: options.openSession,
    credentials: options.credentials,
    prepareRequest: options.prepareRequest,
    fetch: options.fetch,
    passStorage: options.passStorage,
    requestPass: options.requestPass,
    metadata: options.metadata,
    idleTimeoutMinutes: options.idleTimeoutMinutes,
    idleWarningMinutes: options.idleWarningMinutes,
    greeting: options.greeting,
    persist: options.persist,
    storage: options.storage,
    createClient: options.createClient,
    conversationText: {
      handedOff: text.handedOff,
      agentJoined: text.agentJoined,
      someone: text.someone,
      ended: text.ended,
    },
  };
}

function resolveTarget(target: string | HTMLElement | undefined, inline: boolean): HTMLElement {
  if (typeof target === "string") {
    const found = document.querySelector<HTMLElement>(target);
    if (!found) {
      throw new Error(`${prefix} target "${target}" matches nothing on the page.`);
    }
    return found;
  }
  if (target) {
    return target;
  }
  if (inline) {
    throw new Error(`${prefix} display "inline" needs a target: the element to put the chat in.`);
  }
  if (!document.body) {
    throw new Error(`${prefix} The page has no body yet. Create the chatbot once the page has loaded.`);
  }
  return document.body;
}

function validSelector(selector: string): boolean {
  try {
    document.querySelector(selector);
    return true;
  } catch {
    return false;
  }
}

/** A copy of a theme to compare the next one against, so a theme object mutated in place is still noticed. */
function structuredCloneSafe<T>(value: T): T {
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}
