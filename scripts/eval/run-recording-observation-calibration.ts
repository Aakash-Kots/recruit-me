import { parseArgs } from "node:util";
import { OPENROUTER_NANO_USD_PER_CREDIT } from "@/lib/constants/openrouter";
import { DEFAULT_RECORDING_OBSERVATION_TUNING, RECORDING_OBSERVATION_RESOLUTIONS } from "@/lib/constants/recording-observation-media";
import {
  RECORDING_CALIBRATION_DEPTH_TARGET,
  RECORDING_CALIBRATION_REFERENCE_SESSION_MS,
  RECORDING_CALIBRATION_RUBBER_STAMP_TARGET,
  RECORDING_OBSERVATION_PROMPT_VERSION,
} from "@/lib/constants/recording-observations";
import {
  AssessmentEvalRunStatus,
  ObservedWorkflowDimension,
} from "@/lib/enums/assessment-evals";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import {
  RecordingObservationResolution,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import { sumOpenRouterUsage } from "@/lib/helpers/ai/sum-openrouter-usage";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatPercent } from "@/lib/helpers/common/format-percent";
import { renderObservedWorkflowMetrics } from "@/lib/helpers/recording-observations/render-observed-workflow-metrics";
import {
  scoreRecordingCalibration,
  scoreRecordingCalibrationDecisions,
} from "@/lib/helpers/recording-observations/score-recording-calibration";
import { summarizeObservedWorkflow } from "@/lib/helpers/recording-observations/summarize-observed-workflow";
import type { RecordingCalibrationFixture } from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type { EvalJudgement } from "@/lib/types/assessment-evals";
import type {
  RecordingCalibrationScore,
  RecordingObservationTuning,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";
import { db } from "@/server/db/client";
import { judgeObservedWorkflowInputs } from "@/server/services/assessment-evals/judge-observed-workflow-inputs";
import { findRecordingCoverageStamp } from "@/server/services/assessment-recordings/helpers";
import { loadRecordingObservationBrief } from "@/server/services/recording-observations/helpers";
import { listRecordingObservationWindows } from "@/server/services/recording-observations/list-recording-observation-windows";
import { observeRecordingWindow } from "@/server/services/recording-observations/observe-recording-window";
import { rollUpRecordingTimeline } from "@/server/services/recording-observations/roll-up-recording-timeline";
import { loadRecordingCalibrationFixtures } from "./load-recording-calibration-fixtures";

// Observes and rolls up each labelled fixture under the flags' tuning with production's
// prompt, then scores it against the hand labels; nothing is stored beyond the usage ledger.
// With --judge it also grades each fixture in memory and checks the levels against their bands.

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FixtureRun = {
  name: string;
  score: RecordingCalibrationScore;
  usage: OpenRouterUsage | null;
  observedMs: number;
  /** Null without --judge, or when the fixture gives agent oversight no band. */
  isOversightInBand: boolean | null;
};

type PrintJudgementInput = {
  judgement: EvalJudgement;
  expectedLevels: RecordingCalibrationFixture["expectedLevels"];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A rate as a whole percentage, or a dash when there was nothing to rate. */
function formatRate(rate: number | null): string {
  return rate === null ? "—" : formatPercent(rate);
}

/** Nano-USD as dollars, or "unreported" when a call carried no cost. */
function formatCost(costNanoUsd: number | null): string {
  return costNanoUsd === null
    ? "unreported"
    : `$${(costNanoUsd / OPENROUTER_NANO_USD_PER_CREDIT).toFixed(4)}`;
}

/** "pass" when a rate met its target, "FAIL" otherwise; an unmeasured rate never passes. */
function formatTargetVerdict(rate: number | null, target: number): string {
  return rate !== null && rate >= target ? "pass" : "FAIL";
}

// A citation-failed judgement stores no level, so every banded dimension misses.
/** Print a judgement's levels beside the fixture's bands, and whether agent oversight landed in its band. */
function printJudgement({ judgement, expectedLevels }: PrintJudgementInput): boolean | null {
  const oversightBand = expectedLevels?.[ObservedWorkflowDimension.AgentOversight];
  if (judgement.status === AssessmentEvalRunStatus.CitationFailed) {
    console.log(`  judge: citation failed — ${judgement.error}`);
    return oversightBand === undefined ? null : false;
  }

  console.log(`  judge: level ${judgement.level} (${judgement.modelId}) — ${judgement.summary}`);
  for (const key of Object.values(ObservedWorkflowDimension)) {
    const level = judgement.dimensions.find((dimension) => dimension.key === key)?.level;
    const band = expectedLevels?.[key];
    const verdict =
      level === undefined || band === undefined
        ? "no band"
        : `${level >= band.min && level <= band.max ? "in band" : "OUT"} (${band.min}–${band.max})`;
    console.log(`    ${key.padEnd(22)} ${level ?? "—"}  ${verdict}`);
  }
  if (oversightBand === undefined) return null;
  const oversightLevel = judgement.dimensions.find(
    (dimension) => dimension.key === ObservedWorkflowDimension.AgentOversight,
  )?.level;
  return (
    oversightLevel !== undefined &&
    oversightLevel >= oversightBand.min &&
    oversightLevel <= oversightBand.max
  );
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: {
    fixture: { type: "string" },
    fps: { type: "string" },
    resolution: { type: "string" },
    "window-segments": { type: "string" },
    confirm: { type: "boolean", default: false },
    judge: { type: "boolean", default: false },
  },
  strict: true,
});

const resolutions: readonly string[] = Object.values(RecordingObservationResolution);
const fps = values.fps === undefined ? DEFAULT_RECORDING_OBSERVATION_TUNING.fps : Number(values.fps);
const windowSegments =
  values["window-segments"] === undefined
    ? DEFAULT_RECORDING_OBSERVATION_TUNING.windowSegments
    : Number(values["window-segments"]);
if (
  !(fps > 0) ||
  !Number.isInteger(windowSegments) ||
  windowSegments < 1 ||
  (values.resolution !== undefined && !resolutions.includes(values.resolution))
) {
  console.error(
    `Usage: bun run eval:recording [--fixture <name>] [--fps <n>] [--resolution ${resolutions.join("|")}] [--window-segments <n>] [--confirm] [--judge]`,
  );
  process.exit(1);
}

const tuning: RecordingObservationTuning = {
  windowSegments,
  fps,
  mediaResolution:
    values.resolution === undefined
      ? DEFAULT_RECORDING_OBSERVATION_TUNING.mediaResolution
      : RECORDING_OBSERVATION_RESOLUTIONS[values.resolution as RecordingObservationResolution],
};

const fixtures = (await loadRecordingCalibrationFixtures()).filter(
  ({ name }) => values.fixture === undefined || name === values.fixture,
);
if (fixtures.length === 0) {
  console.log("");
  console.log("Nothing to run: no fixture matched.");
  process.exit(0);
}

console.log("");
console.log(
  `Recording calibration — prompt v${RECORDING_OBSERVATION_PROMPT_VERSION}, ${fps} fps, ${tuning.mediaResolution}, ${windowSegments} segments a window.`,
);

const plans = await Promise.all(
  fixtures.map(async (file) => ({
    ...file,
    list: await listRecordingObservationWindows({
      assessmentId: file.fixture.assessmentId,
      now: new Date(),
      windowSegments,
    }),
  })),
);
for (const { name, list } of plans) {
  const decisionPointCount = list.windows.reduce(
    (total, window) => total + window.decisionPointCount,
    0,
  );
  console.log(
    `  ${name}: ${list.windows.length} window(s), ${list.omittedWindowCount} left out by the cap, ${decisionPointCount} decision point(s)`,
  );
}

if (!values.confirm) {
  console.log("");
  console.log("Nothing was spent. Re-run with --confirm to call the models.");
  console.log("");
  process.exit(0);
}

let runs: FixtureRun[] = [];

for (const { name, fixture, list } of plans) {
  console.log("");
  console.log(`== ${name} (${fixture.assessmentId})`);

  const coverage = await findRecordingCoverageStamp({
    assessmentId: fixture.assessmentId,
    kind: AssessmentRecordingKind.WorkSession,
    database: db,
  });
  if (coverage === null) {
    console.error("  The work-session recording is not finalized yet, so it has no coverage stamp.");
    process.exit(1);
  }

  let observations: StoredWindowObservation[] = [];
  let usages: OpenRouterUsage[] = [];
  for (const window of list.windows) {
    const result = await observeRecordingWindow({
      assessmentId: fixture.assessmentId,
      windowKey: window.key,
      recordedBefore: new Date(list.recordedBefore),
      tuning,
    });
    console.log(`  window ${window.ordinal}: ${result.outcome}`);
    if (result.usage !== null) usages = [...usages, result.usage];
    if (result.outcome === RecordingObservationWindowOutcome.Observed) {
      observations = [...observations, result.observation];
    }
  }

  const metrics = summarizeObservedWorkflow({
    observations,
    listedWindowCount: list.windows.length,
    omittedWindowCount: list.omittedWindowCount,
    coverageRatio: coverage.coverageRatio,
  });
  const timeline = await rollUpRecordingTimeline({ observations, gaps: coverage.gaps });
  if (timeline.usage !== null) usages = [...usages, timeline.usage];

  // Nothing is stored, so the resolver trusts the keys the judge was shown.
  let isOversightInBand: boolean | null = null;
  if (values.judge) {
    const brief = await loadRecordingObservationBrief({
      assessmentId: fixture.assessmentId,
      database: db,
    });
    const judgement = await judgeObservedWorkflowInputs({
      assessmentId: fixture.assessmentId,
      inputs: {
        briefTitle: brief.title,
        briefBody: brief.body,
        observations,
        timeline: timeline.timeline,
        metrics,
        gaps: coverage.gaps,
      },
      findUnresolvedKeys: async () => [],
      database: db,
    });
    console.log("");
    isOversightInBand = printJudgement({ judgement, expectedLevels: fixture.expectedLevels });
  }
  const score = scoreRecordingCalibration({ fixture, observations });
  const usage = sumOpenRouterUsage(usages);

  console.log("");
  console.log("  expected at               expected  observed  latency   on screen");
  for (const match of score.decisions) {
    const observed = match.observed;
    console.log(
      `  ${match.expectedAt.padEnd(25)} ${match.expectedDepth.padEnd(9)} ${(observed === null ? "unmatched" : (observed.reviewDepth ?? "skipped")).padEnd(9)} ${(observed?.latencyMs == null ? "—" : formatDurationMs(observed.latencyMs)).padEnd(9)} ${observed?.onScreen ?? ""}`,
    );
  }
  console.log("");
  console.log(
    `  depth agreement ${formatRate(score.depthAgreement)}, none-vs-read ${formatRate(score.rubberStampAgreement)}, activity ${formatRate(score.activityAgreement)}`,
  );
  console.log("");
  console.log(renderObservedWorkflowMetrics(metrics));
  console.log("");
  console.log(`  timeline (${timeline.timeline.source}):`);
  for (const phase of timeline.timeline.phases) {
    console.log(`    ${phase.startedAt} → ${phase.endedAt}  ${phase.title}: ${phase.summary}`);
  }
  console.log("");
  const costPerReference =
    usage?.costNanoUsd == null || metrics.observedMs === 0
      ? null
      : (usage.costNanoUsd * RECORDING_CALIBRATION_REFERENCE_SESSION_MS) / metrics.observedMs;
  console.log(
    `  ${usage?.promptTokens ?? 0} prompt + ${usage?.completionTokens ?? 0} completion tokens, ${formatCost(usage?.costNanoUsd ?? null)}; ${formatCost(costPerReference)} per ${formatDurationMs(RECORDING_CALIBRATION_REFERENCE_SESSION_MS)} of footage`,
  );

  runs = [...runs, { name, score, usage, observedMs: metrics.observedMs, isOversightInBand }];
}

const pooled = scoreRecordingCalibrationDecisions(runs.flatMap((run) => run.score.decisions));
const totalUsage = sumOpenRouterUsage(
  runs.flatMap((run) => (run.usage === null ? [] : [run.usage])),
);

console.log("");
console.log("== summary");
for (const run of runs) {
  console.log(
    `  ${run.name}: depth ${formatRate(run.score.depthAgreement)}, none-vs-read ${formatRate(run.score.rubberStampAgreement)}, activity ${formatRate(run.score.activityAgreement)}, ${formatDurationMs(run.observedMs)} observed`,
  );
}
console.log(
  `  pooled depth agreement ${formatRate(pooled.depthAgreement)}: ${formatTargetVerdict(pooled.depthAgreement, RECORDING_CALIBRATION_DEPTH_TARGET)} (target ${formatRate(RECORDING_CALIBRATION_DEPTH_TARGET)})`,
);
console.log(
  `  pooled none-vs-read agreement ${formatRate(pooled.rubberStampAgreement)}: ${formatTargetVerdict(pooled.rubberStampAgreement, RECORDING_CALIBRATION_RUBBER_STAMP_TARGET)} (target ${formatRate(RECORDING_CALIBRATION_RUBBER_STAMP_TARGET)})`,
);
if (values.judge) {
  const banded = runs.flatMap((run) =>
    run.isOversightInBand === null ? [] : [run.isOversightInBand],
  );
  const inBandCount = banded.filter(Boolean).length;
  console.log(
    `  agent_oversight in band ${inBandCount} of ${banded.length}: ${banded.length > 0 && inBandCount === banded.length ? "pass" : "FAIL"}`,
  );
}
console.log(`  total cost ${formatCost(totalUsage?.costNanoUsd ?? null)} (judge calls not counted)`);
console.log("");
process.exit(0);
