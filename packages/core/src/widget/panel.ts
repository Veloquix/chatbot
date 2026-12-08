import type { ChatController, ChatState } from "../controller.js";
import type { ChatbotText } from "../text.js";
import type { ChatExpectedInput, ChatMessage, ChatOption } from "../types.js";
import { activeElement, closeIcon, el, moreIcon, setAttribute, setText, show } from "./dom.js";

export type PanelSettings = {
  title: string;
  text: ChatbotText;
  /** The "⋯" menu in the header. */
  showMenu: boolean;
  /** A close button in the header. */
  closable: boolean;
  /** Offered as a mail link when the chat is unavailable. */
  supportEmail: string | undefined;
  /** How the panel presents itself to assistive technology. */
  role: "dialog" | "region";
  modal: boolean;
};

export type Panel = {
  readonly element: HTMLElement;
  render(state: ChatState): void;
  configure(settings: PanelSettings): void;
  /** Moves focus into the panel, and on to the text input as soon as it can take it. */
  focus(): void;
  destroy(): void;
};

/** The longest message the service takes. */
const maxMessageLength = 4000;

let panelSequence = 0;

/**
 * The chat itself: header, transcript and whatever the bot is waiting for. It is built once; `render` then
 * changes only what the new state changed, so the text input keeps its focus and what was typed into it.
 */
