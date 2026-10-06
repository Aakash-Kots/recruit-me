import { parseArgs } from "node:util";
import { and, desc, eq } from "drizzle-orm";
import { GEMINI_MODEL_PRICES } from "@/lib/constants/ai-key-prices";
import { OPENROUTER_NANO_USD_PER_CREDIT } from "@/lib/constants/openrouter";
import {
  DEFAULT_RECORDING_OBSERVATION_TUNING,
  RECORDING_OBSERVATION_RESOLUTIONS,
} from "@/lib/constants/recording-observation-media";
import {
  RECORDING_CALIBRATION_ACTIVE_TARGET,
  RECORDING_CALIBRATION_ACTIVITY_TARGET,
  RECORDING_CALIBRATION_FIXTURES_DIR,
  RECORDING_CALIBRATION_MAX_UNHOOKED_FALSE_POSITIVES,
  RECORDING_CALIBRATION_REFERENCE_SESSION_MS,
  RECORDING_CALIBRATION_UNHOOKED_RECALL_TARGET,
  RECORDING_OBSERVATION_PARALLEL_WINDOWS,
  RECORDING_OBSERVATION_PROMPT_VERSION,
} from "@/lib/constants/recording-observations";
import { RecordingObservationResolution } from "@/lib/enums/recording-observations";
import { SessionRecordStatus } from "@/lib/enums/session-record";
import { findAiModelPrice } from "@/lib/helpers/ai-key/find-ai-model-price";
import { sumOpenRouterUsage } from "@/lib/helpers/ai/sum-openrouter-usage";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatPercent } from "@/lib/helpers/common/format-percent";
import { splitIntoBatches } from "@/lib/helpers/common/split-into-batches";
import { toRate } from "@/lib/helpers/common/to-rate";
import { scoreRecordingCalibration } from "@/lib/helpers/recording-observations/score-recording-calibration";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  RecordingCalibrationMomentScore,
  RecordingCalibrationScore,
  RecordingObservationTuning,
  WindowObservationResult,
} from "@/lib/types/recording-observations";
import { db } from "@/server/db/client";
import { captureScope, sessionRecord } from "@/server/db/schema";
import { listObservationWindows } from "@/server/services/capture-annotations/list-observation-windows";
import { observeRecordingObservationWindow } from "@/server/services/capture-annotations/observe-recording-observation-window";
import { loadRecordingCalibrationFixtures } from "./load-recording-calibration-fixtures";

// Observes every window of each labelled fixture with production's prompt and context
// under the flags' model and resolution, then scores it against the hand labels.
// Nothing is written beyond the usage ledger.

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FixtureRun = {
  name: string;
  score: RecordingCalibrationScore;
  usage: OpenRouterUsage | null;
  footageMs: number;
  wallMs: number;
};

type FormatCostPerReferenceInput = {
  usage: OpenRouterUsage | null;
  footageMs: number;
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

/** What the footage would have cost at the reference session length. */
function formatCostPerReference({
  usage,
  footageMs,
}: FormatCostPerReferenceInput): string {
  const costNanoUsd = usage?.costNanoUsd ?? null;
  return formatCost(
    costNanoUsd === null || footageMs === 0
      ? null
      : (costNanoUsd * RECORDING_CALIBRATION_REFERENCE_SESSION_MS) / footageMs,
  );
}

/** "pass" when a rate met its target, "FAIL" otherwise; an unmeasured rate never passes. */
function formatTargetVerdict(rate: number | null, target: number): string {
  return rate !== null && rate >= target ? "pass" : "FAIL";
}

/** Matched of labelled, the recall, and the false positives of one moment kind. */
function formatMoments(score: RecordingCalibrationMomentScore): string {
  return `${score.matched}/${score.labelled} (${formatRate(score.recall)}), ${score.falsePositives} false positive(s)`;
}

// A rate per scored minute pools exactly as the minute-weighted mean of the fixtures' rates.
/** One agreement rate pooled over every fixture's scored minutes. */
function poolMinuteRate(
  runs: readonly FixtureRun[],
  readRate: (score: RecordingCalibrationScore) => number | null,
): number | null {
  const minutes = runs.reduce(
    (total, run) => total + run.score.scoredMinutes,
    0,
  );
  const agreed = runs.reduce(
    (total, run) =>
      total + (readRate(run.score) ?? 0) * run.score.scoredMinutes,
    0,
  );
  return toRate(agreed, minutes);
}

/** One moment kind's matches pooled over every fixture. */
function poolMoments(
  scores: readonly RecordingCalibrationMomentScore[],
): RecordingCalibrationMomentScore {
  const labelled = scores.reduce((total, score) => total + score.labelled, 0);
  const matched = scores.reduce((total, score) => total + score.matched, 0);
  return {
    labelled,
    matched,
    recall: toRate(matched, labelled),
    falsePositives: scores.reduce(
      (total, score) => total + score.falsePositives,
      0,
    ),
  };
}

/** The newest ready session record of a fixture's attempt, or null when none is built. */
async function findReadySessionRecordId(
  assessmentId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ id: sessionRecord.id })
    .from(sessionRecord)
    .innerJoin(captureScope, eq(captureScope.id, sessionRecord.scopeId))
    .where(
      and(
        eq(captureScope.assessmentId, assessmentId),
        eq(sessionRecord.status, SessionRecordStatus.Ready),
      ),
    )
    .orderBy(desc(sessionRecord.builtAt))
    .limit(1);
  return row?.id ?? null;
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: {
    fixture: { type: "string" },
    resolution: { type: "string" },
    model: { type: "string" },
    confirm: { type: "boolean", default: false },
  },
  strict: true,
});

