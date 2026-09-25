import { describe, expect, test } from "vitest";
import { CopilotAccessFailure } from "@/lib/enums/copilot";
import { classifyCopilotAccessFailure } from "@/lib/helpers/copilot/classify-copilot-access-failure";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("classifyCopilotAccessFailure", () => {
  test.each([
    "UNAUTHORIZED",
    "VALIDATION_ERROR",
    "ORGANIZATION_MEMBERSHIP_REQUIRED",
    "COPILOT_THREAD_NOT_FOUND",
    "COPILOT_READ_ONLY",
  ])("%s is permanent, so the socket stops retrying", (code) => {
    expect(classifyCopilotAccessFailure(code)).toBe(
      CopilotAccessFailure.Permanent,
    );
  });

  test.each(["INTERNAL_ERROR", "RATE_LIMITED", "SOMETHING_NEW", ""])(
    "%s is transient, so a bounded retry is worth it",
    (code) => {
      expect(classifyCopilotAccessFailure(code)).toBe(
        CopilotAccessFailure.Transient,
      );
    },
  );
});