export function createPanel(controller: ChatController, initial: PanelSettings, onClose: () => void): Panel {
  let settings = initial;
  let state = controller.state;
  let focusWanted = false;
  let lastCount = -1;
  let lastBusy = false;
  let choicesSignature = "";
  let callSignature = "";
  let endedSignature = "";
  const rendered = new Map<string, { element: HTMLElement; signature: string }>();
  const id = `vq-chatbot-${(panelSequence += 1)}`;

  // ---- Header -----------------------------------------------------------

  const title = el("span", { class: "vq-chatbot__title", id: `${id}-title` });

  const menuButton = el("button", {
    type: "button",
    class: "vq-chatbot__icon-button vq-chatbot__menu-button",
    "aria-haspopup": "menu",
    "aria-expanded": "false",
    "aria-controls": `${id}-menu`,
  });
  menuButton.append(moreIcon());
  const newConversationItem = el("button", { type: "button", class: "vq-chatbot__menu-item", role: "menuitem" });
  const menuList = el("div", { class: "vq-chatbot__menu-list", role: "menu", id: `${id}-menu`, hidden: true }, newConversationItem);
  const menu = el("span", { class: "vq-chatbot__menu" }, menuButton, menuList);

  const closeButton = el("button", { type: "button", class: "vq-chatbot__icon-button vq-chatbot__close" });
  closeButton.append(closeIcon());

  const header = el(
    "div",
    { class: "vq-chatbot__header" },
    title,
    el("span", { class: "vq-chatbot__actions" }, menu, closeButton),
  );

  // ---- Transcript -------------------------------------------------------

  const messages = el("div", { class: "vq-chatbot__messages", role: "log", "aria-live": "polite" });
  const typing = el("div", { class: "vq-chatbot__typing" });

  // ---- Footer: whatever the conversation needs from the person right now -

  const errorBox = el("div", { class: "vq-chatbot__error", role: "alert", hidden: true });

  const idleText = el("span");
  const stillHereButton = el("button", { type: "button", class: "vq-chatbot__button" });
  const idleBox = el("div", { class: "vq-chatbot__notice", role: "status", hidden: true }, idleText, stillHereButton);

  const reconnectingBox = el("div", { class: "vq-chatbot__status", role: "status", hidden: true });

  const disconnectedText = el("span");
  const reconnectButton = el("button", { type: "button", class: "vq-chatbot__button" });
  const disconnectedBox = el(
    "div",
    { class: "vq-chatbot__notice", role: "status", hidden: true },
    disconnectedText,
    reconnectButton,
  );

  const choicesBox = el("div", { class: "vq-chatbot__choices", role: "group", hidden: true });
  const noChoicesBox = el("div", { class: "vq-chatbot__error", role: "alert", hidden: true });

  const callHint = el("span", { class: "vq-chatbot__call-hint" });
  const callNumbers = el("span", { class: "vq-chatbot__call-numbers" });
  const callBox = el("div", { class: "vq-chatbot__call", role: "status", hidden: true }, callHint, callNumbers);

  const workingBox = el("div", { class: "vq-chatbot__status", role: "status", hidden: true });

  const hint = el("span", { class: "vq-chatbot__hint", hidden: true });
  const input = el("input", { class: "vq-chatbot__input", type: "text", required: true, autocomplete: "off" });
  const sendButton = el("button", { type: "submit", class: "vq-chatbot__button vq-chatbot__send" });
  const composer = el(
    "form",
    { class: "vq-chatbot__composer", hidden: true },
    el("label", { class: "vq-chatbot__field" }, hint, input),
    sendButton,
  );

  const endedText = el("span");
  const restartButton = el("button", { type: "button", class: "vq-chatbot__button" });
  const endedBox = el("div", { class: "vq-chatbot__ended", hidden: true }, endedText, restartButton);

  const footer = el(
    "div",
    { class: "vq-chatbot__footer" },
    errorBox,
    idleBox,
    reconnectingBox,
    disconnectedBox,
    choicesBox,
    noChoicesBox,
    callBox,
    workingBox,
    composer,
    endedBox,
  );

  const element = el(
    "div",
    { class: "vq-chatbot__panel", id, tabindex: "-1", "aria-labelledby": `${id}-title` },
    header,
    messages,
    footer,
  );

  // ---- Behaviour --------------------------------------------------------

  const send = (text: string, displayText?: string) => {
    if (!text.trim() || state.busy || state.ended) {
      return;
    }
    // Sending disables the input while the reply is on its way, and a disabled element drops focus.
    // Remember that the person was typing, so focus comes back once the input can take it again.
    focusWanted = true;
    input.value = "";
    void controller.send(text, displayText);
  };

  const setMenu = (open: boolean) => {
    show(menuList, open);
    setAttribute(menuButton, "aria-expanded", open ? "true" : "false");
    if (open) {
      document.addEventListener("pointerdown", onOutsidePointer, true);
    } else {
      document.removeEventListener("pointerdown", onOutsidePointer, true);
    }
  };

  // composedPath(), so the menu also behaves inside a page's shadow root.
  function onOutsidePointer(event: Event) {
    if (!event.composedPath().includes(menu)) {
      setMenu(false);
    }
  }

  menuButton.addEventListener("click", () => {
    const open = menuList.hidden;
    setMenu(open);
    if (open) {
      newConversationItem.focus();
    }
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menuList.hidden) {
      // The menu closes; the panel it lives in stays.
      event.stopPropagation();
      setMenu(false);
      menuButton.focus();
    }
  });
  newConversationItem.addEventListener("click", () => {
    setMenu(false);
    void controller.startNewConversation();
  });
  closeButton.addEventListener("click", () => onClose());
  stillHereButton.addEventListener("click", () => controller.stillHere());
  reconnectButton.addEventListener("click", () => void controller.connect());
  restartButton.addEventListener("click", () => {
    focusWanted = true;
    void controller.startNewConversation();
  });
  input.addEventListener("input", () => syncSendButton());
  composer.addEventListener("submit", (event) => {
    event.preventDefault();
    send(input.value);
  });

  function syncSendButton() {
    sendButton.disabled = state.busy || !input.value.trim() || state.status !== "connected";
  }

  function messageElement(message: ChatMessage): HTMLElement {
    if (message.speaker === "system") {
      return el("div", { class: "vq-chatbot__system" }, message.text);
    }
    return el(
      "div",
      { class: `vq-chatbot__message vq-chatbot__message--${message.speaker}` },
      message.speaker === "agent" && message.name ? el("span", { class: "vq-chatbot__name" }, message.name) : null,
      message.text,
    );
  }

  function renderMessages() {
    const wanted = new Set<string>();
    let cursor: ChildNode | null = messages.firstChild;
    for (const message of state.messages) {
      wanted.add(message.id);
      const signature = `${message.speaker}\n${message.name ?? ""}\n${message.text}`;
      let entry = rendered.get(message.id);
      if (!entry || entry.signature !== signature) {
        const fresh = messageElement(message);
        if (entry?.element.parentNode === messages) {
          if (cursor === entry.element) {
            cursor = fresh;
          }
          entry.element.replaceWith(fresh);
        }
        entry = { element: fresh, signature };
        rendered.set(message.id, entry);
      }
      if (entry.element === cursor) {
        cursor = entry.element.nextSibling;
      } else {
        messages.insertBefore(entry.element, cursor);
      }
    }
    for (const [key, entry] of rendered) {
      if (!wanted.has(key)) {
        entry.element.remove();
        rendered.delete(key);
      }
    }

    if (state.busy) {
      setText(typing, state.handedOff ? settings.text.sending : settings.text.thinking);
      messages.append(typing);
    } else {
      typing.remove();
    }

  }

  /** True while the newest line is in view, give or take: the person hasn't scrolled back to read. */
  function atBottom(): boolean {
    return messages.scrollHeight - messages.scrollTop - messages.clientHeight < 32;
  }

  /** Something new was said, or the transcript was at the bottom before this render changed its size. */
  function keepLatestInView(wasAtBottom: boolean) {
    const said = state.messages.length !== lastCount || state.busy !== lastBusy;
    lastCount = state.messages.length;
    lastBusy = state.busy;
    if (said || wasAtBottom) {
      messages.scrollTop = messages.scrollHeight;
    }
  }

  function renderChoices(options: ChatOption[], visible: boolean) {
    show(choicesBox, visible);
    if (!visible) {
      return;
    }
    setAttribute(choicesBox, "aria-label", state.expected.hint || settings.text.chooseResponse);
    const signature = JSON.stringify(options);
    if (signature !== choicesSignature) {
      choicesSignature = signature;
      choicesBox.replaceChildren(
        ...options.map((option) => {
          const button = el("button", { type: "button", class: "vq-chatbot__button vq-chatbot__choice" }, option.label);
          button.addEventListener("click", () => send(option.value, option.label));
          return button;
        }),
      );
    }
    for (const button of Array.from(choicesBox.querySelectorAll("button"))) {
      button.disabled = state.busy;
    }
  }

  function renderCall(visible: boolean) {
    show(callBox, visible);
    if (!visible) {
      return;
    }
    const { text } = settings;
    setText(callHint, state.expected.hint || text.callHint);
    const signature = `${text.call}\n${JSON.stringify(state.expected.options)}`;
    if (signature !== callSignature) {
      callSignature = signature;
      callNumbers.replaceChildren(
        ...state.expected.options.map((option) =>
          el(
            "a",
            { class: "vq-chatbot__call-link", href: `tel:${option.value}` },
            text.call.replace("{number}", option.label || option.value),
          ),
        ),
      );
    }
  }

  function renderComposer(visible: boolean, expectsCall: boolean) {
    show(composer, visible);
    if (!visible) {
      return;
    }
    const { expected } = state;
    const { text } = settings;
    const asked = expectsCall ? "" : expected.hint || "";
    show(hint, asked !== "");
    setText(hint, asked);
    setAttribute(input, "aria-label", asked ? null : text.inputLabel);
    setAttribute(input, "placeholder", expectsCall ? text.callPlaceholder : text.inputPlaceholder);

    const type = htmlInputType(expected);
    if (input.type !== type) {
      input.type = type;
    }
    setAttribute(input, "min", expected.minimum ?? null);
    setAttribute(input, "max", expected.maximum ?? null);
    setAttribute(input, "step", expected.type === "Number" ? (expected.step ?? "any") : (expected.step ?? null));
    setAttribute(input, "maxlength", type === "text" ? maxMessageLength : null);
    input.disabled = state.busy || state.status !== "connected";
    syncSendButton();
  }

  function renderEnded() {
    show(endedBox, state.ended);
    if (!state.ended) {
      endedSignature = "";
      return;
    }
    const { text, supportEmail } = settings;
    const signature = state.failed ? `failed\n${text.failed}\n${text.failedSupport}\n${supportEmail ?? ""}` : `over\n${state.endedReason ?? text.ended}`;
    if (signature === endedSignature) {
      return;
    }
    endedSignature = signature;
    if (!state.failed) {
      endedText.className = "vq-chatbot__status";
      endedText.removeAttribute("role");
      endedText.replaceChildren(state.endedReason ?? text.ended);
      return;
    }
    endedText.className = "vq-chatbot__error";
    setAttribute(endedText, "role", "alert");
    endedText.replaceChildren(text.failed);
    if (supportEmail) {
      const [before = "", after = ""] = text.failedSupport.split("{email}");
      endedText.append(" ", before, el("a", { href: `mailto:${supportEmail}` }, supportEmail), after);
    }
  }

  function renderFocus(composerUsable: boolean) {
    if (!focusWanted) {
      return;
    }
    // Never take focus away from the page: only move it when it is already in the panel, or nowhere.
    const active = activeElement();
    const free = !active || active === document.body || element.contains(active);
    if (!free) {
      focusWanted = false;
      return;
    }
    if (composerUsable) {
      focusWanted = false;
      input.focus({ preventScroll: true });
    }
  }

  function render(next: ChatState) {
    state = next;
    const { text } = settings;
    const { expected, busy, ended, failed, handedOff, error, status, idleWarning } = state;
    const options = choiceOptions(expected, text);
    const expectsChoice = expected.type === "Boolean" || expected.type === "Selection";
    const expectsCall = expected.type === "PhoneCall";
    const connected = status === "connected";
    const wasAtBottom = atBottom();
    const wasTyping = activeElement() === input;

    renderMessages();

    // A chat that never got going says so once, in the ended box; the banner would only repeat it.
    const problem = error && !(ended && failed) ? error : undefined;
    show(errorBox, problem !== undefined);
    if (problem) {
      const fallback = { connect: text.errorConnect, send: text.errorSend, connection: text.errorConnection }[problem.kind];
      setText(errorBox, problem.message ?? fallback);
    }

    show(idleBox, !ended && idleWarning);
    show(reconnectingBox, !ended && status === "reconnecting");
    show(disconnectedBox, !ended && status === "disconnected");
    renderChoices(options, !ended && expectsChoice && options.length > 0);
    show(noChoicesBox, !ended && expectsChoice && options.length === 0);
    renderCall(!ended && expectsCall);
    show(workingBox, !ended && !busy && expected.type === "None" && connected);
    setText(workingBox, handedOff ? text.waiting : text.working);

    const composerVisible = !ended && !expectsChoice && expected.type !== "None";
    renderComposer(composerVisible, expectsCall);
    renderEnded();
    keepLatestInView(wasAtBottom);
    if (wasTyping && !composerVisible) {
      // The input went away under the person (answer buttons took its place, or the chat ended): hold
      // focus on the panel, so Tab reaches what replaced it and Escape still closes the chat, and give
      // it back to the input when that returns.
      focusWanted = true;
      element.focus({ preventScroll: true });
    }
    renderFocus(composerVisible && !input.disabled);
  }

  function configure(next: PanelSettings) {
    settings = next;
    const { text } = settings;
    setText(title, settings.title);
    setAttribute(element, "role", settings.role);
    setAttribute(element, "aria-modal", settings.modal ? "true" : null);
    show(menu, settings.showMenu);
    show(closeButton, settings.closable);
    setAttribute(menuButton, "aria-label", text.options);
    setAttribute(closeButton, "aria-label", text.closeChat);
    setText(newConversationItem, text.newConversation);
    setText(idleText, text.idleWarning);
    setText(stillHereButton, text.stillHere);
    setText(reconnectingBox, text.reconnecting);
    setText(disconnectedText, text.disconnected);
    setText(reconnectButton, text.reconnect);
    setText(noChoicesBox, text.noChoices);
    setText(sendButton, text.send);
    setText(restartButton, text.newConversation);
    // Anything whose words are baked into its signature is rebuilt.
    choicesSignature = "";
    callSignature = "";
    endedSignature = "";
    render(state);
  }

  configure(initial);

  return {
    element,
    render,
    configure,
    focus() {
      focusWanted = true;
      element.focus({ preventScroll: true });
      render(state);
    },
    destroy() {
      setMenu(false);
      element.remove();
    },
  };
}

function choiceOptions(expected: ChatExpectedInput, text: ChatbotText): ChatOption[] {
  if (expected.options.length > 0) {
    return expected.options;
  }
  return expected.type === "Boolean"
    ? [
        { value: "yes", label: text.yes },
        { value: "no", label: text.no },
      ]
    : [];
}

function htmlInputType(expected: ChatExpectedInput): string {
  switch (expected.type) {
    case "Number":
      return "number";
    case "Date":
      return "date";
    case "Time":
      return "time";
    case "Email":
      return "email";
    case "PhoneNumber":
      return "tel";
    default:
      return "text";
  }
}
