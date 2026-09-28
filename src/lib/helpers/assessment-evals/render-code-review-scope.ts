import { CODE_REVIEW_MAX_SCOPE_PATHS } from "@/lib/constants/code-review";
import type { RenderCodeReviewScopeInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A huge generated change could otherwise fill the context before the agent
// reads a single file, so the tail of each list is only counted.
/** One named list of paths, capped with a count of the rest. */
function renderPathList(tag: string, paths: readonly string[]): string[] {
  const hiddenCount = paths.length - CODE_REVIEW_MAX_SCOPE_PATHS;
  return [
    `<${tag}>`,
    ...(paths.length === 0 ? ["none"] : paths.slice(0, CODE_REVIEW_MAX_SCOPE_PATHS)),
    ...(hiddenCount > 0 ? [`…and ${hiddenCount} more`] : []),
    `</${tag}>`,
  ];
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The scope block appended to the agent's opening turn once the changed paths are known. */
export function renderCodeReviewScope({
  scopePaths,
  ignoredPaths,
  quarantinedPaths,
}: RenderCodeReviewScopeInput): string {
  const movedFiles =
    quarantinedPaths.length === 0
      ? []
      : [
          "",
          "These files were moved out of the working tree before you started: agent config that could otherwise configure you, and symlinks. What the candidate changed in them is in the diff, and the reviewable ones are still citable.",
          ...renderPathList("moved-files", quarantinedPaths),
        ];

  return [
    "These changed files are yours to review and cite.",
    ...renderPathList("reviewable-files", scopePaths),
    "",
    "These changed files are lockfiles, generated or vendored. Do not judge or cite them.",
    ...renderPathList("ignored-files", ignoredPaths),
    ...movedFiles,
  ].join("\n");
}
