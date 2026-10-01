import { NonRetriableError, RetryAfterError } from "inngest";
import { describe, expect, test } from "vitest";
import {
  GeminiFileProcessingError,
  GeminiNotConfiguredError,
  GeminiQuotaError,
} from "@/lib/errors/ai";
import { toInngestError } from "../../../workers/activities/assessment-evals/to-inngest-error";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toInngestError", () => {
  test("waits out Gemini's spent quota rather than failing the run", () => {
    expect(toInngestError(new GeminiQuotaError())).toBeInstanceOf(
      RetryAfterError,
    );
  });

  test.each([new GeminiNotConfiguredError(), new GeminiFileProcessingError()])(
    "fails fast on $code",
    (error) => {
      expect(toInngestError(error)).toBeInstanceOf(NonRetriableError);
    },
  );

  test("leaves an unknown failure to a plain retry", () => {
    const error = new Error("socket hang up");
    expect(toInngestError(error)).toBe(error);
  });
});
