import { describe, expect, test } from "vitest";
import { EvidenceKeyRejection } from "@/lib/enums/assessment-evals";
import { verifySessionDigestCitations } from "@/lib/helpers/assessment-evals/verify-session-digest-citations";
import type { AiCollaborationDigest } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const SHOWN_PROMPT = "E:evt_prompt";
const SHOWN_REPLY = "M:ses_1#4";
const OTHER_SESSION_REPLY = "M:ses_2#1";

const SHOWN_KEYS = new Set([SHOWN_PROMPT, SHOWN_REPLY]);

/** A digest whose one ask and one check cite the given keys. */
function digestOf(askCitations: string[], checkCitations: string[]): AiCollaborationDigest {
  return {
    goal: "Add a retry queue.",
    asks: [{ text: "Asked for a queue with backoff.", citations: askCitations }],
    checks: [{ text: "Ran the tests.", citations: checkCitations }],
    overrides: [],
    failures: [],
    injectionNotes: [],
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifySessionDigestCitations", () => {
  test("keeps an item's shown keys and drops a key from another session", () => {
    const result = verifySessionDigestCitations({
      digest: digestOf([SHOWN_PROMPT, OTHER_SESSION_REPLY], [SHOWN_REPLY]),
      shownKeys: SHOWN_KEYS,
    });

    expect(result.digest.asks[0]?.citations).toEqual([SHOWN_PROMPT]);
    expect(result.rejected).toEqual([
      { key: OTHER_SESSION_REPLY, reason: EvidenceKeyRejection.NotShown },
    ]);
    expect(result).toMatchObject({ itemCount: 2, droppedItemCount: 0 });
  });

  test("drops an item left with no citation", () => {
    const result = verifySessionDigestCitations({
      digest: digestOf(["not a key"], [SHOWN_REPLY]),
      shownKeys: SHOWN_KEYS,
    });

    expect(result.digest.asks).toEqual([]);
    expect(result.digest.checks).toHaveLength(1);
    expect(result.rejected[0]?.reason).toBe(EvidenceKeyRejection.Malformed);
    expect(result).toMatchObject({ itemCount: 2, droppedItemCount: 1 });
  });
});
