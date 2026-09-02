import { CLAIM_EVIDENCE_DOMAIN_MATCH_COMMIT_LIMIT } from "@/lib/constants/verification";
import { ClaimEvidenceMatchField, ClaimType } from "@/lib/enums/claims";
import { matchLanguagesInText } from "@/lib/helpers/chunks/match-languages-in-text";
import { extractClaimSubjectTerms } from "@/lib/helpers/verification/extract-claim-subject-terms";
import { matchRepositoryTerms } from "@/lib/helpers/verification/match-repository-terms";
import { selectClaimEvidenceCitables } from "@/lib/helpers/verification/select-claim-evidence-citables";
import { summarizeClaimEvidenceCommits } from "@/lib/helpers/verification/summarize-claim-evidence-commits";
import type {
  ClaimEvidenceGatherInput,
  ClaimEvidenceSelection,
  ClaimEvidenceTermFrequency,
  DomainCommitMatch,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildTermFrequencyInput = {
  term: string;
  matches: DomainCommitMatch[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Whole-token rather than the SQL scan's substring match: the query narrows, and
// this decides. Without it the term "harding" would tag every "sharding" commit.
/** Count how often one term is actually named, and across how much history. */
function buildTermFrequency(
  input: BuildTermFrequencyInput,
): ClaimEvidenceTermFrequency {
  const named = input.matches.filter(
    (match) => matchLanguagesInText(match.message, [input.term]).length > 0,
  );
  const timestamps = named.map((match) => match.authoredAtMs);

  return {
    term: input.term,
    commitCount: named.length,
    repositoryCount: new Set(
      named.map((match) => match.githubRepositoryId),
    ).size,
    firstAtIso:
      timestamps.length === 0
        ? null
        : new Date(
            timestamps.reduce((low, value) => Math.min(low, value)),
          ).toISOString(),
    lastAtIso:
      timestamps.length === 0
        ? null
        : new Date(
            timestamps.reduce((high, value) => Math.max(high, value)),
          ).toISOString(),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Gather what the corpus says about a claim to have worked in a problem domain.
 * The unmatched repository count is emitted deliberately: a corpus that touches
 * none of the terms is weak counter-evidence, and it has to be visible.
 */
export function gatherDomainEvidence(
  input: ClaimEvidenceGatherInput,
): ClaimEvidenceSelection {
  const terms = extractClaimSubjectTerms(input.claim.subject);

  const matchedFields = new Set<ClaimEvidenceMatchField>();
  const matched = input.corpus.repositories
    .filter((repository) => {
      const fields = matchRepositoryTerms({ repository, terms });
      for (const field of fields) matchedFields.add(field);
      return fields.length > 0;
    })
    .sort((left, right) => {
      if (left.candidateCommitCount !== right.candidateCommitCount) {
        return right.candidateCommitCount - left.candidateCommitCount;
      }
      return left.id.localeCompare(right.id);
    });

  const matchedIds = new Set(matched.map((repository) => repository.id));
  const namedInCommits = input.domainMatches.filter(
    (match) => matchLanguagesInText(match.message, terms).length > 0,
  );
  if (namedInCommits.length > 0) {
    matchedFields.add(ClaimEvidenceMatchField.CommitMessage);
  }

  const citables = selectClaimEvidenceCitables({
    repositories: matched,
    commits: input.corpus.commits,
    window: input.window,
  });

  return {
    ...citables,
    facts: {
      claimType: ClaimType.Domain,
      terms,
      matchedRepositoryNumbers: citables.repositories.map(
        (repository) => repository.number,
      ),
      matchedFields: [...matchedFields],
      unmatchedRepositoryCount:
        input.corpus.repositories.length - matched.length,
      termFrequencies: terms.map((term) =>
        buildTermFrequency({ term, matches: input.domainMatches }),
      ),
      matchedCommitCount: namedInCommits.length,
      // A full scan is indistinguishable from a capped one unless it says so,
      // and a capped scan read as absence is how a domain claim gets contradicted.
      isCommitMessageScanTruncated:
        input.domainMatches.length >= CLAIM_EVIDENCE_DOMAIN_MATCH_COMMIT_LIMIT,
      commits: summarizeClaimEvidenceCommits({
        commits: input.corpus.commits.filter((commit) =>
          matchedIds.has(commit.githubRepositoryId),
        ),
        window: input.window,
      }),
    },
  };
}
