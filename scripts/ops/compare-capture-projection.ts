// Prints one attempt's L1 projection beside the rows today's ingest wrote, so
// L1 can be checked before anything reads it. Read-only. Each difference is
// labelled expected (a change L1 makes on purpose) or unexpected. Usage:
//   bun run ops:compare-capture-projection --assessment <id>
import { and, count, eq, isNull, ne } from "drizzle-orm";
import { parseArgs } from "node:util";
import {
  AgentTurnOutcome,
  CaptureAnnotationKind,
  CaptureMetricName,
  CaptureProjectionComparisonVerdict,
  CodeChangeOrigin,
} from "@/lib/enums/capture";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { toCanonicalJson } from "@/lib/helpers/common/to-canonical-json";
import type { CaptureFeatureValue } from "@/lib/types/capture";
import { db } from "@/server/db/client";
import {
  agentTurn,
  assessmentActivityMetrics,
  assessmentCodeEdit,
  assessmentSessionEvent,
  captureAnnotation,
  captureScope,
  codeChange,
} from "@/server/db/schema";
import type { AssessmentActivityMetrics } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ComparedValue = string | number | null;

type ComparisonRow = {
  subject: string;
  l1: ComparedValue;
  old: ComparedValue;
  verdict: CaptureProjectionComparisonVerdict;
};

type CompareValuesInput = {
  subject: string;
  l1: CaptureFeatureValue;
  old: CaptureFeatureValue;
  isDifferenceExpected: boolean;
};

type CodeChangeLedgerRow = {
  origin: string;
  status: string;
  linesAdded: number;
  linesRemoved: number;
};

type CodeChangeTotals = {
  count: number;
  linesAdded: number;
  linesRemoved: number;
};

/** The rollup columns whose values a live metric can hold. */
type ActivityMetricsColumn = {
  [Column in keyof AssessmentActivityMetrics]: AssessmentActivityMetrics[Column] extends CaptureFeatureValue
    ? Column
    : never;
}[keyof AssessmentActivityMetrics];

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Each live metric's column in today's rollup, or null for one L1 adds. */
const ACTIVITY_METRICS_COLUMN_BY_METRIC: Record<
  CaptureMetricName,
  ActivityMetricsColumn | null
> = {
  [CaptureMetricName.PromptCount]: "promptCount",
  [CaptureMetricName.MedianPromptGapMs]: "medianPromptGapMs",
  [CaptureMetricName.MedianPromptChars]: "medianPromptChars",
  [CaptureMetricName.InterruptCount]: "interruptCount",
  [CaptureMetricName.FailedTurnCount]: "failedTurnCount",
  [CaptureMetricName.PlanModePromptCount]: "planModePromptCount",
  [CaptureMetricName.ToolUseCount]: "toolUseCount",
  [CaptureMetricName.PermissionPromptCount]: "permissionPromptCount",
  [CaptureMetricName.CompactionCount]: "compactionCount",
  [CaptureMetricName.SubagentToolCallCount]: "subagentToolCallCount",
  [CaptureMetricName.SessionCount]: "sessionCount",
  [CaptureMetricName.SubagentCount]: "subagentCount",
  [CaptureMetricName.SubagentTypeCounts]: "subagentTypeCounts",
  [CaptureMetricName.RejectedEditCount]: "rejectedEditCount",
  [CaptureMetricName.ModifiedEditCount]: "modifiedEditCount",
  [CaptureMetricName.ManualLinesChanged]: "manualLinesChanged",
  [CaptureMetricName.AttributedLineCoverage]: null,
  [CaptureMetricName.ManualSaveCount]: "manualSaveCount",
  [CaptureMetricName.TerminalCommandCount]: "terminalCommandCount",
  [CaptureMetricName.ActiveMs]: "activeMs",
  [CaptureMetricName.IdleMs]: "idleMs",
  [CaptureMetricName.DiffReviewMs]: "diffReviewMs",
  [CaptureMetricName.DiffReviewCount]: "diffReviewCount",
  [CaptureMetricName.ReviewAfterTurnRate]: "reviewAfterTurnRate",
  [CaptureMetricName.AgentLinesKept]: null,
  [CaptureMetricName.AgentLinesRewritten]: null,
  [CaptureMetricName.AgentLinesReverted]: null,
  [CaptureMetricName.AgentLinesUnknown]: null,
  [CaptureMetricName.RecordingCoverageRatio]: null,
  [CaptureMetricName.UnrecordedPromptCount]: null,
  [CaptureMetricName.UnrecordedEditCount]: null,
};