const resolutions: readonly string[] = Object.values(
  RecordingObservationResolution,
);
const modelId = values.model ?? DEFAULT_RECORDING_OBSERVATION_TUNING.modelId;
if (
  (values.resolution !== undefined &&
    !resolutions.includes(values.resolution)) ||
  findAiModelPrice({ prices: GEMINI_MODEL_PRICES, model: modelId }) === null
) {
  console.error(
    `Usage: bun run eval:recording [--fixture <name>] [--resolution ${resolutions.join("|")}] [--model <priced Gemini id>] [--confirm]`,
  );
  process.exit(1);
}

const tuning: RecordingObservationTuning = {
  ...DEFAULT_RECORDING_OBSERVATION_TUNING,
  modelId,
  mediaResolution:
    values.resolution === undefined
      ? DEFAULT_RECORDING_OBSERVATION_TUNING.mediaResolution
      : RECORDING_OBSERVATION_RESOLUTIONS[
          values.resolution as RecordingObservationResolution
        ],
};

const fixtures = (await loadRecordingCalibrationFixtures()).filter(
  ({ name }) => values.fixture === undefined || name === values.fixture,
);
if (fixtures.length === 0) {
  console.log("");
  console.log(
    `Nothing to run: no fixture in ${RECORDING_CALIBRATION_FIXTURES_DIR} matched.`,
  );
  process.exit(0);
}

console.log("");
console.log(
  `Recording calibration — prompt v${RECORDING_OBSERVATION_PROMPT_VERSION}, ${tuning.modelId}, ${tuning.fps} fps, ${tuning.mediaResolution}.`,
);

const plans = await Promise.all(
  fixtures.map(async (file) => {
    const sessionRecordId = await findReadySessionRecordId(
      file.fixture.assessmentId,
    );
    const windows =
      sessionRecordId === null
        ? []
        : await listObservationWindows({ sessionRecordId });
    const footageMs = windows.reduce(
      (total, window) =>
        total + (window.endedAt.getTime() - window.startedAt.getTime()),
      0,
    );
    return { ...file, sessionRecordId, windows, footageMs };
  }),
);
for (const { name, fixture, sessionRecordId, windows, footageMs } of plans) {
  if (sessionRecordId === null) {
    console.error(
      `  ${name}: assessment ${fixture.assessmentId} has no ready session record.`,
    );
    process.exit(1);
  }
  console.log(
    `  ${name}: ${windows.length} window(s), ${formatDurationMs(footageMs)} of footage`,
  );
}

if (!values.confirm) {
  console.log("");
  console.log("Nothing was spent. Re-run with --confirm to call Gemini.");
  console.log("");
  process.exit(0);
}

let runs: FixtureRun[] = [];

