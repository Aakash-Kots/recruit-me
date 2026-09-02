import {
  CLAIM_ADJUDICATION_MAX_REPOSITORIES,
  CLAIM_EVIDENCE_MAX_OUT_OF_RANGE_SAMPLE_COMMITS,
  CLAIM_EVIDENCE_MAX_SAMPLE_COMMITS,
} from "@/lib/constants/verification";
import { isWithinClaimWindow } from "@/lib/helpers/verification/is-within-claim-window";
import { toClaimWindowBounds } from "@/lib/helpers/verification/to-claim-window-bounds";
import type {
  ClaimEvidenceCitables,
  ClaimEvidenceCommitRef,
  ClaimEvidenceRepository,
  ClaimEvidenceWindow,
  GithubEvidenceCommit,
  GithubEvidenceRepository,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SelectClaimEvidenceCitablesInput = {
  /** Repositories bearing on the claim, most relevant first. */
  repositories: GithubEvidenceRepository[];
  /** Every commit in the corpus; only those in the kept repositories count. */
  commits: GithubEvidenceCommit[];
  window: ClaimEvidenceWindow;
};

type RepositoryCommitSplit = {
  inRange: number;
  outOfRange: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Most recent first, with the id as tiebreak. The total order matters: a
// re-run against unchanged evidence has to produce a byte-identical snapshot,
// and authoredAt alone is not a total order.
/** Order commits so the same history always samples the same exemplars. */
function toSampleOrder(
  left: GithubEvidenceCommit,
  right: GithubEvidenceCommit,
): number {
  if (left.authoredAtMs !== right.authoredAtMs) {
    return right.authoredAtMs - left.authoredAtMs;
  }
  return left.id.localeCompare(right.id);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Number the repositories and commits a verdict may cite. Numbers rather than
 * row ids are what the model is shown, so a citation can only ever point at
 * something that was actually in the bundle.
 */
export function selectClaimEvidenceCitables(
  input: SelectClaimEvidenceCitablesInput,
): ClaimEvidenceCitables {
  const kept = input.repositories.slice(0, CLAIM_ADJUDICATION_MAX_REPOSITORIES);
  const numberByRepositoryId = new Map(
    kept.map((repository, index) => [repository.id, index + 1]),
  );

  const bounds = toClaimWindowBounds(input.window);
  const splits = new Map<string, RepositoryCommitSplit>();
  const citableCommits: GithubEvidenceCommit[] = [];

  for (const commit of input.commits) {
    if (!numberByRepositoryId.has(commit.githubRepositoryId)) continue;

    const isInRange = isWithinClaimWindow(commit.authoredAtMs, bounds);
    const split = splits.get(commit.githubRepositoryId) ?? {
      inRange: 0,
      outOfRange: 0,
    };
    splits.set(commit.githubRepositoryId, {
      inRange: split.inRange + (isInRange ? 1 : 0),
      outOfRange: split.outOfRange + (isInRange ? 0 : 1),
    });

    // Excluded commits are never offered as exemplars, so a verdict can never
    // rest on work the anti-gaming rules already discounted.
    if (commit.exclusionReason === null) citableCommits.push(commit);
  }

  const repositories: ClaimEvidenceRepository[] = kept.map(
    (repository, index) => {
      const split = splits.get(repository.id);
      return {
        number: index + 1,
        githubRepositoryId: repository.id,
        nameWithOwner: `${repository.ownerLogin}/${repository.name}`,
        description: repository.description,
        topics: repository.topics,
        primaryLanguage: repository.primaryLanguage,
        stargazerCount: repository.stargazerCount,
        isOwnedByCandidate: repository.isOwnedByCandidate,
        isArchived: repository.isArchived,
        candidateCommitCount: repository.candidateCommitCount,
        totalCommitCount: repository.totalCommitCount,
        isCommitHistorySynced: repository.isCommitHistorySynced,
        isCommitHistoryTruncated: repository.isCommitHistoryTruncated,
        commitsInRange: split?.inRange ?? 0,
        commitsOutOfRange: split?.outOfRange ?? 0,
      };
    },
  );

  const ordered = [...citableCommits].sort(toSampleOrder);
  const inRange = ordered
    .filter((commit) => isWithinClaimWindow(commit.authoredAtMs, bounds))
    .slice(0, CLAIM_EVIDENCE_MAX_SAMPLE_COMMITS);
  // The undercutting half of the sample. Without exemplars from outside the
  // claimed period the model can only ever see evidence that agrees.
  const outOfRange = ordered
    .filter((commit) => !isWithinClaimWindow(commit.authoredAtMs, bounds))
    .slice(0, CLAIM_EVIDENCE_MAX_OUT_OF_RANGE_SAMPLE_COMMITS);

  const commits: ClaimEvidenceCommitRef[] = [...inRange, ...outOfRange].map(
    (commit, index) => ({
      number: index + 1,
      githubCommitId: commit.id,
      repositoryNumber: numberByRepositoryId.get(commit.githubRepositoryId) ?? 0,
      authoredAtIso: new Date(commit.authoredAtMs).toISOString(),
      isInRange: isWithinClaimWindow(commit.authoredAtMs, bounds),
    }),
  );

  return {
    repositories,
    commits,
    omittedRepositoryCount: Math.max(
      0,
      input.repositories.length - kept.length,
    ),
  };
}
