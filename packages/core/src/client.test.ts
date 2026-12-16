import { describe, expect, it } from "vitest";

import { ChatSessionError, connectionMode, connectionProblem, openSession } from "./client.js";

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
});
