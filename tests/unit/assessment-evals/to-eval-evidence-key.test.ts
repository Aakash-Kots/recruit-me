import { describe, expect, test } from "vitest";
import {
  AssessmentEvalMilestone,
  EvalEvidenceKind,
} from "@/lib/enums/assessment-evals";
import { ReasoningEvidenceKind } from "@/lib/enums/workbench";
import {
  parseEvalEvidenceKey,
  toEvalEvidenceKey,
} from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import { toReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { EvalEvidenceRef } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const COMMIT_REF: EvalEvidenceRef = {
  kind: ReasoningEvidenceKind.Commit,
  sha: "a".repeat(40),
};

const ROUND_TRIP_REFS: EvalEvidenceRef[] = [
  COMMIT_REF,
  { kind: EvalEvidenceKind.PullRequest, number: 12 },
  { kind: EvalEvidenceKind.Milestone, milestone: AssessmentEvalMilestone.Started },
  { kind: EvalEvidenceKind.RecordingMoment, windowOrdinal: 3, index: 12 },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toEvalEvidenceKey", () => {
  test.each(ROUND_TRIP_REFS)("round-trips a $kind ref", (ref) => {
    expect(parseEvalEvidenceKey(toEvalEvidenceKey(ref))).toEqual(ref);
  });

  test("spells a commit key the way the reasoning graph does", () => {
    expect(toEvalEvidenceKey(COMMIT_REF)).toBe(toReasoningEvidenceKey(COMMIT_REF));
  });

  test("spells the eval-only kinds with their own prefixes", () => {
    expect(
      toEvalEvidenceKey({ kind: EvalEvidenceKind.PullRequest, number: 3 }),
    ).toBe("P:3");
    expect(
      toEvalEvidenceKey({
        kind: EvalEvidenceKind.Milestone,
        milestone: AssessmentEvalMilestone.Due,
      }),
    ).toBe("T:due");
    expect(
      toEvalEvidenceKey({ kind: EvalEvidenceKind.RecordingMoment, windowOrdinal: 3, index: 2 }),
    ).toBe("O:3.2");
  });
});

describe("parseEvalEvidenceKey", () => {
  test("still parses the reasoning graph's session and message keys", () => {
    const eventKey = toReasoningEvidenceKey({
      kind: ReasoningEvidenceKind.SessionEvent,
      eventId: "evt_1",
    });
    const messageKey = toReasoningEvidenceKey({
      kind: ReasoningEvidenceKind.AgentMessage,
      agentSessionId: "ses_1",
      ordinal: 4,
    });

    expect(parseEvalEvidenceKey(eventKey)).not.toBeNull();
    expect(parseEvalEvidenceKey(messageKey)).not.toBeNull();
  });

  test.each([
    "T:lunch",
    "P:abc",
    "P:",
    "P:0",
    "P:07",
    "X:1",
    "C:",
    "O:0.1",
    "O:1",
    "O:1.0",
    "O:01.2",
    "O:1.2.3",
    "O:",
  ])(
    "rejects %s as malformed",
    (key) => {
      expect(parseEvalEvidenceKey(key)).toBeNull();
    },
  );
});