for (const { name, fixture, sessionRecordId, windows, footageMs } of plans) {
  if (sessionRecordId === null) continue;
  console.log("");
  console.log(`== ${name} (${fixture.assessmentId})`);

  const startedMs = performance.now();
  const results = await splitIntoBatches(
    windows,
    RECORDING_OBSERVATION_PARALLEL_WINDOWS,
  ).reduce<Promise<WindowObservationResult[]>>(
    async (previous, group) => [
      ...(await previous),
      ...(await Promise.all(
        group.map((window) =>
          observeRecordingObservationWindow({
            sessionRecordId,
            windowKey: window.key,
            tuning,
          }),
        ),
      )),
    ],
    Promise.resolve([]),
  );
  const wallMs = performance.now() - startedMs;

  for (const { observation } of results) {
    console.log(
      `  ${observation.windowKey}: ${observation.outcome}, ${observation.items.length} item(s)`,
    );
  }

  const score = scoreRecordingCalibration({
    fixture,
    observations: results.map(({ observation }) => observation),
  });
  const usage = sumOpenRouterUsage(
    results.flatMap((result) => (result.usage === null ? [] : [result.usage])),
  );

  console.log("");
  console.log(
    `  active vs idle ${formatRate(score.activeAgreement)}, activity ${formatRate(score.activityAgreement)} over ${score.scoredMinutes} minute(s)`,
  );
  console.log("  labelled → observed minutes:");
  for (const [labelled, row] of Object.entries(score.confusion)) {
    const cells = Object.entries(row ?? {})
      .toSorted(([, left], [, right]) => right - left)
      .map(([observed, count]) => `${observed} ${count}`)
      .join(", ");
    console.log(`    ${labelled.padEnd(22)} ${cells}`);
  }
  console.log(`  unhooked AI ${formatMoments(score.unhookedAgent)}`);
  console.log(`  said aloud ${formatMoments(score.saidAloud)}`);
  console.log(
    `  ${usage?.promptTokens ?? 0} prompt + ${usage?.completionTokens ?? 0} completion tokens, ${formatCost(usage?.costNanoUsd ?? null)}; ${formatCostPerReference({ usage, footageMs })} per ${formatDurationMs(RECORDING_CALIBRATION_REFERENCE_SESSION_MS)} of footage; ${formatDurationMs(wallMs)} wall`,
  );

  runs = [...runs, { name, score, usage, footageMs, wallMs }];
}

const activeAgreement = poolMinuteRate(runs, (score) => score.activeAgreement);
const activityAgreement = poolMinuteRate(
  runs,
  (score) => score.activityAgreement,
);
const unhookedAgent = poolMoments(runs.map((run) => run.score.unhookedAgent));
const saidAloud = poolMoments(runs.map((run) => run.score.saidAloud));
const worstFalsePositives = Math.max(
  0,
  ...runs.map((run) => run.score.unhookedAgent.falsePositives),
);
const totalUsage = sumOpenRouterUsage(
  runs.flatMap((run) => (run.usage === null ? [] : [run.usage])),
);
const totalFootageMs = runs.reduce((total, run) => total + run.footageMs, 0);
const totalWallMs = runs.reduce((total, run) => total + run.wallMs, 0);

console.log("");
console.log("== summary");
for (const run of runs) {
  console.log(
    `  ${run.name}: active ${formatRate(run.score.activeAgreement)}, activity ${formatRate(run.score.activityAgreement)}, unhooked ${formatRate(run.score.unhookedAgent.recall)}, said aloud ${formatRate(run.score.saidAloud.recall)}`,
  );
}
console.log(
  `  pooled active vs idle ${formatRate(activeAgreement)}: ${formatTargetVerdict(activeAgreement, RECORDING_CALIBRATION_ACTIVE_TARGET)} (target ${formatRate(RECORDING_CALIBRATION_ACTIVE_TARGET)})`,
);
console.log(
  `  pooled activity ${formatRate(activityAgreement)}: ${formatTargetVerdict(activityAgreement, RECORDING_CALIBRATION_ACTIVITY_TARGET)} (target ${formatRate(RECORDING_CALIBRATION_ACTIVITY_TARGET)})`,
);
console.log(
  `  pooled unhooked AI ${formatMoments(unhookedAgent)}: ${formatTargetVerdict(unhookedAgent.recall, RECORDING_CALIBRATION_UNHOOKED_RECALL_TARGET)} (target ${formatRate(RECORDING_CALIBRATION_UNHOOKED_RECALL_TARGET)}); worst fixture ${worstFalsePositives} false positive(s): ${worstFalsePositives <= RECORDING_CALIBRATION_MAX_UNHOOKED_FALSE_POSITIVES ? "pass" : "FAIL"} (at most ${RECORDING_CALIBRATION_MAX_UNHOOKED_FALSE_POSITIVES})`,
);
console.log(`  pooled said aloud ${formatMoments(saidAloud)}`);
console.log(
  `  total ${formatCost(totalUsage?.costNanoUsd ?? null)} for ${formatDurationMs(totalFootageMs)} of footage, ${formatCostPerReference({ usage: totalUsage, footageMs: totalFootageMs })} per ${formatDurationMs(RECORDING_CALIBRATION_REFERENCE_SESSION_MS)}; ${formatDurationMs(totalWallMs)} wall`,
);
console.log("");
process.exit(0);
