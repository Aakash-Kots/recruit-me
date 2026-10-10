import { describe, expect, test } from "vitest";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import {
  EvalIncidentEvidenceKeyKind,
  EvalIncidentKind,
  TriState,
} from "@/lib/enums/eval-incidents";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import {
  parseIncidentEvidenceKey,
  resolveIncidentEvidence,
  toIncidentKey,
  toIncidentMomentKey,
} from "@/lib/helpers/eval-incidents/eval-incident-evidence-key";
import type { StoredEvalIncident } from "@/lib/types/eval-incidents";
import { at } from "../capture-query/_capture-view-fixtures";
import { largeChangeEvidence, storedIncident } from "./_incident-fixtures";
import { observedRecording } from "./_steering-fixtures";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const WATCHED: StoredEvalIncident = storedIncident({
  key: "X3",
  start: 60,
  evidence: largeChangeEvidence(),
  recording: observedRecording({
    kind: EvalIncidentKind.LargeChange,
    reviewDepth: {
      value: ReviewDepth.Read,
      moment: { key: "M:X3:01", at: at(90).toISOString() },
    },
    ranCode: { value: TriState.No, moment: null },
  }),
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseIncidentEvidenceKey", () => {
  test("round-trips incident and moment keys", () => {
    const incidentKey = toIncidentKey(3);
    const momentKey = toIncidentMomentKey({ incidentKey, index: 1 });

    expect(momentKey).toBe("M:X3:01");
    expect(parseIncidentEvidenceKey(incidentKey)).toEqual({
      kind: EvalIncidentEvidenceKeyKind.Incident,
      incidentKey: "X3",
    });
    expect(parseIncidentEvidenceKey(momentKey)).toEqual({
      kind: EvalIncidentEvidenceKeyKind.Moment,
      incidentKey: "X3",
      index: 1,
    });
  });

  test("reads no other key, including a retired M:<uuid> capture key", () => {
    for (const key of [
      "O:2f1c9a3e-0000-4000-8000-000000000000",
      "M:2f1c9a3e-0000-4000-8000-000000000000",
      "C:abc1234",
      "X",
      "X3a",
      "M:X3",
    ]) {
      expect(parseIncidentEvidenceKey(key)).toBeNull();
    }
  });
});

describe("resolveIncidentEvidence", () => {
  test("resolves an incident and a cited moment, and leaves any other key unresolved", () => {
    expect(
      resolveIncidentEvidence({
        keys: ["X3", "M:X3:01", "M:X3:02", "X4", "C:abc1234"],
        incidents: [WATCHED],
      }),
    ).toEqual([
      {
        kind: EvalCitationKind.Incident,
        key: "X3",
        incidentKind: EvalIncidentKind.LargeChange,
        startedAt: at(60),
      },
      {
        kind: EvalCitationKind.Moment,
        key: "M:X3:01",
        incidentKey: "X3",
        incidentKind: EvalIncidentKind.LargeChange,
        at: at(90),
      },
      { kind: EvalCitationKind.Unresolved, key: "M:X3:02" },
      { kind: EvalCitationKind.Unresolved, key: "X4" },
      { kind: EvalCitationKind.Unresolved, key: "C:abc1234" },
    ]);
  });
});
