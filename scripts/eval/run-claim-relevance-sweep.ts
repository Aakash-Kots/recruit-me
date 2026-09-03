// SEARCH_CLAIM_RELEVANCE_MIN_SCORE is an absolute cut on a scale measured
// compressed into 0.198-0.523. This asks whether a relative rule separates
// better, without a pipeline run, ground truth, or leaving Voyage's free tier.
import {
  EVAL_CLAIM_RELEVANCE_THRESHOLDS,
  EVAL_CLAIM_RELEVANCE_TOP_N,
  EVAL_RUNS_DIRECTORY,
} from "@/lib/constants/eval";
import { SEARCH_CLAIM_RELEVANCE_MIN_SCORE } from "@/lib/constants/search";
import { LlmCallStage } from "@/lib/enums/ai";
import { ClaimRelevanceRule } from "@/lib/enums/eval";
import { selectByLargestScoreGap } from "@/lib/helpers/eval/select-by-largest-score-gap";
import { summarizeScoreDistribution } from "@/lib/helpers/eval/summarize-score-distribution";
import type {
  ClaimRelevanceRuleOutcome,
  ClaimRelevanceSweepRow,
} from "@/lib/types/eval";
import { rerankDocuments } from "@/server/ai/voyage";
import { loadAllClaimVerdicts } from "@/server/services/eval/load-all-claim-verdicts";
import { loadGoldenQueries } from "./load-golden-queries";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ScoredClaim = { claimId: string; score: number };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Every rule and variant applied to one assertion's scores. */
function applyRules(scored: ScoredClaim[]): ClaimRelevanceRuleOutcome[] {
  const scores = scored.map((claim) => claim.score);
  const distribution = summarizeScoreDistribution(scores);
  const toIds = (indices: number[]): string[] =>
    indices.flatMap((index) => {
      const claim = scored[index];
      return claim === undefined ? [] : [claim.claimId];
    });

  const fixed = EVAL_CLAIM_RELEVANCE_THRESHOLDS.map((threshold) => ({
    rule: ClaimRelevanceRule.Fixed,
    variant: threshold.toFixed(2),
    selectedClaimIds: scored
      .filter((claim) => claim.score >= threshold)
      .map((claim) => claim.claimId),
  }));

  const ranked = scored
    .map((claim, index) => ({ claim, index }))
    .sort((left, right) => right.claim.score - left.claim.score);

  const topN = EVAL_CLAIM_RELEVANCE_TOP_N.map((count) => ({
    rule: ClaimRelevanceRule.TopN,
    variant: String(count),
    selectedClaimIds: toIds(
      ranked.slice(0, count).map((entry) => entry.index),
    ),
  }));

  const threshold = distribution.mean + distribution.standardDeviation;

  return [
    ...fixed,
    ...topN,
    {
      rule: ClaimRelevanceRule.LargestGap,
      variant: distribution.largestGapThreshold?.toFixed(3) ?? "not applicable",
      selectedClaimIds: toIds(selectByLargestScoreGap(scores)),
    },
    {
      rule: ClaimRelevanceRule.MeanPlusSigma,
      variant: threshold.toFixed(3),
      selectedClaimIds: scored
        .filter((claim) => claim.score >= threshold)
        .map((claim) => claim.claimId),
    },
  ].map((outcome) => ({
    ...outcome,
    // Invisible from outside: selecting nothing sends loadClaimVerdicts back to
    // subject matching, and the evidence term stops varying between candidates.
    isEmptySelection: outcome.selectedClaimIds.length === 0,
  }));
}

/** Overlap between two selections, where 1 means the rules agree completely. */
function toJaccard(left: string[], right: string[]): number {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  const union = new Set([...leftSet, ...rightSet]);
  if (union.size === 0) return 1;

  const intersection = [...leftSet].filter((id) => rightSet.has(id)).length;
  return intersection / union.size;
}

