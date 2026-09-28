import { describe, expect, test } from "vitest";
import { CODE_REVIEW_MAX_SCOPE_PATHS } from "@/lib/constants/code-review";
import { renderCodeReviewScope } from "@/lib/helpers/assessment-evals/render-code-review-scope";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderCodeReviewScope", () => {
  test("caps a long list and counts the rest", () => {
    const scopePaths = Array.from({ length: CODE_REVIEW_MAX_SCOPE_PATHS + 5 }, (_, index) => `src/f${index}.ts`);
    const scope = renderCodeReviewScope({ scopePaths, ignoredPaths: [], quarantinedPaths: [] });
    expect(scope).toContain(`src/f${CODE_REVIEW_MAX_SCOPE_PATHS - 1}.ts`);
    expect(scope).not.toContain(`src/f${CODE_REVIEW_MAX_SCOPE_PATHS}.ts`);
    expect(scope).toContain("…and 5 more");
  });

  test("omits the moved-config block when nothing was moved", () => {
    const scope = renderCodeReviewScope({ scopePaths: ["src/a.ts"], ignoredPaths: ["bun.lock"], quarantinedPaths: [] });
    expect(scope).toContain("<reviewable-files>\nsrc/a.ts\n</reviewable-files>");
    expect(scope).toContain("<ignored-files>\nbun.lock\n</ignored-files>");
    expect(scope).not.toContain("moved-config-files");
  });

  test("lists moved config files with how to read them", () => {
    const scope = renderCodeReviewScope({ scopePaths: [], ignoredPaths: [], quarantinedPaths: ["AGENTS.md"] });
    expect(scope).toContain("<moved-config-files>\nAGENTS.md\n</moved-config-files>");
    expect(scope).toContain("git show HEAD:<path>");
    expect(scope).toContain("<reviewable-files>\nnone\n</reviewable-files>");
  });
});
