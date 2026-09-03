import { and, eq, inArray } from "drizzle-orm";
import { CLAIM_EVIDENCE_VERSION } from "@/lib/constants/verification";
import { ClaimVerdictSource } from "@/lib/enums/claims";
import { selectFixtureSpread } from "@/lib/helpers/bakeoff/select-fixture-spread";
import { toClaimType } from "@/lib/helpers/claims/to-claim-type";
import { toClaimVerdict } from "@/lib/helpers/claims/to-claim-verdict";
import { readClaimEvidenceBundleDefect } from "@/lib/helpers/verification/read-claim-evidence-bundle-defect";
import type { ExportedClaimEvidence } from "@/lib/types/bakeoff";
import { dbRead } from "@/server/db/client";
import { claimEvidence, profileClaim } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExportClaimEvidenceFixturesInput = {
  limit: number;
  /** Claim ids already labelled, so a second pass drafts new rows rather than these. */
  excludedClaimIds: string[];
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Two queries rather than one windowed select. evidence_snapshot is tens of
// kilobytes a row, so choosing the spread over the whole table and then fetching
// only the chosen bundles is the difference between megabytes and gigabytes.
/**
 * Read real adjudications to be drafted as fixtures, spread across verdicts,
 * claim types and people rather than taken from whoever was ingested first.
 */
export async function exportClaimEvidenceFixtures(
  input: ExportClaimEvidenceFixturesInput,
): Promise<ExportedClaimEvidence[]> {
  const candidateRows = await dbRead
    .select({
      claimEvidenceId: claimEvidence.id,
      candidateProfileId: profileClaim.candidateProfileId,
      claimType: profileClaim.claimType,
      verdict: claimEvidence.verdict,
      profileClaimId: profileClaim.id,
    })
    .from(claimEvidence)
    .innerJoin(profileClaim, eq(profileClaim.id, claimEvidence.profileClaimId))
    // Per-version unique key: a snapshot from an earlier generation is not the
    // shape ClaimEvidenceBundle describes today.
    // Rule-decided rows are not a model's answer, so grading one measures
    // nothing and would pad the set with the easiest case in the corpus.
    .where(
      and(
        eq(claimEvidence.evidenceVersion, CLAIM_EVIDENCE_VERSION),
        eq(claimEvidence.verdictSource, ClaimVerdictSource.Model),
      ),
    )
    // A total order, so the same database drafts the same rows twice.
    .orderBy(claimEvidence.id);

  const excluded = new Set(input.excludedClaimIds);
  const selectable = candidateRows.flatMap((row) => {
    const verdict = toClaimVerdict(row.verdict);
    const claimType = toClaimType(row.claimType);
    if (!verdict || !claimType || excluded.has(row.profileClaimId)) return [];
    return [{ ...row, verdict, claimType }];
  });

  const selectedIds = selectFixtureSpread({
    rows: selectable,
    limit: input.limit,
  });
  if (selectedIds.length === 0) return [];

  const rows = await dbRead
    .select({
      candidateProfileId: profileClaim.candidateProfileId,
      id: profileClaim.id,
      claimType: profileClaim.claimType,
      statement: profileClaim.statement,
      subject: profileClaim.subject,
      normalizedSubject: profileClaim.normalizedSubject,
      assertedFrom: profileClaim.assertedFrom,
      assertedUntil: profileClaim.assertedUntil,
      isCurrent: profileClaim.isCurrent,
      verdict: claimEvidence.verdict,
      evidenceSnapshot: claimEvidence.evidenceSnapshot,
    })
    .from(claimEvidence)
    .innerJoin(profileClaim, eq(profileClaim.id, claimEvidence.profileClaimId))
    .where(inArray(claimEvidence.id, selectedIds))
    .orderBy(claimEvidence.id);

  return rows.flatMap((row) => {
    const verdict = toClaimVerdict(row.verdict);
    const claimType = toClaimType(row.claimType);
    if (!verdict || !claimType) return [];

    // The column's $type<>() is a cast, not a check. Running the loader's own
    // guard here is what keeps a pre-guard snapshot from becoming a fixture, and
    // it is where stored ordinals are proved contiguous on real data.
    if (readClaimEvidenceBundleDefect(row.evidenceSnapshot) !== null) return [];

    return [
      {
        candidateProfileId: row.candidateProfileId,
        producedVerdict: verdict,
        claim: {
          id: row.id,
          claimType,
          statement: row.statement,
          subject: row.subject,
          normalizedSubject: row.normalizedSubject,
          assertedFrom: row.assertedFrom,
          assertedUntil: row.assertedUntil,
          isCurrent: row.isCurrent,
        },
        evidence: row.evidenceSnapshot,
      },
    ];
  });
}