/** The variant of each rule the comparison treats as that rule's representative. */
function selectRepresentative(
  outcomes: ClaimRelevanceRuleOutcome[],
  rule: ClaimRelevanceRule,
  variant: string,
): ClaimRelevanceRuleOutcome | undefined {
  return outcomes.find(
    (outcome) => outcome.rule === rule && outcome.variant === variant,
  );
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const verdicts = await loadAllClaimVerdicts();
const goldenQueries = await loadGoldenQueries();

// Authored assertions rather than parsed ones: this sweep is about the reranker
// and the threshold, and paying for 40 completions would add a variance source
// without adding a measurement.
const assertions = goldenQueries.flatMap((goldenQuery) =>
  goldenQuery.expectedIntent.claimsToVerify.map((assertion) => ({
    assertion,
    queryId: goldenQuery.id,
  })),
);

console.log("");
console.log(
  `${verdicts.length} stored claim(s) at the live evidence version, against ${assertions.length} assertion(s) from the golden set.`,
);

if (verdicts.length === 0 || assertions.length === 0) {
  console.log("");
  console.log(
    "Nothing to sweep: the sweep needs both adjudicated claims and assertions to score them against.",
  );
  process.exit(0);
}

const statements = verdicts.map((verdict) => verdict.statement);
const rows: ClaimRelevanceSweepRow[] = [];

for (const { assertion, queryId } of assertions) {
  // One call per assertion, no top_k. A cross-encoder given a blended query
  // returns one blended score, and a top_k would truncate the very tail the
  // distribution is being measured to describe.
  const ranked = await rerankDocuments({
    query: assertion,
    documents: statements,
    stage: LlmCallStage.ClaimRerank,
  });

  const scored: ScoredClaim[] = ranked.flatMap((document) => {
    const verdict = verdicts[document.index];
    return verdict === undefined
      ? []
      : [{ claimId: verdict.profileClaimId, score: document.score }];
  });

  rows.push({
    assertion,
    queryId,
    distribution: summarizeScoreDistribution(scored.map((claim) => claim.score)),
    outcomes: applyRules(scored),
    // Filled in by a human to turn this file into precision and recall per rule.
    // Two modes, one artifact, and the day-one mode needs nobody.
    isRelevantByClaimId: null,
  });
}

const liveVariant = SEARCH_CLAIM_RELEVANCE_MIN_SCORE.toFixed(2);
const emptyAtLive = rows.filter(
  (row) =>
    selectRepresentative(row.outcomes, ClaimRelevanceRule.Fixed, liveVariant)
      ?.isEmptySelection === true,
).length;

console.log("");
console.log("  assertion                                  n    min    max   mean  gap@");
console.log("  ---------------------------------------  ---  -----  -----  -----  -----");
for (const row of rows) {
  const { distribution } = row;
  console.log(
    `  ${row.assertion.slice(0, 39).padEnd(39)}  ${String(distribution.count).padStart(3)}  ${distribution.min.toFixed(3)}  ${distribution.max.toFixed(3)}  ${distribution.mean.toFixed(3)}  ${distribution.largestGapThreshold?.toFixed(3) ?? "  —  "}`,
  );
}

console.log("");
console.log(
  `The live threshold of ${liveVariant} selects nothing for ${emptyAtLive} of ${rows.length} assertion(s). Each of those is a search whose evidence term silently fell back to subject matching.`,
);

// Where the rules agree the constant does not matter, and the open question is
// answered by "leave it alone" rather than by picking a different number.
const comparisons = [
  {
    label: `fixed@${liveVariant} vs largest gap`,
    left: ClaimRelevanceRule.Fixed,
    leftVariant: liveVariant,
    right: ClaimRelevanceRule.LargestGap,
  },
  {
    label: `fixed@${liveVariant} vs top-3`,
    left: ClaimRelevanceRule.Fixed,
    leftVariant: liveVariant,
    right: ClaimRelevanceRule.TopN,
    rightVariant: "3",
  },
] as const;

console.log("");
for (const comparison of comparisons) {
  const scores = rows.flatMap((row) => {
    const left = selectRepresentative(
      row.outcomes,
      comparison.left,
      comparison.leftVariant,
    );
    const right = row.outcomes.find(
      (outcome) =>
        outcome.rule === comparison.right &&
        ("rightVariant" in comparison
          ? outcome.variant === comparison.rightVariant
          : true),
    );
    return left === undefined || right === undefined
      ? []
      : [toJaccard(left.selectedClaimIds, right.selectedClaimIds)];
  });

  const mean =
    scores.length === 0
      ? null
      : scores.reduce((total, score) => total + score, 0) / scores.length;

  console.log(
    `  mean Jaccard, ${comparison.label}: ${mean === null ? "not comparable" : mean.toFixed(3)}`,
  );
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const path = `${EVAL_RUNS_DIRECTORY}/claim-relevance-${stamp}.jsonl`;
await Bun.write(path, `${rows.map((row) => JSON.stringify(row)).join("\n")}\n`);

console.log("");
console.log(
  `Worksheet written to ${path}. Fill in isRelevantByClaimId and re-run to get precision and recall per rule.`,
);

export {};
