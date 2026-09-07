import { and, desc, eq, inArray } from "drizzle-orm";
import { ClaimVerdict } from "@/lib/enums/claims";
import { toCandidateDisplayName } from "@/lib/helpers/candidate-profile/to-candidate-display-name";
import { toClaimType } from "@/lib/helpers/claims/to-claim-type";
import type {
  ClaimVerdictCitation,
  ContradictedVerdictReview,
} from "@/lib/types/claims";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  candidateProfile,
  claimEvidence,
  githubRepository,
  profileClaim,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindContradictedVerdictsInput = {
  // Stated rather than defaulted, so a review after a rubric bump examines the
  // generation it means to rather than whichever one is currently live.
  evidenceVersion: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Every contradicted verdict in one adjudication generation, newest first. This
 * is the verdict with real cost to a real person, so it is reviewed by hand.
 */
export async function findContradictedVerdicts(
  input: FindContradictedVerdictsInput,
): Promise<ContradictedVerdictReview[]> {
  const database = input.database ?? db;

  // Uncapped and cross-candidate, unlike the dashboard read: a review queue that
  // silently truncates is a review that silently misses someone.
  const rows = await database
    .select({
      claimEvidenceId: claimEvidence.id,
      profileClaimId: profileClaim.id,
      candidateProfileId: candidateProfile.id,
      displayName: candidateProfile.displayName,
      claimType: profileClaim.claimType,
      statement: profileClaim.statement,
      subject: profileClaim.subject,
      confidence: claimEvidence.confidence,
      rationale: claimEvidence.rationale,
      adjudicatedAt: claimEvidence.adjudicatedAt,
      modelId: claimEvidence.modelId,
      providerSlug: claimEvidence.providerSlug,
      citedRepositoryIds: claimEvidence.citedRepositoryIds,
      citedCommitIds: claimEvidence.citedCommitIds,
    })
    .from(claimEvidence)
    .innerJoin(profileClaim, eq(profileClaim.id, claimEvidence.profileClaimId))
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, profileClaim.candidateProfileId),
    )
    .where(
      and(
        eq(claimEvidence.verdict, ClaimVerdict.Contradicted),
        eq(claimEvidence.evidenceVersion, input.evidenceVersion),
      ),
    )
    .orderBy(desc(claimEvidence.adjudicatedAt));

  const citedRepositoryIds = [
    ...new Set(rows.flatMap((row) => row.citedRepositoryIds)),
  ];
  const repositories =
    citedRepositoryIds.length === 0
      ? []
      : await database
          .select({
            id: githubRepository.id,
            ownerLogin: githubRepository.ownerLogin,
            name: githubRepository.name,
          })
          .from(githubRepository)
          .where(inArray(githubRepository.id, citedRepositoryIds));

  const citationById = new Map<string, ClaimVerdictCitation>(
    repositories.map((repository) => [
      repository.id,
      {
        githubRepositoryId: repository.id,
        nameWithOwner: `${repository.ownerLogin}/${repository.name}`,
      },
    ]),
  );

  return rows.flatMap((row) => {
    const claimType = toClaimType(row.claimType);
    if (!claimType) return [];

    return [
      {
        claimEvidenceId: row.claimEvidenceId,
        profileClaimId: row.profileClaimId,
        candidateProfileId: row.candidateProfileId,
        candidateName: toCandidateDisplayName(row.displayName),
        claimType,
        statement: row.statement,
        subject: row.subject,
        confidence: row.confidence,
        rationale: row.rationale,
        adjudicatedAt: row.adjudicatedAt,
        modelId: row.modelId,
        providerSlug: row.providerSlug,
        citedRepositories: row.citedRepositoryIds.flatMap((id) => {
          const citation = citationById.get(id);
          return citation ? [citation] : [];
        }),
        citedCommitCount: row.citedCommitIds.length,
      },
    ];
  });
}
