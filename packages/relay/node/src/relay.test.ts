// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { ChatRelay, ChatRelayError, type ChatUser } from "./index.js";

type Upstream = { status: number; json?: unknown; text?: string };
type Case = {
  name: string;
  instanceId: string | null;
  user: ChatUser;
  upstream: Upstream[];
  tokens?: number;
  bearer?: string;
  request?: unknown;
  answer?: { status: number; json: unknown };
  error?: { status?: number; says: string };
};
type Spec = {
  options: { channelId: string; clientId: string; clientSecret: string };
  relayKey: { options: { channelId: string; relayKey: string }; header: string; cases: Case[] };
  token: { path: string; form: Record<string, string>; response: Record<string, unknown> };
  path: string;
  cases: Case[];
};

const spec = JSON.parse(readFileSync(new URL("../../../../spec/relay.json", import.meta.url), "utf8")) as Spec;
const endpoint = "https://chat.example";
const authority = "https://auth.example";

/** A stand-in for Veloquix: the token endpoint, and the chat endpoint answering as scripted. */
function veloquix(upstream: Upstream[]) {
  const tokens: Array<Record<string, string>> = [];
  const sessions: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url === `${authority}${spec.token.path}`) {
      tokens.push(Object.fromEntries(new URLSearchParams(init?.body as string)));
      return Response.json(JSON.parse(JSON.stringify(spec.token.response).replace("{n}", String(tokens.length))));
    }
    sessions.push({ url, headers: init?.headers as Record<string, string>, body: JSON.parse(init?.body as string) });
    const next = upstream[sessions.length - 1];
    if (!next) {
      throw new Error(`unexpected request to ${url}`);
    }
    return new Response(next.json !== undefined ? JSON.stringify(next.json) : (next.text ?? ""), { status: next.status });
  }) as typeof globalThis.fetch;
  return { fetch, tokens, sessions };
}

const fill = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll("{endpoint}", endpoint)) as unknown;

describe("the chat relay, case by case from spec/relay.json", () => {
  for (const scenario of spec.cases) {
    it(scenario.name, async () => {
      const fake = veloquix(scenario.upstream);
      const relay = new ChatRelay({ ...spec.options, endpoint: `${endpoint}/`, authority, fetch: fake.fetch });
      const opening = relay.openSession(scenario.instanceId, scenario.user);

      if (scenario.error) {
        const failure = await opening.then(
          () => undefined,
          (reason: unknown) => reason,
        );
        expect(failure).toBeInstanceOf(ChatRelayError);
        expect((failure as ChatRelayError).message).toContain(scenario.error.says);
        expect((failure as ChatRelayError).status).toBe(scenario.error.status);
      } else {
        const answer = await opening;
        expect(answer.status).toBe(scenario.answer?.status);
        expect(answer.contentType).toBe("application/json");
        expect(JSON.parse(answer.body)).toEqual(fill(scenario.answer?.json));
      }

      expect(fake.sessions).toHaveLength(scenario.upstream.length);
      expect(fake.tokens).toHaveLength(scenario.tokens ?? (scenario.upstream.length > 0 ? 1 : 0));
      for (const token of fake.tokens) {
        expect(token).toEqual(spec.token.form);
      }
      const last = fake.sessions[fake.sessions.length - 1];
      if (last) {
        expect(last.url).toBe(`${endpoint}${spec.path.replace("{channelId}", spec.options.channelId)}`);
        expect(last.headers.Authorization).toBe(`Bearer ${scenario.bearer ?? "token-1"}`);
        expect(last.headers["Content-Type"]).toBe("application/json");
      }
      if (scenario.request) {
        expect(last?.body).toEqual(scenario.request);
      }
    });
  }
});

