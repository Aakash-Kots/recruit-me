import { describe, expect, test } from "vitest";
import { WORKBENCH_WORKTREE_SLUG_MAX_CHARS } from "@/lib/constants/workbench";
import { slugifyWorktreeName } from "@/lib/helpers/workbench/slugify-worktree-name";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("slugifyWorktreeName", () => {
  test("lowercases and hyphenates words", () => {
    expect(slugifyWorktreeName("Fix the login bug")).toBe("fix-the-login-bug");
  });

  test("strips accents down to ASCII", () => {
    expect(slugifyWorktreeName("Café Résumé")).toBe("cafe-resume");
  });

  test("collapses runs of symbols into a single hyphen", () => {
    expect(slugifyWorktreeName("feature/#42 -- retry!!")).toBe(
      "feature-42-retry",
    );
  });

  test("trims leading and trailing hyphens", () => {
    expect(slugifyWorktreeName("  --hello--  ")).toBe("hello");
  });

  test("falls back to a default when nothing survives", () => {
    expect(slugifyWorktreeName("!!!")).toBe("worktree");
    expect(slugifyWorktreeName("")).toBe("worktree");
  });

  test("caps the slug and never ends on a hyphen", () => {
    const slug = slugifyWorktreeName("a".repeat(100));
    expect(slug.length).toBeLessThanOrEqual(WORKBENCH_WORKTREE_SLUG_MAX_CHARS);
    expect(slug.endsWith("-")).toBe(false);
  });

  test("re-trims a hyphen left dangling by the length cap", () => {
    const name = `${"word-".repeat(20)}tail`;
    const slug = slugifyWorktreeName(name);
    expect(slug.endsWith("-")).toBe(false);
    expect(slug.length).toBeLessThanOrEqual(WORKBENCH_WORKTREE_SLUG_MAX_CHARS);
  });
});
