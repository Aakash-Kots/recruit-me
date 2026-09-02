import { ClaimType } from "@/lib/enums/claims";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import { selectClaimEvidenceCitables } from "@/lib/helpers/verification/select-claim-evidence-citables";
import { summarizeClaimEvidenceCommits } from "@/lib/helpers/verification/summarize-claim-evidence-commits";
import type {
  ClaimEvidenceGatherInput,
  ClaimEvidenceSelection,
  GithubEvidenceRepository,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Order repositories so the ones a claim most rests on survive the cap. */
function byCandidateActivity(
  left: GithubEvidenceRepository,
  right: GithubEvidenceRepository,
): number {
  if (left.candidateCommitCount !== right.candidateCommitCount) {
    return right.candidateCommitCount - left.candidateCommitCount;
  }
  return left.id.localeCompare(right.id);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Gather what the corpus says about a claim to have used a technology. Commit
 * counts are attributed by repository language measured at HEAD, never per
 * commit: no per-commit file data is ingested, so a repository that changed
 * language mid-period reports all of its history under the current one.
 */
export function gatherTechnologyEvidence(
  input: ClaimEvidenceGatherInput,
): ClaimEvidenceSelection {
  const subject = input.claim.normalizedSubject;

  const languageRepositories = input.corpus.repositories
    .filter((repository) => repository.normalizedLanguages.includes(subject))
    .sort(byCandidateActivity);

  // GitHub has no language for a framework, so a claim to Kubernetes or React
  // can only ever land here. Kept separate from the language match because it is
  // an adjacent signal, not the thing itself.
  const languageRepositoryIds = new Set(
    languageRepositories.map((repository) => repository.id),
  );
  const textualRepositories = input.corpus.repositories
    .filter(
      (repository) =>
        !languageRepositoryIds.has(repository.id) &&
        repository.normalizedTextTokens.includes(subject),
    )
    .sort(byCandidateActivity);

  const citables = selectClaimEvidenceCitables({
    repositories: [...languageRepositories, ...textualRepositories],
    commits: input.corpus.commits,
    window: input.window,
  });

  // Only the language repositories feed the commit counts. Counting a textual
  // mention's history as use of the technology would overstate the weaker signal
  // into the stronger one.
  const commits = summarizeClaimEvidenceCommits({
    commits: input.corpus.commits.filter((commit) =>
      languageRepositoryIds.has(commit.githubRepositoryId),
    ),
    window: input.window,
  });

  const matchedLanguages = languageRepositories.flatMap((repository) =>
    repository.languages.filter(
      (language) => language.normalizedLanguage === subject,
    ),
  );

  const numberByRepositoryId = new Map(
    citables.repositories.map((repository) => [
      repository.githubRepositoryId,
      repository.number,
    ]),
  );

  return {
    ...citables,
    facts: {
      claimType: ClaimType.Technology,
      matchedLanguageNames: [
        ...new Set(matchedLanguages.map((language) => language.language)),
      ],
      languageByteCount: matchedLanguages.reduce(
        (total, language) => total + language.byteCount,
        0,
      ),
      languageRepositoryCount: languageRepositories.length,
      primaryLanguageRepositoryCount: languageRepositories.filter(
        (repository) =>
          repository.primaryLanguage !== null &&
          normalizeSkillName(repository.primaryLanguage) === subject,
      ).length,
      textualMentionRepositoryNumbers: textualRepositories.flatMap(
        (repository) => {
          const number = numberByRepositoryId.get(repository.id);
          return number === undefined ? [] : [number];
        },
      ),
      commits,
    },
  };
}
