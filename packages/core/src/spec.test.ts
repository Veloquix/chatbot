import { describe, expect, it } from "vitest";

import spec from "../../../spec/relay.json" with { type: "json" };
import { ChatSessionError, openSession } from "./client.js";

/**
 * spec/relay.json is what the relays in every language are tested against. These tests hold the browser's
 * half of the contract to the same file, so the widget and its relays can't drift apart unnoticed.
 */
describe("the widget and its relays", () => {
  it("agree on what the widget asks a relay", async () => {
    let asked: unknown;
    const capture = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      asked = JSON.parse(init?.body as string);
      return Response.json({ instanceId: "2b1e6c1a-9f4d-4c8e-8a21-3d5f7b9c0e11", hubUrl: "https://chat.example/v1/webchat/hub" });
    }) as typeof fetch;

    await openSession({ channelId: spec.options.channelId, sessionUrl: "/chat/sessions", fetch: capture }, undefined);

    expect(asked).toEqual(spec.widgetRequest);
  });

  it("agree on what a relay answers: the widget takes every answer in the spec the way it was meant", async () => {
    const endpoint = "https://chat.example";
    for (const scenario of spec.cases) {
      if (!("answer" in scenario) || !scenario.answer) {
        continue;
      }
      const { status } = scenario.answer;
      const body = JSON.stringify(scenario.answer.json).split("{endpoint}").join(endpoint);
      const answering = (async () => new Response(body, { status })) as typeof fetch;
      // No endpoint is given to the widget: the relay's answer is all it has to find the hub with.
      const opening = openSession({ channelId: spec.options.channelId, sessionUrl: "/chat/sessions", fetch: answering }, scenario.instanceId ?? undefined);

      if (status === 200) {
        await expect(opening, scenario.name).resolves.toMatchObject({
          channelId: spec.options.channelId,
          hubUrl: `${endpoint}${spec.hubPath}`,
          reconnected: (scenario.answer.json as { reconnected?: boolean }).reconnected,
        });
      } else {
        const failure = await opening.then(
          () => undefined,
          (reason: unknown) => reason,
        );
        expect(failure, scenario.name).toBeInstanceOf(ChatSessionError);
        expect(failure, scenario.name).toMatchObject({
          over: status === 400,
          unknown: status === 404,
          reason: (scenario.answer.json as { reason?: string }).reason,
        });
      }
    }
  });
});
