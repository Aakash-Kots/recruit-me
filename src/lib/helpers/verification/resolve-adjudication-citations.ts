import type {
  ClaimEvidenceBundle,
  ResolvedClaimCitations,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveAdjudicationCitationsInput = {
  repositoryNumbers: number[];
  commitNumbers: number[];
  evidence: ClaimEvidenceBundle;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Map the numbers a verdict cited back onto row ids. A number outside the
 * bundle's range resolves to nothing and is counted, mirroring how extraction
 * discards a claim attributed to an experience it was never shown.
 */
export function resolveAdjudicationCitations(
  input: ResolveAdjudicationCitationsInput,
): ResolvedClaimCitations {
  const repositoryIdByNumber = new Map(
    input.evidence.repositories.map((repository) => [
      repository.number,
      repository.githubRepositoryId,
    ]),
  );
  const commitIdByNumber = new Map(
    input.evidence.commits.map((commit) => [
      commit.number,
      commit.githubCommitId,
    ]),
  );

  const repositoryIds = new Set<string>();
  const commitIds = new Set<string>();
  let droppedRefCount = 0;

  // The two namespaces never cross: repository 3 and commit 3 are different
  // rows, and a model that confuses them must not silently cite the wrong one.
  for (const number of input.repositoryNumbers) {
    const id = repositoryIdByNumber.get(number);
    if (id === undefined) droppedRefCount += 1;
    else repositoryIds.add(id);
  }

  for (const number of input.commitNumbers) {
    const id = commitIdByNumber.get(number);
    if (id === undefined) droppedRefCount += 1;
    else commitIds.add(id);
  }

  return {
    repositoryIds: [...repositoryIds],
    commitIds: [...commitIds],
    droppedRefCount,
  };
}
