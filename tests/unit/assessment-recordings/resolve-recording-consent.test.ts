import { describe, expect, test } from "vitest";
import { ASSESSMENT_RECORDING_CONSENT_VERSION } from "@/lib/constants/assessment-recordings";
import { AssessmentRecordingConsentVersion } from "@/lib/enums/assessment-recordings";
import { resolveRecordingConsent } from "@/lib/helpers/assessment-recordings/resolve-recording-consent";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveRecordingConsent", () => {
  test("offers V2, which adds the two Gemini analysis points, to a candidate accepting today", () => {
    expect(ASSESSMENT_RECORDING_CONSENT_VERSION).toBe(AssessmentRecordingConsentVersion.V2);
    const current = resolveRecordingConsent(null);
    expect(current.version).toBe(AssessmentRecordingConsentVersion.V2);
    expect(current.points).toHaveLength(5);
    expect(current.points.slice(0, 3)).toEqual(
      resolveRecordingConsent(AssessmentRecordingConsentVersion.V1).points,
    );
  });

  test("shows a V1 candidate the three points they agreed to", () => {
    const agreed = resolveRecordingConsent(AssessmentRecordingConsentVersion.V1);
    expect(agreed.version).toBe(AssessmentRecordingConsentVersion.V1);
    expect(agreed.points).toHaveLength(3);
  });

  test("falls back to the current version for an unknown one", () => {
    expect(resolveRecordingConsent(99).version).toBe(ASSESSMENT_RECORDING_CONSENT_VERSION);
  });
});
