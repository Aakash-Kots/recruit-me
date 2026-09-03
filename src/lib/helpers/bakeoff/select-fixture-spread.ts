import { BAKEOFF_FIXTURE_MAX_PER_CANDIDATE } from "@/lib/constants/bakeoff";
import type { ClaimEvidenceCandidateRow } from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Round-robin over verdict-and-type buckets rather than sampling proportionally:
// contradicted is rare in production and the composition target wants five of
// forty, so a proportional draw returns none of the case that matters most.
/**
 * Choose which adjudications to draft, spread across verdicts, claim types and
 * people. Input order decides ties, so the same database drafts the same rows.
 */
export function selectFixtureSpread(input: {
  rows: ClaimEvidenceCandidateRow[];
  limit: number;
}): string[] {
  const buckets = new Map<string, ClaimEvidenceCandidateRow[]>();

  for (const row of input.rows) {
    const key = `${row.verdict}:${row.claimType}`;
    buckets.set(key, [...(buckets.get(key) ?? []), row]);
  }

  const queues = [...buckets.values()];
  const perCandidateCount = new Map<string, number>();
  const selected: string[] = [];
  let cursor = 0;

  while (selected.length < input.limit) {
    const drained = queues.every((queue) => queue.length === 0);
    if (drained) break;

    const queue = queues[cursor % queues.length];
    cursor += 1;
    if (queue === undefined || queue.length === 0) continue;

    const row = queue.shift();
    if (row === undefined) continue;

    // A set drawn from three people measures those three people, so a candidate
    // stops contributing before the set stops growing.
    const taken = perCandidateCount.get(row.candidateProfileId) ?? 0;
    if (taken >= BAKEOFF_FIXTURE_MAX_PER_CANDIDATE) continue;

    perCandidateCount.set(row.candidateProfileId, taken + 1);
    selected.push(row.claimEvidenceId);
  }

  return selected;
}
