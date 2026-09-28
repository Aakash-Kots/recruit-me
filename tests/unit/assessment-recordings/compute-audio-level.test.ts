import { describe, expect, test } from "vitest";
import { ASSESSMENT_RECORDING_MIC_LEVEL_GAIN } from "@/lib/constants/assessment-recordings";
import { computeAudioLevel } from "@/lib/helpers/assessment-recordings/compute-audio-level";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeAudioLevel", () => {
  test("no samples read as silence", () => {
    expect(computeAudioLevel([])).toBe(0);
  });

  test("silence reads as zero", () => {
    expect(computeAudioLevel(new Float32Array(1024))).toBe(0);
  });

  test("a quiet signal is its root mean square times the gain", () => {
    expect(computeAudioLevel([0.05, -0.05, 0.05, -0.05])).toBeCloseTo(
      0.05 * ASSESSMENT_RECORDING_MIC_LEVEL_GAIN,
    );
  });

  test("a loud signal is capped at one", () => {
    expect(computeAudioLevel([1, -1, 1, -1])).toBe(1);
  });
});
