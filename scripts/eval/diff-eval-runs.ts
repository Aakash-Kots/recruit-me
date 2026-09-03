// Every run pins every constant by importing it, so two run files are
// self-describing and this can name the knob that moved rather than asking.
import { EvalMetricStatus } from "@/lib/enums/eval";
import { diffRankedLists } from "@/lib/helpers/eval/diff-ranked-lists";
import type {
  EvalMetricDelta,
  EvalMetricOutcome,
  EvalRunRecord,
} from "@/lib/types/eval";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read one recorded run, failing loudly rather than diffing half a file. */
async function readEvalRun(path: string): Promise<EvalRunRecord> {
  const file = Bun.file(path);
  if (!(await file.exists())) {
    throw new Error(`No run file at ${path}`);
  }
  return (await file.json()) as EvalRunRecord;
}

/** Compare two outcomes, refusing to invent a delta from a metric that has no number. */
function toMetricDelta(
  label: string,
  before: EvalMetricOutcome,
  after: EvalMetricOutcome,
): EvalMetricDelta {
  return {
    label,
    before,
    after,
    delta:
      before.status === EvalMetricStatus.Measured &&
      after.status === EvalMetricStatus.Measured
        ? after.value - before.value
        : null,
  };
}

/** Print one metric as a number, or as the status word standing in for one. */
function formatOutcome(outcome: EvalMetricOutcome): string {
  return outcome.status === EvalMetricStatus.Measured
    ? outcome.value.toFixed(3)
    : outcome.status;
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const [beforePath, afterPath] = process.argv.slice(2);

if (beforePath === undefined || afterPath === undefined) {
  console.log("");
  console.log("Usage: bun run eval:diff <before-run.json> <after-run.json>");
  process.exit(1);
}

const before = await readEvalRun(beforePath);
const after = await readEvalRun(afterPath);

console.log("");
console.log(`before  ${before.startedAt}  ${beforePath}`);
console.log(`after   ${after.startedAt}  ${afterPath}`);

// Metrics against a moving corpus are meaningless, and labels authored against
// one corpus say nothing about another. Refused rather than warned about.
if (before.corpus.fingerprint !== after.corpus.fingerprint) {
  console.log("");
  console.log(
    `Refusing to compare: the corpus changed between runs (${before.corpus.fingerprint} → ${after.corpus.fingerprint}).`,
  );
  console.log(
    "Every number below would be describing a different set of people. Re-run both against one corpus.",
  );
  process.exit(1);
}

const constantNames = [
  ...new Set([
    ...Object.keys(before.constants),
    ...Object.keys(after.constants),
  ]),
].sort();

const changedConstants = constantNames.flatMap((name) => {
  const left = before.constants[name];
  const right = after.constants[name];
  return left === right ? [] : [{ name, before: left, after: right }];
});

console.log("");
if (changedConstants.length === 0) {
  console.log(
    "No constant changed between these runs, so any movement below is run-to-run variance rather than a tuning result.",
  );
} else {
  console.log("Constants that moved:");
  for (const constant of changedConstants) {
    console.log(
      `  ${constant.name}  ${String(constant.before)} → ${String(constant.after)}`,
    );
  }
}

const deltas = [
  toMetricDelta(
    "applied filter F1",
    before.aggregate.appliedFilterF1,
    after.aggregate.appliedFilterF1,
  ),
  toMetricDelta(
    "fusion preservation",
    before.aggregate.fusionPreservationRecall,
    after.aggregate.fusionPreservationRecall,
  ),
  toMetricDelta(
    "rerank nDCG",
    before.aggregate.rerankNdcg,
    after.aggregate.rerankNdcg,
  ),
  toMetricDelta(
    "score nDCG",
    before.aggregate.scoreNdcg,
    after.aggregate.scoreNdcg,
  ),
  toMetricDelta(
    "score nDCG delta",
    before.aggregate.scoreNdcgDelta,
    after.aggregate.scoreNdcgDelta,
  ),
];

console.log("");
console.log("  metric                 before      after       delta");
console.log("  ---------------------  ----------  ----------  --------");
for (const delta of deltas) {
  console.log(
    `  ${delta.label.padEnd(21)}  ${formatOutcome(delta.before).padStart(10)}  ${formatOutcome(delta.after).padStart(10)}  ${(delta.delta === null ? "—" : delta.delta.toFixed(3)).padStart(8)}`,
  );
}

// Label-free, and on an unlabeled corpus this is most of what a diff can
// honestly report: what a constant change did to the ordering, per query.
const afterById = new Map(after.queries.map((query) => [query.queryId, query]));
const churned = before.queries.flatMap((beforeQuery) => {
  const afterQuery = afterById.get(beforeQuery.queryId);
  if (afterQuery === undefined) return [];

  const listDiff = diffRankedLists(
    beforeQuery.returnedCandidateProfileIds,
    afterQuery.returnedCandidateProfileIds,
  );
  return listDiff.overlap === 1 && listDiff.movedIds.length === 0
    ? []
    : [{ queryId: beforeQuery.queryId, listDiff }];
});

console.log("");
if (churned.length === 0) {
  console.log("No query returned a different set or order of people.");
} else {
  console.log(`${churned.length} quer(ies) changed their results:`);
  for (const { queryId, listDiff } of churned) {
    console.log(
      `  ${queryId}  overlap ${listDiff.overlap.toFixed(2)}  +${listDiff.addedIds.length} −${listDiff.removedIds.length} moved ${listDiff.movedIds.length}`,
    );
  }
}

// Stage attribution is the whole point of the harness: a recall drop at stage 1
// and an nDCG drop at stage 4 are entirely different bugs.
const recallRegressions = before.queries.flatMap((beforeQuery) => {
  const afterQuery = afterById.get(beforeQuery.queryId);
  if (afterQuery === undefined) return [];

  return beforeQuery.vectorRecall.flatMap((beforeRecall) => {
    const afterRecall = afterQuery.vectorRecall.find(
      (candidate) => candidate.depth === beforeRecall.depth,
    );
    if (
      afterRecall === undefined ||
      beforeRecall.recall.status !== EvalMetricStatus.Measured ||
      afterRecall.recall.status !== EvalMetricStatus.Measured ||
      afterRecall.recall.value >= beforeRecall.recall.value
    ) {
      return [];
    }
    return [
      `  ${beforeQuery.queryId} @${beforeRecall.depth}: ${beforeRecall.recall.value.toFixed(3)} → ${afterRecall.recall.value.toFixed(3)}`,
    ];
  });
});

console.log("");
if (recallRegressions.length === 0) {
  console.log(
    "Stage 1 vector recall did not regress on any measured query, so movement above belongs to a later stage.",
  );
} else {
  console.log("Stage 1 vector recall regressed:");
  for (const regression of recallRegressions) console.log(regression);
}

export {};
