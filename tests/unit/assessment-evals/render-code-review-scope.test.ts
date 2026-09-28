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

  test("omits the moved-files block when nothing was moved", () => {
    const scope = renderCodeReviewScope({ scopePaths: ["src/a.ts"], ignoredPaths: ["bun.lock"], quarantinedPaths: [] });
    expect(scope).toContain("<reviewable-files>\nsrc/a.ts\n</reviewable-files>");
    expect(scope).toContain("<ignored-files>\nbun.lock\n</ignored-files>");
    expect(scope).not.toContain("moved-files");
  });

  test("lists moved files and points at the diff for their content", () => {
    const scope = renderCodeReviewScope({ scopePaths: [], ignoredPaths: [], quarantinedPaths: ["AGENTS.md"] });
    expect(scope).toContain("<moved-files>\nAGENTS.md\n</moved-files>");
    expect(scope).toContain("in the diff");
    expect(scope).toContain("<reviewable-files>\nnone\n</reviewable-files>");
  });
});
