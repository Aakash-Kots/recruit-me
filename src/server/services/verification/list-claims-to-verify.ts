import {
  and,
  asc,
  eq,
  gte,
  ne,
  notExists,
  notInArray,
  type SQL,
  sql,
} from "drizzle-orm";
import { CLAIM_TYPES_NEVER_VERIFIABLE } from "@/lib/constants/claims";
import {
  CLAIM_ADJUDICATION_MAX_CLAIMS_PER_RUN,
  CLAIM_EVIDENCE_VERSION,
} from "@/lib/constants/verification";
import { ClaimVerifiability } from "@/lib/enums/claims";
import { GithubSyncStatus } from "@/lib/enums/github";
import type { VerifiableClaimSelection } from "@/lib/types/claims";
import { db, type DbOrTransaction } from "@/server/db/client";
import { claimEvidence, githubAccount, profileClaim } from "@/server/db/schema";
import {
  toVerifiableClaim,
  VERIFIABLE_CLAIM_COLUMNS,
} from "@/server/services/verification/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListClaimsToVerifyInput = {
  candidateProfileId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A verdict is stale once the claim or the evidence is newer than it. Both sides
// come from columns that already exist, so nothing has to record when a run last
// happened, and a duplicate trigger costs one query rather than 20 completions.
/** Match claims whose verdict at the current version is missing or outdated. */
function hasNoCurrentVerdict(database: DbOrTransaction): SQL {
  return notExists(
    database
      .select({ one: sql`1` })
      .from(claimEvidence)
      .where(
        and(
          eq(claimEvidence.profileClaimId, profileClaim.id),
          eq(claimEvidence.evidenceVersion, CLAIM_EVIDENCE_VERSION),
          gte(
            claimEvidence.adjudicatedAt,
            sql`greatest(${profileClaim.createdAt}, coalesce(${githubAccount.lastSyncedAt}, ${profileClaim.createdAt}))`,
          ),
        ),
      ),
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * List the claims whose verdict is missing or stale, oldest first. A resync
 * moves `lastSyncedAt` forward, so every verdict is reconsidered against the
 * evidence that just arrived and an unsupported one can become corroborated.
 */
export async function listClaimsToVerify(
  input: ListClaimsToVerifyInput,
): Promise<VerifiableClaimSelection> {
  const database = input.database ?? db;

  const isStale = and(
    eq(profileClaim.candidateProfileId, input.candidateProfileId),
    ne(profileClaim.verifiability, ClaimVerifiability.NotVerifiable),
    // Belt and braces beside the verifiability filter. Scale and outcome are
    // already clamped at extraction, and this is the one place where trusting a
    // model-assigned label would be unrecoverable.
    notInArray(profileClaim.claimType, [...CLAIM_TYPES_NEVER_VERIFIABLE]),
    hasNoCurrentVerdict(database),
  );

  const [account, notVerifiable, stale, claims] = await Promise.all([
    database
      .select({ syncStatus: githubAccount.syncStatus })
      .from(githubAccount)
      .where(eq(githubAccount.candidateProfileId, input.candidateProfileId))
      .limit(1),
    database
      .select({ count: sql<number>`count(*)::int` })
      .from(profileClaim)
      .where(
        and(
          eq(profileClaim.candidateProfileId, input.candidateProfileId),
          eq(profileClaim.verifiability, ClaimVerifiability.NotVerifiable),
        ),
      ),
    database
      .select({ count: sql<number>`count(*)::int` })
      .from(profileClaim)
      .leftJoin(
        githubAccount,
        eq(githubAccount.candidateProfileId, profileClaim.candidateProfileId),
      )
      .where(isStale),
    database
      .select(VERIFIABLE_CLAIM_COLUMNS)
      .from(profileClaim)
      .leftJoin(
        githubAccount,
        eq(githubAccount.candidateProfileId, profileClaim.candidateProfileId),
      )
      .where(isStale)
      // A Postgres enum sorts by declaration order, and claim_verifiability is
      // declared verifiable before partially_verifiable, so the most checkable
      // claims are the ones that survive the cap.
      .orderBy(
        asc(profileClaim.verifiability),
        asc(profileClaim.createdAt),
        asc(profileClaim.id),
      )
      .limit(CLAIM_ADJUDICATION_MAX_CLAIMS_PER_RUN),
  ]);

  const staleCount = stale[0]?.count ?? 0;
  const verifiable = claims.flatMap((row) => {
    const claim = toVerifiableClaim(row);
    return claim ? [claim] : [];
  });

  return {
    claims: verifiable,
    notVerifiableCount: notVerifiable[0]?.count ?? 0,
    // Reported rather than silently dropped: a truncated claim set otherwise
    // reads downstream as a candidate with less to say.
    cappedCount: Math.max(0, staleCount - verifiable.length),
    hasSyncedEvidence: account[0]?.syncStatus === GithubSyncStatus.Synced,
  };
}
