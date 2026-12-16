import { describe, expect, it } from "vitest";

import { ChatSessionError, connectionMode, connectionProblem, openSession, passNeedsTab } from "./client.js";
import { memoryStorage } from "./storage.js";

const ticket = { channelId: "c1", instanceId: "i1", hubPath: "/v1/webchat/hub", reconnected: false };

type Call = { url: string; init: RequestInit };

function fetchReturning(status: number, body: unknown, calls: Call[] = []) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { "Content-Type": typeof body === "string" ? "text/plain" : "application/json" } });
  }) as typeof fetch;
}

describe("the way in", () => {
  it("is relayed with a session route and anonymous with only the endpoint", () => {
    expect(connectionMode({ channelId: "c1", endpoint: "https://chat" })).toBe("anonymous");
    expect(connectionMode({ channelId: "c1", browserToken: "wcp_x", endpoint: "https://chat" })).toBe("anonymous");
    expect(connectionMode({ channelId: "c1", sessionUrl: "/chat/sessions" })).toBe("relayed");
    expect(connectionMode({ channelId: "c1", openSession: async () => ({ instanceId: "i1" }) })).toBe("relayed");
  });

  it("lets a session route win over the endpoint", () => {
    expect(connectionMode({ channelId: "c1", endpoint: "https://chat", sessionUrl: "/chat/sessions" })).toBe("relayed");
    expect(connectionMode({ channelId: "c1", endpoint: "https://chat", browserToken: "wcp_x", sessionUrl: "/chat/sessions" })).toBe("relayed");
  });

  it("says what is missing", () => {
    expect(connectionProblem({ channelId: "" })).toMatch(/channelId/);
    expect(connectionProblem({ channelId: "c1" })).toMatch(/endpoint for a public channel.*sessionUrl/);
    expect(connectionProblem({ channelId: "c1", browserToken: "wcp_x" })).toMatch(/endpoint for a public channel/);
    expect(connectionProblem({ channelId: "c1", endpoint: "https://chat" })).toBeUndefined();
    expect(connectionProblem({ channelId: "c1", browserToken: "wcp_x", endpoint: "https://chat" })).toBeUndefined();
    expect(connectionProblem({ channelId: "c1", sessionUrl: "/chat/sessions" })).toBeUndefined();
    expect(connectionProblem({ channelId: "c1", openSession: async () => ({ instanceId: "i1" }) })).toBeUndefined();
  });

  it("refuses a relay key, which must never reach a browser", async () => {
    const options = { channelId: "c1", browserToken: "wcb_secret", endpoint: "https://chat" };
    expect(connectionProblem(options)).toMatch(/relay key/);
    expect(connectionProblem({ ...options, sessionUrl: "/chat/sessions" })).toMatch(/relay key/);
    const calls: Call[] = [];
    await expect(openSession({ ...options, fetch: fetchReturning(200, ticket, calls) }, undefined)).rejects.toThrow(/relay key/);
    expect(calls).toHaveLength(0);
  });
});

