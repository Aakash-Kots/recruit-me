import { and, eq, inArray, sql } from "drizzle-orm";
import {
  CLAIM_EVIDENCE_VERSION,
  CLAIM_VERDICT_DISPLAY_LIMIT,
} from "@/lib/constants/verification";
import { ClaimVerdict, ClaimVerifiability } from "@/lib/enums/claims";
import { toClaimType } from "@/lib/helpers/claims/to-claim-type";
import { toClaimVerdict } from "@/lib/helpers/claims/to-claim-verdict";
import type {
  ClaimVerdictCitation,
  ClaimVerdictItem,
  ClaimVerdictsView,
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

type FindClaimVerdictsInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A candidate reads their own verdicts, so the ones that need answering come
// first. Corroborated results are reassurance; a conflict is a thing to act on.
/** Display order, most actionable first. */
const VERDICT_DISPLAY_ORDER: readonly ClaimVerdict[] = [
  ClaimVerdict.Contradicted,
  ClaimVerdict.PartiallyCorroborated,
  ClaimVerdict.Corroborated,
  ClaimVerdict.Unsupported,
  ClaimVerdict.NotVerifiable,
];

const EMPTY_VERDICT_COUNTS: Record<ClaimVerdict, number> = {
  [ClaimVerdict.Corroborated]: 0,
  [ClaimVerdict.PartiallyCorroborated]: 0,
  [ClaimVerdict.Unsupported]: 0,
  [ClaimVerdict.Contradicted]: 0,
  [ClaimVerdict.NotVerifiable]: 0,
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Read a candidate's verification progress and verdicts. Returns null when no
 * claims have been extracted yet, which reads to the dashboard the same as
 * having no resume.
 */
export async function findClaimVerdicts(
  input: FindClaimVerdictsInput,
): Promise<ClaimVerdictsView | null> {
  const database = input.database ?? db;

  const [profile] = await database
    .select({ id: candidateProfile.id })
    .from(candidateProfile)
    .where(eq(candidateProfile.userId, input.userId))
    .limit(1);
  if (!profile) return null;

  const [counts, rows] = await Promise.all([
    database
      .select({
        total: sql<number>`count(*)::int`,
        notVerifiable: sql<number>`count(*) filter (where ${profileClaim.verifiability} = ${ClaimVerifiability.NotVerifiable})::int`,
      })
      .from(profileClaim)
      .where(eq(profileClaim.candidateProfileId, profile.id)),
    // Bounded by the per-run adjudication cap, so ordering in memory costs less
    // than a CASE expression over an enum would.
    database
      .select({
        profileClaimId: profileClaim.id,
        claimType: profileClaim.claimType,
        statement: profileClaim.statement,
        subject: profileClaim.subject,
        verdict: claimEvidence.verdict,
        confidence: claimEvidence.confidence,
        rationale: claimEvidence.rationale,
        adjudicatedAt: claimEvidence.adjudicatedAt,
        citedRepositoryIds: claimEvidence.citedRepositoryIds,
        citedCommitIds: claimEvidence.citedCommitIds,
      })
      .from(claimEvidence)
      .innerJoin(profileClaim, eq(profileClaim.id, claimEvidence.profileClaimId))
      .where(
        and(
          eq(profileClaim.candidateProfileId, profile.id),
          eq(claimEvidence.evidenceVersion, CLAIM_EVIDENCE_VERSION),
        ),
      ),
  ]);

  const totalClaimCount = counts[0]?.total ?? 0;
  if (totalClaimCount === 0) return null;

  const notVerifiableCount = counts[0]?.notVerifiable ?? 0;
  const verdictCounts = { ...EMPTY_VERDICT_COUNTS };
  for (const row of rows) {
    const verdict = toClaimVerdict(row.verdict);
    if (verdict) verdictCounts[verdict] += 1;
  }

  const ordered = [...rows].sort((left, right) => {
    const leftRank = VERDICT_DISPLAY_ORDER.indexOf(
      toClaimVerdict(left.verdict) ?? ClaimVerdict.NotVerifiable,
    );
    const rightRank = VERDICT_DISPLAY_ORDER.indexOf(
      toClaimVerdict(right.verdict) ?? ClaimVerdict.NotVerifiable,
    );
    if (leftRank !== rightRank) return leftRank - rightRank;
    return right.confidence - left.confidence;
  });
  const shown = ordered.slice(0, CLAIM_VERDICT_DISPLAY_LIMIT);

  const citedRepositoryIds = [
    ...new Set(shown.flatMap((row) => row.citedRepositoryIds)),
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

  const items: ClaimVerdictItem[] = shown.flatMap((row) => {
    const verdict = toClaimVerdict(row.verdict);
    const claimType = toClaimType(row.claimType);
    if (!verdict || !claimType) return [];

    return [
      {
        profileClaimId: row.profileClaimId,
        claimType,
        statement: row.statement,
        subject: row.subject,
        verdict,
        confidence: row.confidence,
        rationale: row.rationale,
        adjudicatedAt: row.adjudicatedAt,
        // A cited repository that no longer exists is dropped rather than shown
        // as a dead link: the citation trail is the point of the feature.
        citedRepositories: row.citedRepositoryIds.flatMap((id) => {
          const citation = citationById.get(id);
          return citation ? [citation] : [];
        }),
        citedCommitCount: row.citedCommitIds.length,
      },
    ];
  });

  const verifiableClaimCount = totalClaimCount - notVerifiableCount;

  return {
    totalClaimCount,
    verifiableClaimCount,
    notVerifiableCount,
    adjudicatedCount: rows.length,
    pendingCount: Math.max(0, verifiableClaimCount - rows.length),
    verdictCounts,
    items,
    hiddenCount: Math.max(0, ordered.length - items.length),
  };
}
