import {
  CLAIM_EVIDENCE_MAJORITY_AUTHOR_SHARE,
  CLAIM_EVIDENCE_SOLO_AUTHOR_SHARE,
} from "@/lib/constants/verification";
import { ClaimType } from "@/lib/enums/claims";
import { extractClaimSubjectTerms } from "@/lib/helpers/verification/extract-claim-subject-terms";
import { matchRepositoryTerms } from "@/lib/helpers/verification/match-repository-terms";
import { selectClaimEvidenceCitables } from "@/lib/helpers/verification/select-claim-evidence-citables";
import { summarizeClaimEvidenceCommits } from "@/lib/helpers/verification/summarize-claim-evidence-commits";
import type {
  ClaimEvidenceAuthorshipShare,
  ClaimEvidenceGatherInput,
  ClaimEvidenceRepository,
  ClaimEvidenceSelection,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Distorted twice over: candidateCommitCount is capped by the sync limit, and
// totalCommitCount counts every author but only on the default branch. Flagged
// rather than suppressed, because a suppressed share reads as no authorship.
/** The candidate's share of a repository's history, and whether to trust it. */
function toAuthorshipShare(
  repository: ClaimEvidenceRepository,
): ClaimEvidenceAuthorshipShare {
  const share =
    repository.totalCommitCount === 0
      ? 0
      : repository.candidateCommitCount / repository.totalCommitCount;

  return {
    repositoryNumber: repository.number,
    candidateCommitCount: repository.candidateCommitCount,
    totalCommitCount: repository.totalCommitCount,
    share,
    isReliable:
      !repository.isCommitHistoryTruncated && repository.totalCommitCount > 0,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Gather what the corpus says about a claim to have owned or authored something.
 * Only repositories the candidate is affiliated with are visible, so this
 * answers whether a named thing exists in their corpus, not whether it exists.
 */
export function gatherOwnershipEvidence(
  input: ClaimEvidenceGatherInput,
): ClaimEvidenceSelection {
  const terms = extractClaimSubjectTerms(input.claim.subject);

  const matched = input.corpus.repositories
    .filter(
      (repository) =>
        matchRepositoryTerms({ repository, terms }).length > 0,
    )
    .sort((left, right) => {
      if (left.stargazerCount !== right.stargazerCount) {
        return right.stargazerCount - left.stargazerCount;
      }
      return left.id.localeCompare(right.id);
    });

  const matchedIds = new Set(matched.map((repository) => repository.id));
  const citables = selectClaimEvidenceCitables({
    repositories: matched,
    commits: input.corpus.commits,
    window: input.window,
  });

  const shares = citables.repositories.map(toAuthorshipShare);
  const reliable = shares.filter((entry) => entry.isReliable);

  return {
    ...citables,
    facts: {
      claimType: ClaimType.Ownership,
      matchedRepositoryNumbers: citables.repositories.map(
        (repository) => repository.number,
      ),
      ownedRepositoryCount: matched.filter(
        (repository) => repository.isOwnedByCandidate,
      ).length,
      contributedRepositoryCount: matched.filter(
        (repository) => !repository.isOwnedByCandidate,
      ).length,
      maxStargazerCount: matched.reduce(
        (highest, repository) => Math.max(highest, repository.stargazerCount),
        0,
      ),
      soloAuthoredRepositoryCount: reliable.filter(
        (entry) => entry.share >= CLAIM_EVIDENCE_SOLO_AUTHOR_SHARE,
      ).length,
      majorityAuthoredRepositoryCount: reliable.filter(
        (entry) => entry.share >= CLAIM_EVIDENCE_MAJORITY_AUTHOR_SHARE,
      ).length,
      authorshipShares: shares,
      commits: summarizeClaimEvidenceCommits({
        commits: input.corpus.commits.filter((commit) =>
          matchedIds.has(commit.githubRepositoryId),
        ),
        window: input.window,
      }),
    },
  };
}
