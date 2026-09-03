import { ClaimType } from "@/lib/enums/claims";
import { attachClaimEvidenceMessages } from "@/lib/helpers/verification/attach-claim-evidence-messages";
import { buildGithubEvidenceCorpus } from "@/lib/helpers/verification/build-github-evidence-corpus";
import { extractClaimSubjectTerms } from "@/lib/helpers/verification/extract-claim-subject-terms";
import { gatherClaimEvidence as buildClaimEvidenceDraft } from "@/lib/helpers/verification/gather-claim-evidence";
import type {
  ClaimEvidenceResult,
  GithubEvidenceCorpus,
} from "@/lib/types/claims";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  findVerifiableClaim,
  loadCommitMessages,
  loadDomainCommitMatches,
  loadGithubEvidenceSource,
} from "@/server/services/verification/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GatherClaimEvidenceInput = {
  candidateProfileId: string;
  profileClaimId: string;
  /** A corpus already loaded for this candidate; loaded here when absent. */
  corpus?: GithubEvidenceCorpus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Assemble the evidence bundle for one claim, or nothing when a re-extraction
 * has already replaced it. Every fact is produced by a query: the model that
 * reads this decides nothing about what evidence exists.
 */
export async function gatherClaimEvidence(
  input: GatherClaimEvidenceInput,
): Promise<ClaimEvidenceResult | null> {
  const database = input.database ?? db;

  const claim = await findVerifiableClaim({
    candidateProfileId: input.candidateProfileId,
    profileClaimId: input.profileClaimId,
    database,
  });
  if (!claim) return null;

  // Reused across a batch of claims where the caller passes it: the underlying
  // read is up to 100K commit rows, and it is identical for every claim.
  const corpus =
    input.corpus ??
    buildGithubEvidenceCorpus(
      await loadGithubEvidenceSource({
        candidateProfileId: input.candidateProfileId,
        database,
      }),
    );

  // The one unindexable scan, and only a domain claim needs it.
  const domainMatches =
    claim.claimType === ClaimType.Domain
      ? await loadDomainCommitMatches({
          repositoryIds: corpus.repositories.map((repository) => repository.id),
          terms: extractClaimSubjectTerms(claim.subject),
          database,
        })
      : [];

  const draft = buildClaimEvidenceDraft({
    claim,
    corpus,
    domainMatches,
    gatheredAt: new Date(),
  });

  return {
    claim,
    evidence: attachClaimEvidenceMessages({
      draft,
      messagesByCommitId: await loadCommitMessages({
        commitIds: draft.commits.map((commit) => commit.githubCommitId),
        database,
      }),
    }),
  };
}