describe("opening a session", () => {
  it("asks Veloquix with no token and builds the hub address", async () => {
    const calls: Call[] = [];
    const session = await openSession(
      { channelId: "c1", endpoint: "https://chat/", fetch: fetchReturning(200, ticket, calls) },
      undefined,
    );
    expect(calls[0]?.url).toBe("https://chat/v1/webchat/c1/sessions");
    expect((calls[0]?.init.headers as Record<string, string>)["X-WebChat-Token"]).toBeUndefined();
    expect(calls[0]?.init.credentials).toBe("omit");
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ instanceId: null });
    expect(session).toEqual({ channelId: "c1", instanceId: "i1", hubUrl: "https://chat/v1/webchat/hub", reconnected: false });
  });

  it("still sends a browser token an older embed carries", async () => {
    const calls: Call[] = [];
    await openSession({ channelId: "c1", browserToken: "wcp_x", endpoint: "https://chat", fetch: fetchReturning(200, ticket, calls) }, undefined);
    expect(calls[0]?.url).toBe("https://chat/v1/webchat/c1/sessions");
    expect((calls[0]?.init.headers as Record<string, string>)["X-WebChat-Token"]).toBe("wcp_x");
  });

  it("asks your own server when both ways in are set, and keeps the browser token from it", async () => {
    const calls: Call[] = [];
    const session = await openSession(
      {
        channelId: "c1",
        endpoint: "https://chat",
        browserToken: "wcp_x",
        sessionUrl: "https://me/chat/sessions",
        fetch: fetchReturning(200, { instanceId: "i1" }, calls),
      },
      undefined,
    );
    expect(calls[0]?.url).toBe("https://me/chat/sessions");
    expect((calls[0]?.init.headers as Record<string, string>)["X-WebChat-Token"]).toBeUndefined();
    expect(session.hubUrl).toBe("https://chat/v1/webchat/hub");
  });

  it("asks your own server when relayed, with the chat to pick up and your cookie", async () => {
    const calls: Call[] = [];
    const session = await openSession(
      {
        channelId: "c1",
        sessionUrl: "https://me/chat/sessions",
        fetch: fetchReturning(200, { ...ticket, hubUrl: "https://chat/v1/webchat/hub", reconnected: true }, calls),
      },
      "i1",
    );
    expect(calls[0]?.url).toBe("https://me/chat/sessions");
    expect(calls[0]?.init.credentials).toBe("include");
    expect((calls[0]?.init.headers as Record<string, string>)["X-WebChat-Token"]).toBeUndefined();
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({ instanceId: "i1", channelId: "c1" });
    expect(session.reconnected).toBe(true);
    expect(session.hubUrl).toBe("https://chat/v1/webchat/hub");
  });

  it("takes a relayed answer passed through untouched, given the endpoint", async () => {
    const session = await openSession(
      { channelId: "c1", sessionUrl: "/chat/sessions", endpoint: "https://chat", fetch: fetchReturning(200, ticket) },
      undefined,
    );
    expect(session.hubUrl).toBe("https://chat/v1/webchat/hub");
  });

  it("can't guess the hub when a relayed answer doesn't say and no endpoint was given", async () => {
    const opening = openSession({ channelId: "c1", sessionUrl: "/chat/sessions", fetch: fetchReturning(200, ticket) }, undefined);
    await expect(opening).rejects.toThrow(/hubUrl/);
  });

  it("lets prepareRequest add a header or send the request elsewhere", async () => {
    const calls: Call[] = [];
    await openSession(
      {
        channelId: "c1",
        sessionUrl: "/chat/sessions",
        endpoint: "https://chat",
        credentials: "same-origin",
        prepareRequest: (url, init) => ({ ...init, url: `${url}?v=2`, headers: { ...(init.headers as Record<string, string>), "X-CSRF-Token": "t" } }),
        fetch: fetchReturning(200, ticket, calls),
      },
      undefined,
    );
    expect(calls[0]?.url).toBe("/chat/sessions?v=2");
    expect(calls[0]?.init.credentials).toBe("same-origin");
    expect((calls[0]?.init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("t");
    expect((calls[0]?.init as { url?: string }).url).toBeUndefined();
  });

  it("uses openSession when given instead of an address", async () => {
    const asked: Array<string | undefined> = [];
    const session = await openSession(
      {
        channelId: "c1",
        openSession: async (instanceId) => {
          asked.push(instanceId);
          return { instanceId: "i7", hubUrl: "wss://chat/hub" };
        },
      },
      "i7",
    );
    expect(asked).toEqual(["i7"]);
    expect(session).toEqual({ channelId: "c1", instanceId: "i7", hubUrl: "wss://chat/hub", reconnected: false });
  });

  it("tells a chat that is over from one that is gone", async () => {
    const anonymous = { channelId: "c1", endpoint: "https://chat" };
    const over = openSession({ ...anonymous, fetch: fetchReturning(400, { reason: "Too long." }) }, "i1");
    await expect(over).rejects.toMatchObject({ status: 400, reason: "Too long.", over: true, unknown: false, message: "Too long." });
    const gone = openSession({ ...anonymous, fetch: fetchReturning(404, "") }, "i1");
    await expect(gone).rejects.toBeInstanceOf(ChatSessionError);
    await expect(gone).rejects.toMatchObject({ unknown: true, reason: undefined });
  });

  it("keeps what a refusal said for whoever is setting it up, apart from words for the visitor", async () => {
    const refused = openSession(
      { channelId: "c1", endpoint: "https://chat", fetch: fetchReturning(403, "Origin is not allowed for this webchat.") },
      undefined,
    );
    await expect(refused).rejects.toMatchObject({ status: 403, reason: undefined, detail: "Origin is not allowed for this webchat." });
  });

  it("refuses an answer without an instance", async () => {
    const opening = openSession({ channelId: "c1", endpoint: "https://chat", fetch: fetchReturning(200, {}) }, undefined);
    await expect(opening).rejects.toThrow(/instance id/);
  });

  describe("visitor checks on a public channel", () => {
    const refused = (status: number) => new Response(JSON.stringify({ reason: "A visitor pass is needed to start this chat.", passRequired: true }), { status });
    const opened = () => new Response(JSON.stringify(ticket), { status: 200 });

    it("gets a pass when Veloquix asks for one, sends it, and keeps it", async () => {
      const storage = memoryStorage();
      const sent: Array<string | undefined> = [];
      const asked: string[] = [];
      const answers = [refused(428), opened()];
      const fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
        sent.push((init?.headers as Record<string, string>)["X-WebChat-Visitor"]);
        return answers.shift() as Response;
      }) as typeof globalThis.fetch;

      const session = await openSession(
        {
          channelId: "c1",
          endpoint: "https://chat.example",
          fetch,
          passStorage: storage,
          requestPass: async (request) => {
            asked.push(request.url);
            expect(request.expectedOrigin).toBe("https://chat.example");
            return "wcv_new";
          },
        },
        undefined,
      );

      expect(session.instanceId).toBe(ticket.instanceId);
      expect(sent).toEqual([undefined, "wcv_new"]);
      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatch(/^https:\/\/chat\.example\/v1\/webchat\/c1\/pass\?origin=/);
      expect(storage.getItem("vq-chatbot:pass:c1")).toBe("wcv_new");
    });

    it("sends the pass it kept, and replaces one that was revoked", async () => {
      const storage = memoryStorage();
      storage.setItem("vq-chatbot:pass:c1", "wcv_old");
      const sent: Array<string | undefined> = [];
      const answers = [refused(403), opened()];
      const fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
        sent.push((init?.headers as Record<string, string>)["X-WebChat-Visitor"]);
        return answers.shift() as Response;
      }) as typeof globalThis.fetch;

      await openSession(
        { channelId: "c1", endpoint: "https://chat.example", fetch, passStorage: storage, requestPass: async () => "wcv_fresh" },
        undefined,
      );

      expect(sent).toEqual(["wcv_old", "wcv_fresh"]);
      expect(storage.getItem("vq-chatbot:pass:c1")).toBe("wcv_fresh");
    });

    it("asks for a pass once, then gives up", async () => {
      let passes = 0;
      const fetch = (async () => refused(428)) as typeof globalThis.fetch;
      const opening = openSession(
        { channelId: "c1", endpoint: "https://chat.example", fetch, passStorage: memoryStorage(), requestPass: async () => `wcv_${++passes}` },
        undefined,
      );
      await expect(opening).rejects.toMatchObject({ status: 428, passRequired: true });
      expect(passes).toBe(1);
    });

    it("never asks for a pass on Relay", async () => {
      let passes = 0;
      const fetch = (async () => refused(428)) as typeof globalThis.fetch;
      const opening = openSession(
        { channelId: "c1", sessionUrl: "/chat/sessions", fetch, requestPass: async () => `wcv_${++passes}` },
        undefined,
      );
      await expect(opening).rejects.toMatchObject({ status: 428 });
      expect(passes).toBe(0);
    });

    it("opens the check in a tab only where a frame could not keep its cookie", () => {
      expect(passNeedsTab("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36")).toBe(false);
      expect(passNeedsTab("Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/26.2 Safari/605.1.15")).toBe(false);
      expect(passNeedsTab("Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15")).toBe(true);
      expect(passNeedsTab("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit/605.1.15 CriOS/140.0 Mobile/15E148 Safari/604.1")).toBe(true);
    });
  });
});
