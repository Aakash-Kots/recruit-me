import { describe, expect, test } from "vitest";
import { ReasoningEvidenceKind } from "@/lib/enums/workbench";
import {
  parseReasoningEvidenceKey,
  toReasoningEvidenceKey,
} from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { ReasoningEvidenceRef } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toReasoningEvidenceKey", () => {
  test("prefixes a session event ref with E:", () => {
    expect(
      toReasoningEvidenceKey({
        kind: ReasoningEvidenceKind.SessionEvent,
        eventId: "evt_1",
      }),
    ).toBe("E:evt_1");
  });

  test("joins an agent message ref as M:<sessionId>#<ordinal>", () => {
    expect(
      toReasoningEvidenceKey({
        kind: ReasoningEvidenceKind.AgentMessage,
        agentSessionId: "sess_1",
        ordinal: 7,
      }),
    ).toBe("M:sess_1#7");
  });

  test("prefixes a commit ref with C:", () => {
    expect(
      toReasoningEvidenceKey({
        kind: ReasoningEvidenceKind.Commit,
        sha: "abc1234",
      }),
    ).toBe("C:abc1234");
  });
});

describe("parseReasoningEvidenceKey", () => {
  test("round-trips every ref kind", () => {
    const refs: ReasoningEvidenceRef[] = [
      { kind: ReasoningEvidenceKind.SessionEvent, eventId: "evt_1" },
      {
        kind: ReasoningEvidenceKind.AgentMessage,
        agentSessionId: "sess_1",
        ordinal: 0,
      },
      { kind: ReasoningEvidenceKind.Commit, sha: "abc1234" },
    ];

    for (const ref of refs) {
      expect(parseReasoningEvidenceKey(toReasoningEvidenceKey(ref))).toEqual(
        ref,
      );
    }
  });

  test("returns null for an unknown prefix", () => {
    expect(parseReasoningEvidenceKey("X:whatever")).toBeNull();
  });

  test("returns null when there is no separator", () => {
    expect(parseReasoningEvidenceKey("evt_1")).toBeNull();
  });

  test("returns null for an empty body", () => {
    expect(parseReasoningEvidenceKey("E:")).toBeNull();
  });

  test("returns null when a message key has a non-numeric ordinal", () => {
    expect(parseReasoningEvidenceKey("M:sess_1#abc")).toBeNull();
  });

  test("returns null when a message key has no ordinal", () => {
    expect(parseReasoningEvidenceKey("M:sess_1")).toBeNull();
  });

  test("keeps a session id that itself contains a colon", () => {
    expect(parseReasoningEvidenceKey("M:a:b#3")).toEqual({
      kind: ReasoningEvidenceKind.AgentMessage,
      agentSessionId: "a:b",
      ordinal: 3,
    });
  });
});