describe("the chat relay with a relay key, case by case from spec/relay.json", () => {
  for (const scenario of spec.relayKey.cases) {
    it(scenario.name, async () => {
      const fake = veloquix(scenario.upstream);
      const relay = new ChatRelay({ ...spec.relayKey.options, endpoint: `${endpoint}/`, authority, fetch: fake.fetch });
      const opening = relay.openSession(scenario.instanceId, scenario.user);

      if (scenario.error) {
        const failure = await opening.then(
          () => undefined,
          (reason: unknown) => reason,
        );
        expect(failure).toBeInstanceOf(ChatRelayError);
        expect((failure as ChatRelayError).message).toContain(scenario.error.says);
        expect((failure as ChatRelayError).status).toBe(scenario.error.status);
      } else {
        const answer = await opening;
        expect(answer.status).toBe(scenario.answer?.status);
        expect(JSON.parse(answer.body)).toEqual(fill(scenario.answer?.json));
      }

      expect(fake.tokens).toHaveLength(0);
      expect(fake.sessions).toHaveLength(scenario.upstream.length);
      const last = fake.sessions[fake.sessions.length - 1];
      expect(last?.url).toBe(`${endpoint}${spec.path.replace("{channelId}", spec.relayKey.options.channelId)}`);
      expect(last?.headers[spec.relayKey.header]).toBe(spec.relayKey.options.relayKey);
      expect(last?.headers.Authorization).toBeUndefined();
      if (scenario.request) {
        expect(last?.body).toEqual(scenario.request);
      }
    });
  }
});

describe("the chat relay", () => {
  const ticket = { status: 200, json: { instanceId: "2b1e6c1a-9f4d-4c8e-8a21-3d5f7b9c0e11", hubPath: "/v1/webchat/hub" } };

  it("asks for a token once and keeps it", async () => {
    const fake = veloquix([ticket, ticket, ticket]);
    const relay = new ChatRelay({ ...spec.options, endpoint, authority, fetch: fake.fetch });
    await relay.openSession(null, { id: "u-1" });
    await relay.openSession(null, { id: "u-2" });
    await relay.openSession(null, { id: "u-3" });
    expect(fake.tokens).toHaveLength(1);
    expect(fake.sessions).toHaveLength(3);
  });

  it("uses your own token when you bring one", async () => {
    const fake = veloquix([ticket]);
    const relay = new ChatRelay({ endpoint, channelId: spec.options.channelId, tokenProvider: () => "my-own-token", fetch: fake.fetch });
    await relay.openSession(null, { id: "u-1" });
    expect(fake.tokens).toHaveLength(0);
    expect(fake.sessions[0]?.headers.Authorization).toBe("Bearer my-own-token");
  });

  it("uses the relay key rather than the application when given both", async () => {
    const fake = veloquix([ticket]);
    const relay = new ChatRelay({ ...spec.options, relayKey: spec.relayKey.options.relayKey, endpoint, authority, fetch: fake.fetch });
    await relay.openSession(null, { id: "u-1" });
    expect(fake.tokens).toHaveLength(0);
    expect(fake.sessions[0]?.headers[spec.relayKey.header]).toBe(spec.relayKey.options.relayKey);
    expect(fake.sessions[0]?.headers.Authorization).toBeUndefined();
  });

  it("says so when no token is issued", async () => {
    const refusing = (async () => Response.json({ error: "invalid_client", error_description: "The client credentials are invalid." }, { status: 401 })) as typeof fetch;
    const relay = new ChatRelay({ ...spec.options, endpoint, authority, fetch: refusing });
    await expect(relay.openSession(null, { id: "u-1" })).rejects.toThrow(/would not issue a token.*client credentials are invalid/);
  });

  it("says so when Veloquix can't be reached", async () => {
    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const relay = new ChatRelay({ ...spec.options, endpoint, authority, fetch: offline });
    await expect(relay.openSession(null, { id: "u-1" })).rejects.toThrow(/could not be reached at https:\/\/auth\.example/);
  });

  it("won't be built without what it needs", () => {
    expect(() => new ChatRelay({ ...spec.options, endpoint: "" })).toThrow(/endpoint is required/);
    expect(() => new ChatRelay({ ...spec.options, endpoint, channelId: "support" })).toThrow(/not a channel id/);
    expect(() => new ChatRelay({ endpoint, channelId: spec.options.channelId })).toThrow(/^relayKey is required.*clientId and clientSecret/);
    expect(() => new ChatRelay({ endpoint, channelId: spec.options.channelId, clientId: "only-half" })).toThrow(/relayKey is required/);
  });
});
