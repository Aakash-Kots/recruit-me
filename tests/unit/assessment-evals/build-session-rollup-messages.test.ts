import { describe, expect, test } from "vitest";
import { buildSessionRollupMessages } from "@/lib/helpers/assessment-evals/build-session-rollup-messages";
import type { AiCollaborationDigest } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** A window digest with one ask and one check, each citing its keys. */
function digestOf(askKeys: string[], checkKeys: string[]): AiCollaborationDigest {
  return {
    goal: "Add the queue.",
    asks: [{ text: "Asked for [E:evt_hidden] a queue.", citations: askKeys }],
    checks: [{ text: "Ran the tests.", citations: checkKeys }],
    overrides: [],
    failures: [],
    injectionNotes: [],
  };
}

const WINDOW_DIGESTS = [digestOf(["E:evt_1"], ["M:ses_1#3"]), digestOf(["E:evt_7"], [])];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildSessionRollupMessages", () => {
  test("shows only the keys the part digests cite, never one inside item text", () => {
    const { shownKeys } = buildSessionRollupMessages({
      windowDigests: WINDOW_DIGESTS,
      missingWindowCount: 0,
      retry: null,
    });

    expect(shownKeys).toEqual(new Set(["E:evt_1", "M:ses_1#3", "E:evt_7"]));
  });

  test("renders each part in order with its cited items", () => {
    const { messages } = buildSessionRollupMessages({
      windowDigests: WINDOW_DIGESTS,
      missingWindowCount: 0,
      retry: null,
    });
    const user = String(messages[1]?.content);

    expect(user).toContain("<part number=1>");
    expect(user).toContain('- "Ran the tests." [M:ses_1#3]');
    expect(user.indexOf("[E:evt_1]")).toBeLessThan(user.indexOf("<part number=2>"));
    expect(user).not.toContain("have no digest");
  });

  test("notes the parts that have no digest", () => {
    const { messages } = buildSessionRollupMessages({
      windowDigests: WINDOW_DIGESTS,
      missingWindowCount: 2,
      retry: null,
    });

    expect(messages[1]?.content).toContain("2 part(s) of this session have no digest");
  });
});
