import { and, eq, inArray } from "drizzle-orm";
import { SEARCH_CLAIM_RELEVANCE_MIN_SCORE } from "@/lib/constants/search";
import { CLAIM_EVIDENCE_VERSION } from "@/lib/constants/verification";
import { LlmCallStage } from "@/lib/enums/ai";
import { VoyageRequestError } from "@/lib/errors/ai";
import { toClaimType } from "@/lib/helpers/claims/to-claim-type";
import { toClaimVerdict } from "@/lib/helpers/claims/to-claim-verdict";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import type { SearchIntent } from "@/lib/schemas";
import type { ClaimRelevance, SearchClaimVerdict } from "@/lib/types/search";
import { rerankDocuments } from "@/server/ai/voyage";
import { dbRead } from "@/server/db/client";
import { claimEvidence, profileClaim } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadClaimVerdictsInput = {
  candidateProfileIds: string[];
  intent: SearchIntent;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The exact half of relevance matching. profile_claim.normalized_subject and
// intent.languages both come from normalizeSkillName, so this join key is sound
// rather than a hopeful string comparison.
/** Claims whose subject the recruiter named outright. */
function selectBySubject(
  verdicts: SearchClaimVerdict[],
  intent: SearchIntent,
): SearchClaimVerdict[] {
  const subjects = new Set([
    ...intent.languages,
    ...intent.semanticQuery
      .split(/[^a-zA-Z0-9+#]+/)
      .map(normalizeSkillName)
      .filter((token) => token.length > 0),
  ]);

  return verdicts.filter((verdict) => subjects.has(verdict.normalizedSubject));
}

// One call per assertion rather than one call over all of them joined: a
// cross-encoder given a blended query returns one blended score, so a claim
// answering exactly one of three assertions would score mid-range and be cut.
// No top_k either, or one candidate's five matching claims eat the budget and
// another candidate's single relevant claim is dropped.
/** Claims a reranker judged relevant to any of the recruiter's assertions. */
async function selectByRerank(
  verdicts: SearchClaimVerdict[],
  claimsToVerify: string[],
): Promise<SearchClaimVerdict[]> {
  const statements = verdicts.map((verdict) => verdict.statement);

  const rankedPerAssertion = await Promise.all(
    claimsToVerify.map((assertion) =>
      rerankDocuments({
        query: assertion,
        documents: statements,
        stage: LlmCallStage.ClaimRerank,
      }),
    ),
  );

  const relevantIndices = new Set(
    rankedPerAssertion
      .flat()
      .filter((document) => document.score >= SEARCH_CLAIM_RELEVANCE_MIN_SCORE)
      .map((document) => document.index),
  );

  return verdicts.filter((_, index) => relevantIndices.has(index));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Read the verdicts already adjudicated for these people and keep the ones this
 * query is asking about. No model judges anything here — the expensive reasoning
 * happened at ingestion, and this is the join that finally spends it.
 */
export async function loadClaimVerdicts(
  input: LoadClaimVerdictsInput,
): Promise<ClaimRelevance> {
  if (input.candidateProfileIds.length === 0) {
    return { verdicts: [], isRerankMatched: false };
  }

  const rows = await dbRead
    .select({
      profileClaimId: profileClaim.id,
      candidateProfileId: profileClaim.candidateProfileId,
      claimType: profileClaim.claimType,
      statement: profileClaim.statement,
      subject: profileClaim.subject,
      normalizedSubject: profileClaim.normalizedSubject,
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
        inArray(profileClaim.candidateProfileId, input.candidateProfileIds),
        // Per-version unique key, so an unfiltered read would return both
        // generations side by side after a bump.
        eq(claimEvidence.evidenceVersion, CLAIM_EVIDENCE_VERSION),
      ),
    );

  // Narrowed at the boundary so the scorer indexes VERDICT_WEIGHTS with an enum
  // rather than whatever string the column happened to hold.
  const verdicts: SearchClaimVerdict[] = rows.flatMap((row) => {
    const verdict = toClaimVerdict(row.verdict);
    const claimType = toClaimType(row.claimType);
    if (!verdict || !claimType) return [];
    return [{ ...row, verdict, claimType }];
  });

  const bySubject = selectBySubject(verdicts, input.intent);
  if (input.intent.claimsToVerify.length === 0 || verdicts.length === 0) {
    return { verdicts: bySubject, isRerankMatched: false };
  }

  try {
    const byRerank = await selectByRerank(
      verdicts,
      input.intent.claimsToVerify,
    );

    // The threshold is an absolute cut on an uncalibrated scale, so "nothing
    // matched" is as likely to be a mis-set constant as a real absence. Falling
    // back keeps the evidence term from silently vanishing from the ranking.
    if (byRerank.length === 0) {
      return { verdicts: bySubject, isRerankMatched: false };
    }

    const relevantIds = new Set(
      [...bySubject, ...byRerank].map((verdict) => verdict.profileClaimId),
    );
    return {
      verdicts: verdicts.filter((verdict) =>
        relevantIds.has(verdict.profileClaimId),
      ),
      isRerankMatched: true,
    };
  } catch (error) {
    if (!(error instanceof VoyageRequestError)) throw error;

    console.warn(
      `[search] Claim relevance rerank unavailable, matching on subject only: ${error.message}`,
    );
    return { verdicts: bySubject, isRerankMatched: false };
  }
}
