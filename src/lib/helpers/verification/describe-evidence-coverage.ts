import type { GithubEvidenceCoverage } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Say what was searched, so "none found" is not read as "nothing exists". */
export function describeEvidenceCoverage(
  coverage: GithubEvidenceCoverage,
): string {
  const searched = `${coverage.evidenceRepositoryCount} public, non-fork ${coverage.evidenceRepositoryCount === 1 ? "repository was" : "repositories were"} searched, covering ${coverage.includedCommitCount} authored commits.`;

  // A repository whose history was never fetched holds unknown evidence, not
  // absent evidence, and the difference decides whether this verdict can move.
  const gaps = [
    coverage.commitUnsyncedRepositoryCount > 0
      ? `${coverage.commitUnsyncedRepositoryCount} of them had no commit history fetched`
      : null,
    coverage.repositoryListTruncated
      ? "the repository listing itself was truncated"
      : null,
  ].filter((gap): gap is string => gap !== null);

  if (gaps.length === 0) return searched;
  return `${searched} Coverage is incomplete: ${gaps.join(", and ")}.`;
}
