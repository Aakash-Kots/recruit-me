import { describe, expect, test } from "vitest";
import { groupPromptTimingBySession } from "@/lib/helpers/workbench/group-prompt-timing-by-session";
import type { PromptTimingEvent } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASE_MS = Date.parse("2026-09-12T10:00:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A timing event this many seconds after the base time. */
function at(
  agentSessionId: string | null,
  isPrompt: boolean,
  seconds: number,
): PromptTimingEvent {
  return {
    agentSessionId,
    isPrompt,
    occurredAt: new Date(BASE_MS + seconds * 1000),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("groupPromptTimingBySession", () => {
  test("prompts and turn ends are kept apart, per session, in order", () => {
    const grouped = groupPromptTimingBySession([
      at("as_1", true, 0),
      at("as_2", true, 5),
      at("as_1", false, 10),
      at("as_1", true, 20),
    ]);

    expect(grouped.get("as_1")).toEqual({
      promptOccurredAts: [new Date(BASE_MS), new Date(BASE_MS + 20_000)],
      turnCompletedAts: [new Date(BASE_MS + 10_000)],
    });
    expect(grouped.get("as_2")).toEqual({
      promptOccurredAts: [new Date(BASE_MS + 5_000)],
      turnCompletedAts: [],
    });
  });

  test("an event with no agent session is dropped", () => {
    expect(groupPromptTimingBySession([at(null, true, 0)]).size).toBe(0);
  });

  test("the input is never mutated", () => {
    const events = Object.freeze([at("as_1", true, 0), at("as_1", false, 1)]);

    expect(() => groupPromptTimingBySession(events)).not.toThrow();
    expect(events).toHaveLength(2);
  });
});