// Today counts every turn end as an interrupt and sees no hand edit a snapshot
// caught; coverage, retention and recording metrics have no counterpart at all.
const EXPECTED_METRIC_DIFFERENCES: readonly CaptureMetricName[] = [
  CaptureMetricName.InterruptCount,
  CaptureMetricName.ManualLinesChanged,
  CaptureMetricName.AttributedLineCoverage,
  CaptureMetricName.AgentLinesKept,
  CaptureMetricName.AgentLinesRewritten,
  CaptureMetricName.AgentLinesReverted,
  CaptureMetricName.AgentLinesUnknown,
  CaptureMetricName.RecordingCoverageRatio,
  CaptureMetricName.UnrecordedPromptCount,
  CaptureMetricName.UnrecordedEditCount,
];

// Snapshot residue moves between these on purpose: in-turn hand edits, background
// writes after Stop, two sessions' overlapping writers, a Bash call with no Post,
// and a change while a turn ran with no writer to name.
const EXPECTED_DIFFERENCE_ORIGINS: readonly CodeChangeOrigin[] = [
  CodeChangeOrigin.AgentShell,
  CodeChangeOrigin.Human,
  CodeChangeOrigin.Unattributed,
  CodeChangeOrigin.Untracked,
];

const NO_CHANGES: CodeChangeTotals = {
  count: 0,
  linesAdded: 0,
  linesRemoved: 0,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toComparedValue(value: CaptureFeatureValue): ComparedValue {
  return value === null || typeof value === "number"
    ? value
    : toCanonicalJson(value);
}

function compareValues({
  subject,
  l1,
  old,
  isDifferenceExpected,
}: CompareValuesInput): ComparisonRow {
  const l1Value = toComparedValue(l1);
  const oldValue = toComparedValue(old);
  const verdict =
    l1Value === oldValue
      ? CaptureProjectionComparisonVerdict.Match
      : isDifferenceExpected
        ? CaptureProjectionComparisonVerdict.Expected
        : CaptureProjectionComparisonVerdict.Unexpected;
  return { subject, l1: l1Value, old: oldValue, verdict };
}

/** Change counts and line sums per origin and status, keyed `origin/status`. */
function toCodeChangeTotals(
  rows: readonly CodeChangeLedgerRow[],
): Map<string, CodeChangeTotals> {
  return new Map(
    [...Map.groupBy(rows, ({ origin, status }) => `${origin}/${status}`)].map(
      ([key, group]) => [
        key,
        group.reduce<CodeChangeTotals>(
          (totals, row) => ({
            count: totals.count + 1,
            linesAdded: totals.linesAdded + row.linesAdded,
            linesRemoved: totals.linesRemoved + row.linesRemoved,
          }),
          NO_CHANGES,
        ),
      ],
    ),
  );
}

// Today's median is unrounded; the live metric is stored rounded.
function toOldMetricValue(
  metricName: CaptureMetricName,
  metrics: AssessmentActivityMetrics | undefined,
): CaptureFeatureValue {
  const column = ACTIVITY_METRICS_COLUMN_BY_METRIC[metricName];
  if (column === null || metrics === undefined) return null;
  const value = metrics[column];
  if (metricName === CaptureMetricName.MedianPromptGapMs) {
    return typeof value === "number" ? Math.round(value) : null;
  }
  return value;
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: { assessment: { type: "string" } },
  strict: true,
});
const assessmentId = values.assessment;

if (assessmentId === undefined) {
  console.error(
    "Usage: bun run ops:compare-capture-projection --assessment <id>",
  );
  process.exit(1);
}

// Today's ingest writes no follow-up hook, so only the work-session scope compares.
const [scope] = await db
  .select({
    id: captureScope.id,
    projectedVersion: captureScope.projectedVersion,
    projectedAt: captureScope.projectedAt,
  })
  .from(captureScope)
  .where(eq(captureScope.assessmentId, assessmentId))
  .limit(1);

if (!scope) {
  console.error(`Assessment ${assessmentId} has no capture scope.`);
  process.exit(1);
}
if (scope.projectedVersion === null) {
  console.error(
    `Scope ${scope.id} has never been projected. Run bun run ops:replay-capture-projection first.`,
  );
  process.exit(1);
}

