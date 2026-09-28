import type { CodeReviewCitedFiles } from "@/lib/schemas";
import type { ChangedLineRange } from "@/lib/types/assessment-evals";
import { runGit } from "../git/run-git.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadCitedFilesInput = {
  repo: string;
  paths: readonly string[];
  changedRanges: ReadonlyMap<string, ChangedLineRange[]>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Read from the commit, not the working tree, so quarantined files stay citable
// and nothing the agent did to the checkout can change what is verified.
/** Each cited path's content at HEAD and its changed lines; paths missing at HEAD are left out. */
export async function loadCitedFiles({
  repo,
  paths,
  changedRanges,
}: LoadCitedFilesInput): Promise<CodeReviewCitedFiles> {
  const loaded = await Promise.all(
    paths.map(async (path) => {
      try {
        const content = await runGit({ args: ["show", `HEAD:${path}`], cwd: repo });
        return [[path, { content, changedRanges: changedRanges.get(path) ?? [] }] as const];
      } catch {
        return [];
      }
    }),
  );
  return Object.fromEntries(loaded.flat());
}
