import { describe, expect, test } from "vitest";
import {
  WORKBENCH_DEFAULT_SESSION_TITLE,
  WORKBENCH_SESSION_TITLE_MAX_CHARS,
} from "@/lib/constants/workbench";
import { deriveSessionTitle } from "@/lib/helpers/workbench/derive-session-title";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("deriveSessionTitle", () => {
  test("takes the first non-empty line, ignoring leading blanks", () => {
    expect(deriveSessionTitle("\n\n  Fix the flaky test  \nmore")).toBe(
      "Fix the flaky test",
    );
  });

  test("strips leading and inline markdown furniture", () => {
    expect(deriveSessionTitle("## Add a `retry` helper")).toBe(
      "Add a retry helper",
    );
    expect(deriveSessionTitle("- **Rename** the module")).toBe(
      "Rename the module",
    );
  });

  test("collapses internal whitespace to single spaces", () => {
    expect(deriveSessionTitle("Refactor   the\tparser")).toBe(
      "Refactor the parser",
    );
  });

  test("cuts on a word boundary and appends an ellipsis over the cap", () => {
    const title = deriveSessionTitle(
      "Refactor the authentication middleware to support rotating tokens",
    );
    expect(title.length).toBeLessThanOrEqual(
      WORKBENCH_SESSION_TITLE_MAX_CHARS + 1,
    );
    expect(title.endsWith("…")).toBe(true);
    expect(title).not.toContain("  ");
    expect(title.startsWith("Refactor the authentication")).toBe(true);
  });

  test("hard-slices a single word longer than the cap", () => {
    const title = deriveSessionTitle("a".repeat(120));
    expect(title).toBe(`${"a".repeat(WORKBENCH_SESSION_TITLE_MAX_CHARS)}…`);
  });

  test("falls back to the default for empty or whitespace-only prompts", () => {
    expect(deriveSessionTitle("")).toBe(WORKBENCH_DEFAULT_SESSION_TITLE);
    expect(deriveSessionTitle("   \n\t ")).toBe(WORKBENCH_DEFAULT_SESSION_TITLE);
  });

  test("falls back to the default when a line is only markdown", () => {
    expect(deriveSessionTitle("```")).toBe(WORKBENCH_DEFAULT_SESSION_TITLE);
  });
});
