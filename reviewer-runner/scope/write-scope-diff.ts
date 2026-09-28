import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  CODE_REVIEW_GIT_DIFF_FLAGS,
  CODE_REVIEW_SCOPE_DIFF_PATH,
} from "@/lib/constants/code-review";
import { runGit } from "../git/run-git.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WriteScopeDiffInput = {
  repo: string;
  baselineSha: string;
  /** The scope's diff paths; a rename split across batches shows as a delete and an add. */
  diffPaths: readonly string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Keeps each git command line well under the kernel's argument limit.
const PATHS_PER_DIFF = 500;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The agent has no shell, so this file is how it sees what changed. Lockfiles and
// generated files are left out, so they can't bury the code under review.
/** Write the diff of every change not ignored, baseline to HEAD, into the repo's `.git`. */
export async function writeScopeDiff({
  repo,
  baselineSha,
  diffPaths,
}: WriteScopeDiffInput): Promise<void> {
  const batches = Array.from(
    { length: Math.ceil(diffPaths.length / PATHS_PER_DIFF) },
    (_, index) => diffPaths.slice(index * PATHS_PER_DIFF, (index + 1) * PATHS_PER_DIFF),
  );
  const diffs = await Promise.all(
    batches.map((paths) =>
      runGit({
        args: [
          "diff",
          ...CODE_REVIEW_GIT_DIFF_FLAGS,
          baselineSha,
          "HEAD",
          "--",
          ...paths.map((path) => `:(literal)${path}`),
        ],
        cwd: repo,
      }),
    ),
  );
  await writeFile(join(repo, CODE_REVIEW_SCOPE_DIFF_PATH), diffs.join(""));
}
