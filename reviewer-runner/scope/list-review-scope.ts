import { CODE_REVIEW_GIT_DIFF_FLAGS } from "@/lib/constants/code-review";
import { parseChangedLineRanges } from "@/lib/helpers/assessment-evals/parse-changed-line-ranges";
import { isIgnoredDiffPath } from "@/lib/helpers/diffs/is-ignored-diff-path";
import type { ChangedLineRange } from "@/lib/types/assessment-evals";
import { runGit } from "../git/run-git.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListReviewScopeInput = {
  repo: string;
  baselineSha: string;
};

/** The changed paths a review may judge and cite, the ones it must skip, and what changed in each. */
export type ReviewScope = {
  scopePaths: string[];
  ignoredPaths: string[];
  /** Both sides of every change not ignored, deletions included, so a diff over them keeps renames. */
  diffPaths: string[];
  changedRanges: ReadonlyMap<string, ChangedLineRange[]>;
};

type ChangedEntry = {
  isDeletion: boolean;
  /** The old path then the new one for a rename or copy; otherwise just the path. */
  paths: string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `-z` keeps paths unquoted; a rename or copy prints its status, the old path,
// then the new one, so the path a status owns is the last of its fields.
/** Every change `git diff --name-status -z` lists. */
function toChangedEntries(nameStatus: string): ChangedEntry[] {
  const fields = nameStatus.split("\0").filter((field) => field.length > 0);
  const entries: ChangedEntry[] = [];
  let index = 0;
  while (index < fields.length) {
    const status = fields[index] ?? "";
    const width = status.startsWith("R") || status.startsWith("C") ? 3 : 2;
    entries.push({
      isDeletion: status.startsWith("D"),
      paths: fields.slice(index + 1, index + width),
    });
    index += width;
  }
  return entries;
}

/** Whether a change's owning path, the last it lists, is a lockfile, generated or vendored. */
function isIgnoredEntry({ paths }: ChangedEntry): boolean {
  const ownPath = paths[paths.length - 1];
  return ownPath === undefined || isIgnoredDiffPath(ownPath);
}

/** The changed files between the baseline and HEAD, split into reviewable and ignored. */
export async function listReviewScope({
  repo,
  baselineSha,
}: ListReviewScopeInput): Promise<ReviewScope> {
  const [nameStatus, unifiedZeroDiff] = await Promise.all([
    runGit({
      args: ["diff", "--name-status", "-z", ...CODE_REVIEW_GIT_DIFF_FLAGS, baselineSha, "HEAD"],
      cwd: repo,
    }),
    runGit({ args: ["diff", "-U0", ...CODE_REVIEW_GIT_DIFF_FLAGS, baselineSha, "HEAD"], cwd: repo }),
  ]);

  const entries = toChangedEntries(nameStatus);
  const headPaths = entries.flatMap(({ isDeletion, paths }) => {
    const headPath = paths[paths.length - 1];
    return isDeletion || headPath === undefined ? [] : [headPath];
  });
  return {
    scopePaths: headPaths.filter((path) => !isIgnoredDiffPath(path)),
    ignoredPaths: headPaths.filter(isIgnoredDiffPath),
    diffPaths: entries.filter((entry) => !isIgnoredEntry(entry)).flatMap(({ paths }) => paths),
    changedRanges: parseChangedLineRanges(unifiedZeroDiff),
  };
}
