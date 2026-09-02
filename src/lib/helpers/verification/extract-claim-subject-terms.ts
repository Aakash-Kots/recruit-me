import {
  CLAIM_EVIDENCE_GENERIC_SUBJECT_TOKENS,
  CLAIM_EVIDENCE_MAX_DOMAIN_TERMS,
  CLAIM_EVIDENCE_MIN_TERM_LENGTH,
} from "@/lib/constants/verification";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Reduce a claim subject to the normalized terms repositories are matched on.
 * Order is deterministic, because the snapshot has to be reproducible.
 */
export function extractClaimSubjectTerms(subject: string): string[] {
  const tokens = subject
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9+#.]+/)
    .map((token) => normalizeSkillName(token.replace(/\.+$/, "")))
    .filter(
      (token) =>
        token.length >= CLAIM_EVIDENCE_MIN_TERM_LENGTH &&
        !CLAIM_EVIDENCE_GENERIC_SUBJECT_TOKENS.includes(token),
    );

  return [...new Set(tokens)].slice(0, CLAIM_EVIDENCE_MAX_DOMAIN_TERMS);
}