const [
  [l1Turns],
  [oldPrompts],
  l1Changes,
  oldEdits,
  annotations,
  [oldMetrics],
] = await Promise.all([
  db
    .select({ count: count() })
    .from(agentTurn)
    .where(
      and(
        eq(agentTurn.scopeId, scope.id),
        ne(agentTurn.outcome, AgentTurnOutcome.Blocked),
      ),
    ),
  db
    .select({ count: count() })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        eq(
          assessmentSessionEvent.kind,
          AssessmentSessionEventKind.PromptSubmitted,
        ),
      ),
    ),
  db
    .select({
      origin: codeChange.origin,
      status: codeChange.status,
      linesAdded: codeChange.linesAdded,
      linesRemoved: codeChange.linesRemoved,
    })
    .from(codeChange)
    .where(eq(codeChange.scopeId, scope.id)),
  db
    .select({
      origin: assessmentCodeEdit.origin,
      status: assessmentCodeEdit.status,
      linesAdded: assessmentCodeEdit.linesAdded,
      linesRemoved: assessmentCodeEdit.linesRemoved,
    })
    .from(assessmentCodeEdit)
    .where(eq(assessmentCodeEdit.assessmentId, assessmentId)),
  db
    .select({
      metricName: captureAnnotation.metricName,
      version: captureAnnotation.version,
      valueNumeric: captureAnnotation.valueNumeric,
      value: captureAnnotation.value,
    })
    .from(captureAnnotation)
    .where(
      and(
        eq(captureAnnotation.scopeId, scope.id),
        eq(captureAnnotation.kind, CaptureAnnotationKind.Metric),
        isNull(captureAnnotation.subjectKey),
      ),
    ),
  db
    .select()
    .from(assessmentActivityMetrics)
    .where(eq(assessmentActivityMetrics.assessmentId, assessmentId))
    .limit(1),
]);

console.log(
  `Scope ${scope.id}, projector v${scope.projectedVersion} at ${scope.projectedAt?.toISOString() ?? "unknown"}.`,
);
if (oldMetrics === undefined) {
  console.warn(
    "No assessment_activity_metrics row: every old metric reads null.",
  );
}

console.log("\nTurns against prompt_submitted events");
console.table([
  compareValues({
    subject: "turns (not blocked)",
    l1: l1Turns?.count ?? 0,
    old: oldPrompts?.count ?? 0,
    isDifferenceExpected: false,
  }),
]);

const l1Totals = toCodeChangeTotals(l1Changes);
const oldTotals = toCodeChangeTotals(oldEdits);
console.log("\nCode changes against assessment_code_edit, by origin/status");
console.table(
  [...new Set([...l1Totals.keys(), ...oldTotals.keys()])]
    .toSorted()
    .flatMap((key) => {
      const l1 = l1Totals.get(key) ?? NO_CHANGES;
      const old = oldTotals.get(key) ?? NO_CHANGES;
      const isDifferenceExpected = EXPECTED_DIFFERENCE_ORIGINS.some((origin) =>
        key.startsWith(`${origin}/`),
      );
      return (["count", "linesAdded", "linesRemoved"] as const).map((field) =>
        compareValues({
          subject: `${key} ${field}`,
          l1: l1[field],
          old: old[field],
          isDifferenceExpected,
        }),
      );
    }),
);

// The highest version wins, so a feature bump compares its newest value.
const liveValueByMetric = new Map(
  annotations
    .toSorted((left, right) => left.version - right.version)
    .flatMap(({ metricName, valueNumeric, value }) =>
      metricName === null ? [] : [[metricName, value ?? valueNumeric] as const],
    ),
);
console.log("\nLive metrics against assessment_activity_metrics");
console.table([
  ...Object.values(CaptureMetricName).map((metricName) =>
    compareValues({
      subject: metricName,
      l1: liveValueByMetric.get(metricName) ?? null,
      old: toOldMetricValue(metricName, oldMetrics),
      isDifferenceExpected: EXPECTED_METRIC_DIFFERENCES.includes(metricName),
    }),
  ),
  // Today counts agent turns L1 has no metric for.
  compareValues({
    subject: "agent_turn_count",
    l1: null,
    old: oldMetrics?.agentTurnCount ?? null,
    isDifferenceExpected: true,
  }),
]);

process.exit(0);
