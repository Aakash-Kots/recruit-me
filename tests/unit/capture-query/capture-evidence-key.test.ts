import { describe, expect, test } from "vitest";
import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import {
  parseCaptureKey,
  toCaptureKey,
} from "@/lib/helpers/capture-query/capture-evidence-key";
import { observationId } from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("capture evidence keys", () => {
  test("every kind round-trips", () => {
    const refs = [
      { kind: CaptureEvidenceKeyKind.Session, id: "session-1" },
      { kind: CaptureEvidenceKeyKind.Event, id: "turn-1" },
      { kind: CaptureEvidenceKeyKind.Change, id: "change-1" },
      { kind: CaptureEvidenceKeyKind.Media, id: "coverage-1" },
      { kind: CaptureEvidenceKeyKind.Observation, id: observationId(1) },
    ];

    expect(refs.map((ref) => parseCaptureKey(toCaptureKey(ref)))).toEqual(refs);
    expect(
      toCaptureKey({ kind: CaptureEvidenceKeyKind.Event, id: "turn-1" }),
    ).toBe("E:turn-1");
  });

  test("an observation key needs a UUID, so a retired `O:<n>.<n>` key isn't one", () => {
    expect(parseCaptureKey(`O:${observationId(7)}`)).toEqual({
      kind: CaptureEvidenceKeyKind.Observation,
      id: observationId(7),
    });
    expect(parseCaptureKey("O:3.2")).toBeNull();
  });

  test("legacy and malformed keys are null", () => {
    for (const key of ["C:abc123", "P:1", "T:1", "M:1", "E:", "x", ""]) {
      expect(parseCaptureKey(key)).toBeNull();
    }
  });
});
