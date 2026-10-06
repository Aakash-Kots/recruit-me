import { describe, expect, test } from "vitest";
import { CaptureMetricName } from "@/lib/enums/capture";
import { describeWorkingStyle } from "@/lib/helpers/workbench/describe-working-style";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeWorkingStyle", () => {
  test("says the capture could not see when neither side has a row", () => {
    expect(describeWorkingStyle({})).toBe(
      "Couldn't see how they worked with the agent.",
    );
  });

  test("says nothing was captured when both counts are zero", () => {
    expect(
      describeWorkingStyle({
        [CaptureMetricName.PromptCount]: 0,
        [CaptureMetricName.ManualLinesChanged]: 0,
      }),
    ).toBe("No agent activity captured.");
  });

  test("reads agent-only work with its prompting cadence", () => {
    expect(
      describeWorkingStyle({
        [CaptureMetricName.PromptCount]: 4,
        [CaptureMetricName.MedianPromptGapMs]: 31_000,
        [CaptureMetricName.ManualLinesChanged]: 0,
      }),
    ).toBe(
      "Worked through the agent, steering with 4 prompts about 31.0 s apart.",
    );
  });

  test("claims neither way when hand edits went unseen", () => {
    expect(describeWorkingStyle({ [CaptureMetricName.PromptCount]: 2 })).toBe(
      "Worked with the agent, steering with 2 prompts.",
    );
  });

  test("reads a mix of hand edits and agent work", () => {
    expect(
      describeWorkingStyle({
        [CaptureMetricName.PromptCount]: 1,
        [CaptureMetricName.ManualLinesChanged]: 40,
      }),
    ).toBe("Mixed hand edits with agent work, steering with 1 prompt.");
  });

  test("reads hand-only work without prompts", () => {
    expect(
      describeWorkingStyle({
        [CaptureMetricName.PromptCount]: 0,
        [CaptureMetricName.ManualLinesChanged]: 12,
      }),
    ).toBe("Worked by hand.");
  });
});
