import { describe, expect, test } from "vitest";
import { WORKBENCH_PROMPT_TEXT_MAX_CHARS } from "@/lib/constants/workbench";
import { toStoredPromptText } from "@/lib/helpers/harness/to-stored-prompt-text";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toStoredPromptText", () => {
  test("text within the cap is kept whole and not marked truncated", () => {
    expect(toStoredPromptText("fix the failing test")).toEqual({
      text: "fix the failing test",
      textTruncated: false,
    });
  });

  test("text over the cap is truncated to the cap and marked truncated", () => {
    const result = toStoredPromptText("x".repeat(WORKBENCH_PROMPT_TEXT_MAX_CHARS + 100));

    expect(result.text).toHaveLength(WORKBENCH_PROMPT_TEXT_MAX_CHARS);
    expect(result.textTruncated).toBe(true);
  });

  // The event mapper and the transcript mapper both call this, so both rows must
  // hold the byte-identical string pair-prompts-to-transcript matches on.
  test("the same input yields the identical string on every call", () => {
    const input = "  refactor the parser  ";

    expect(toStoredPromptText(input)).toEqual(toStoredPromptText(input));
  });
});
