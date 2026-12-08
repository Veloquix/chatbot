import { describe, expect, it } from "vitest";

import { applyTheme, themeKeys, themeProperty, themeVariables } from "./theme.js";
import css from "./chatbot.css?raw";

describe("theme", () => {
  it("names a custom property after each key", () => {
    expect(themeProperty("accent")).toBe("--vq-chatbot-accent");
    expect(themeProperty("headerBackground")).toBe("--vq-chatbot-header-background");
    expect(themeProperty("zIndex")).toBe("--vq-chatbot-z-index");
  });

  it("writes numbers as pixels, except where a number is just a number", () => {
    expect(themeVariables({ accent: "#0f766e", radius: 16, width: "24rem", zIndex: 50 })).toEqual({
      "--vq-chatbot-accent": "#0f766e",
      "--vq-chatbot-radius": "16px",
      "--vq-chatbot-width": "24rem",
      "--vq-chatbot-z-index": "50",
    });
  });

  it("lays the dark values over the rest only in the dark scheme", () => {
    const theme = { background: "#fff", accent: "#00f", dark: { background: "#000" } };
    expect(themeVariables(theme)["--vq-chatbot-background"]).toBe("#fff");
    expect(themeVariables(theme, true)).toEqual({ "--vq-chatbot-background": "#000", "--vq-chatbot-accent": "#00f" });
  });

  it("leaves out what it doesn't know and what isn't a value", () => {
    const loose = { accent: "  ", radius: Number.NaN, nonsense: "red", text: null } as unknown as Parameters<typeof themeVariables>[0];
    expect(themeVariables(loose)).toEqual({});
    expect(themeVariables(undefined)).toEqual({});
  });

  it("sets the properties on an element and clears the ones a later theme drops", () => {
    const element = document.createElement("div");
    applyTheme(element, { accent: "#0f766e", radius: 8 });
    expect(element.style.getPropertyValue("--vq-chatbot-accent")).toBe("#0f766e");
    expect(element.style.getPropertyValue("--vq-chatbot-radius")).toBe("8px");
    applyTheme(element, { radius: 4 });
    expect(element.style.getPropertyValue("--vq-chatbot-accent")).toBe("");
    expect(element.style.getPropertyValue("--vq-chatbot-radius")).toBe("4px");
  });

  it("has a custom property in the stylesheet for every key, and no others", () => {
    const used = new Set(Array.from(css.matchAll(/var\((--vq-chatbot-[a-z-]+)/g), (match) => match[1]));
    expect([...used].sort()).toEqual(themeKeys.map(themeProperty).sort());
  });
});
