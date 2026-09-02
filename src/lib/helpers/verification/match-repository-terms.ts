import { CLAIM_EVIDENCE_MIN_TERM_LENGTH } from "@/lib/constants/verification";
import { ClaimEvidenceMatchField } from "@/lib/enums/claims";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import type { GithubEvidenceRepository } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MatchRepositoryTermsInput = {
  repository: GithubEvidenceRepository;
  terms: string[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Bidirectional substring rather than equality: a repository called `ratelimit`
// is the thing a claim about `rate limiting` means, and normalization strips the
// punctuation that would otherwise let the two meet.
/** Whether a repository token and a claim term name the same thing. */
function tokensOverlap(repositoryToken: string, term: string): boolean {
  if (repositoryToken === term) return true;
  if (
    repositoryToken.length < CLAIM_EVIDENCE_MIN_TERM_LENGTH ||
    term.length < CLAIM_EVIDENCE_MIN_TERM_LENGTH
  ) {
    return false;
  }
  return repositoryToken.includes(term) || term.includes(repositoryToken);
}

/** Which of a repository's fields contain any of the given normalized terms. */
function resolveMatchedFields(
  input: MatchRepositoryTermsInput,
): ClaimEvidenceMatchField[] {
  const { repository, terms } = input;
  const matches = (text: string): boolean =>
    normalizeSkillName(text).length > 0 &&
    terms.some((term) => normalizeSkillName(text).includes(term));

  const fields: ClaimEvidenceMatchField[] = [];
  if (terms.some((term) => tokensOverlap(normalizeSkillName(repository.name), term))) {
    fields.push(ClaimEvidenceMatchField.RepositoryName);
  }
  if (repository.description !== null && matches(repository.description)) {
    fields.push(ClaimEvidenceMatchField.RepositoryDescription);
  }
  if (repository.topics.some((topic) => matches(topic))) {
    fields.push(ClaimEvidenceMatchField.RepositoryTopic);
  }
  return fields;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Find where a repository names any of a claim's terms. Returns an empty list
 * when nothing matches, which is itself the undercutting fact a domain or
 * ownership verdict rests on.
 */
export function matchRepositoryTerms(
  input: MatchRepositoryTermsInput,
): ClaimEvidenceMatchField[] {
  if (input.terms.length === 0) return [];

  const tokenMatched = input.repository.normalizedTextTokens.some((token) =>
    input.terms.some((term) => tokensOverlap(token, term)),
  );
  const fields = resolveMatchedFields(input);

  // A token hit with no attributable field still counts: the token set is built
  // from name, description, and topics, so the match is real even when the
  // per-field check misses a compound spelling.
  if (tokenMatched && fields.length === 0) {
    return [ClaimEvidenceMatchField.RepositoryName];
  }
  return fields;
}
