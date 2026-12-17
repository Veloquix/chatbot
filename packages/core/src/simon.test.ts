import { afterEach, describe, expect, it, vi } from "vitest";

import type { VeloquixChatbotApi } from "./cdn.js";
import { createFakeClient } from "./testing.js";

const tick = (milliseconds = 5) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** Loads the script-tag build as `simon.js` is built: with an endpoint defined. */
async function load(endpoint: string): Promise<VeloquixChatbotApi> {
  vi.resetModules();
  delete window.VeloquixChatbot;
  vi.stubGlobal("__VQ_CHATBOT_ENDPOINT__", endpoint);
  await import("./cdn.js");
  return window.VeloquixChatbot!;
}

function connecting(seen: Array<string | undefined>) {
  return {
    channelId: "c1",
    css: false,
    persist: false,
    createClient: (options: Parameters<typeof createFakeClient>[0]) => {
      seen.push(options.endpoint);
      return createFakeClient(options);
    },
  };
}

afterEach(() => {
  window.VeloquixChatbot?.destroy();
  delete window.VeloquixChatbot;
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("a build with an endpoint built in", () => {
  it("needs only the channel ID", async () => {
    const seen: Array<string | undefined> = [];
    const api = await load("https://chat.example");
    api.init({ ...connecting(seen), open: true });
    await tick();
    expect(seen).toEqual(["https://chat.example"]);
  });

  it("leaves a chat that names its own endpoint or session route alone", async () => {
    const seen: Array<string | undefined> = [];
    const api = await load("https://chat.example");
    api.init({ ...connecting(seen), endpoint: "https://other.example", open: true });
    await tick();
    api.destroy();
    api.init({ ...connecting(seen), sessionUrl: "/chat/sessions", open: true });
    await tick();
    expect(seen).toEqual(["https://other.example", undefined]);
  });
});
