/**
 * The few DOM helpers the widget is built from. Everything is created element by element and text is always
 * set as text, never parsed as HTML, so nothing the bot, an agent or a visitor says can turn into markup,
 * and pages that enforce Trusted Types have nothing to object to.
 */

export type Attributes = Record<string, string | number | boolean | null | undefined>;
export type Child = Node | string | null | undefined | false;

export function setAttribute(element: Element, name: string, value: Attributes[string]): void {
  if (value === null || value === undefined || value === false) {
    element.removeAttribute(name);
  } else {
    element.setAttribute(name, value === true ? "" : String(value));
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Attributes = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    setAttribute(element, name, value);
  }
  for (const child of children) {
    if (child !== null && child !== undefined && child !== false) {
      element.append(child);
    }
  }
  return element;
}

/** Shows or hides with the `hidden` attribute, which the stylesheet honours on everything in the widget. */
export function show(element: HTMLElement, visible: boolean): void {
  if (element.hidden === visible) {
    element.hidden = !visible;
  }
}

/** Sets text only when it differs, so screen readers aren't told about lines that didn't change. */
export function setText(element: Element, text: string): void {
  if (element.textContent !== text) {
    element.textContent = text;
  }
}

const svgNamespace = "http://www.w3.org/2000/svg";

type Shape = [tag: "path" | "circle", attributes: Record<string, string>];

function icon(...shapes: Shape[]): SVGSVGElement {
  const svg = document.createElementNS(svgNamespace, "svg");
  svg.setAttribute("class", "vq-chatbot__icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const [tag, attributes] of shapes) {
    const shape = document.createElementNS(svgNamespace, tag);
    for (const [name, value] of Object.entries(attributes)) {
      shape.setAttribute(name, value);
    }
    svg.append(shape);
  }
  return svg;
}

export function chatIcon(): SVGSVGElement {
  return icon([
    "path",
    {
      d: "M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z",
      fill: "currentColor",
    },
  ]);
}

export function closeIcon(): SVGSVGElement {
  return icon([
    "path",
    { d: "M6 6l12 12M18 6L6 18", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", fill: "none" },
  ]);
}

export function moreIcon(): SVGSVGElement {
  return icon(
    ["circle", { cx: "5", cy: "12", r: "2", fill: "currentColor" }],
    ["circle", { cx: "12", cy: "12", r: "2", fill: "currentColor" }],
    ["circle", { cx: "19", cy: "12", r: "2", fill: "currentColor" }],
  );
}

const focusable = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** What Tab can land on inside `container`, in order, leaving out anything hidden. */
export function focusableIn(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(focusable)).filter((element) => !element.closest("[hidden]"));
}

/** The element that has focus, looking through shadow roots, when the page has one. */
export function activeElement(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
}
