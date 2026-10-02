import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { ClaudeHookEventName, HarnessTokenPurpose } from "@/lib/enums/harness";
import { shouldGateUnrecordedPrompt } from "@/lib/helpers/harness/should-gate-unrecorded-prompt";
import type { ShouldGateUnrecordedPromptInput } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECORDED_PROMPT: ShouldGateUnrecordedPromptInput = {
  hookEventName: ClaudeHookEventName.UserPromptSubmit,
  purpose: HarnessTokenPurpose.Repo,
  isScreenRecorded: true,
  status: AssessmentStatus.InProgress,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("shouldGateUnrecordedPrompt", () => {
  test("gates a committed prompt on a recorded attempt in progress", () => {
    expect(shouldGateUnrecordedPrompt(RECORDED_PROMPT)).toBe(true);
  });

  test("never gates the one-liner's push channel, whose reply is unread", () => {
    expect(
      shouldGateUnrecordedPrompt({
        ...RECORDED_PROMPT,
        purpose: HarnessTokenPurpose.Push,
      }),
    ).toBe(false);
  });

  test("never gates an attempt that isn't recorded", () => {
    expect(
      shouldGateUnrecordedPrompt({ ...RECORDED_PROMPT, isScreenRecorded: false }),
    ).toBe(false);
  });

  test("never gates once the attempt is submitted", () => {
    expect(
      shouldGateUnrecordedPrompt({
        ...RECORDED_PROMPT,
        status: AssessmentStatus.Submitted,
      }),
    ).toBe(false);
  });

  test("never gates a hook other than a prompt", () => {
    expect(
      shouldGateUnrecordedPrompt({
        ...RECORDED_PROMPT,
        hookEventName: ClaudeHookEventName.PostToolUse,
      }),
    ).toBe(false);
  });
});
