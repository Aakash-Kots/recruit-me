import { CLAIM_EVIDENCE_VERSION } from "@/lib/constants/verification";
import { ClaimType } from "@/lib/enums/claims";
import { ClaimNotVerifiableError } from "@/lib/errors/claims";
import { gatherDomainEvidence } from "@/lib/helpers/verification/gather-domain-evidence";
import { gatherOwnershipEvidence } from "@/lib/helpers/verification/gather-ownership-evidence";
import { gatherRoleSeniorityEvidence } from "@/lib/helpers/verification/gather-role-seniority-evidence";
import { gatherTechnologyEvidence } from "@/lib/helpers/verification/gather-technology-evidence";
import { resolveClaimEvidenceWindow } from "@/lib/helpers/verification/resolve-claim-evidence-window";
import type {
  ClaimEvidenceBundleDraft,
  ClaimEvidenceGatherInput,
  ClaimEvidenceSelection,
  DomainCommitMatch,
  GithubEvidenceCorpus,
  VerifiableClaim,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GatherClaimEvidenceInput = {
  claim: VerifiableClaim;
  corpus: GithubEvidenceCorpus;
  domainMatches: DomainCommitMatch[];
  gatheredAt: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Exhaustive with no default, so adding an evidence-bearing claim type is a type
// error rather than a claim that silently stops being checked.
/** Route one claim to the gatherer for its type. */
function selectEvidence(
  input: ClaimEvidenceGatherInput,
): ClaimEvidenceSelection {
  switch (input.claim.claimType) {
    case ClaimType.Technology:
      return gatherTechnologyEvidence(input);
    case ClaimType.Ownership:
      return gatherOwnershipEvidence(input);
    case ClaimType.Domain:
      return gatherDomainEvidence(input);
    case ClaimType.RoleSeniority:
      return gatherRoleSeniorityEvidence(input);
    case ClaimType.Scale:
    case ClaimType.Outcome:
      throw new ClaimNotVerifiableError(
        `Claim ${input.claim.id} is ${input.claim.claimType} and has no gatherer`,
      );
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Build the evidence bundle for one claim. Commit message text is attached by
 * the caller, because the corpus deliberately carries none.
 */
export function gatherClaimEvidence(
  input: GatherClaimEvidenceInput,
): ClaimEvidenceBundleDraft {
  const window = resolveClaimEvidenceWindow({
    claim: input.claim,
    gatheredAt: input.gatheredAt,
  });
  const selection = selectEvidence({
    claim: input.claim,
    corpus: input.corpus,
    window,
    domainMatches: input.domainMatches,
  });

  return {
    profileClaimId: input.claim.id,
    statement: input.claim.statement,
    subject: input.claim.subject,
    normalizedSubject: input.claim.normalizedSubject,
    window,
    coverage: input.corpus.coverage,
    repositories: selection.repositories,
    commits: selection.commits,
    omittedRepositoryCount: selection.omittedRepositoryCount,
    facts: selection.facts,
    evidenceVersion: CLAIM_EVIDENCE_VERSION,
    gatheredAtIso: input.gatheredAt.toISOString(),
  };
}
