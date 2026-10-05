import { describe, expect, test } from "vitest";
import { CAPTURE_ANNOTATION_NAMESPACE } from "@/lib/constants/capture";
import {
  AssessmentRecordingStream,
  RecordingGapReason,
} from "@/lib/enums/assessment-recordings";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureAnnotationKind,
  CaptureCapability,
  CaptureMetricName,
  CaptureScopeKind,
  CaptureSource,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import { resolveStreamCapabilities } from "@/lib/helpers/capture/resolve-stream-capabilities";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import { computeCaptureFeatures } from "@/lib/helpers/capture-features/compute-capture-features";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import type {
  CaptureAnnotationValue,
  CaptureRowSet,
  CaptureScopeSpan,
  MediaCoverageRow,
} from "@/lib/types/capture";
import { sessionStartStartupFixture } from "../harness/claude-hook-fixtures";
import {
  TEST_SCOPE_ID,
  toProjectScopeInput,
} from "../capture-projector/_capture-fixtures";
import {
  FEATURE_EXTENSION,
  FEATURE_HOOKS,
  FEATURE_SNAPSHOTS,
} from "./_feature-scenario";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The projection the features read.
type FeatureProjection = {
  rows: CaptureRowSet;
  scopeSpan: CaptureScopeSpan;
};

type ComputeValuesInput = FeatureProjection & {
  capabilities: readonly CaptureCapability[];
};

type CoverageStretchInput = {
  stream: AssessmentRecordingStream;
  covered: boolean;
  fromMs: number;
  toMs: number;
};

// Each written metric's value, so a missing metric reads as an absent key.
type MetricValues = Partial<
  Record<CaptureMetricName, number | CaptureAnnotationValue | null>
>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCENARIO_STARTED_MS = Date.parse("2026-10-04T10:00:00.000Z");

const TEST_SESSION_RECORD_ID = "5d7c1b2a-3e4f-4a5b-8c6d-7e8f9a0b1c2d";

const RECORDING_METRICS: readonly CaptureMetricName[] = [
  CaptureMetricName.RecordingCoverageRatio,
  CaptureMetricName.UnrecordedPromptCount,
  CaptureMetricName.UnrecordedEditCount,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toCoverageRow({
  stream,
  covered,
  fromMs,
  toMs,
}: CoverageStretchInput): MediaCoverageRow {
  return {
    id: `coverage-${stream}-${fromMs}`,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: 1,
    recordingId: "recording-1",
    stream,
    covered,
    gapReason: covered ? null : RecordingGapReason.ShareStopped,
    startedAt: new Date(SCENARIO_STARTED_MS + fromMs),
    endedAt: new Date(SCENARIO_STARTED_MS + toMs),
  };
}

function toDisclosedCapabilities(
  disclosureVersion: AssessmentDisclosureVersion,
): CaptureCapability[] {
  return [
    CaptureSource.AgentHooks,
    CaptureSource.WorkingTreeSnapshot,
    CaptureSource.EditorExtension,
  ].flatMap((source) =>
    resolveStreamCapabilities({
      scopeKind: CaptureScopeKind.Assessment,
      source,
      disclosureVersion,
    }),
  );
}

async function projectFeatureScenario(): Promise<FeatureProjection> {
  const { rows, scopeSpan } = await projectScope(
    await toProjectScopeInput({
      hooks: FEATURE_HOOKS,
      snapshots: FEATURE_SNAPSHOTS,
      extension: FEATURE_EXTENSION,
    }),
  );
  return { rows, scopeSpan };
}

async function computeValues({
  rows,
  scopeSpan,
  capabilities,
}: ComputeValuesInput): Promise<MetricValues> {
  const annotations = await computeCaptureFeatures({
    scopeId: TEST_SCOPE_ID,
    sessionRecordId: null,
    rows,
    scopeSpan,
    capabilities,
  });
  return Object.fromEntries(
    annotations.flatMap(({ metricName, valueNumeric, value }) =>
      metricName === null ? [] : [[metricName, value ?? valueNumeric]],
    ),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeCaptureFeatures", () => {
  test("every metric reads the scope's rows", async () => {
    const values = await computeValues({
      ...(await projectFeatureScenario()),
      capabilities: Object.values(CaptureCapability),
    });
    expect(values).toEqual({
      [CaptureMetricName.PromptCount]: 2,
      [CaptureMetricName.MedianPromptGapMs]: 39_000,
      // The plan prompt's 58 characters and the follow-up's 25.
      [CaptureMetricName.MedianPromptChars]: 42,
      [CaptureMetricName.InterruptCount]: 0,
      [CaptureMetricName.FailedTurnCount]: 0,
      [CaptureMetricName.PlanModePromptCount]: 1,
      // The failed check, the applied edit and the Agent call; the refused edit never ran.
      [CaptureMetricName.ToolUseCount]: 3,
      [CaptureMetricName.PermissionPromptCount]: 1,
      [CaptureMetricName.CompactionCount]: 1,
      [CaptureMetricName.SubagentToolCallCount]: 1,
      [CaptureMetricName.SessionCount]: 1,
      [CaptureMetricName.SubagentCount]: 1,
      [CaptureMetricName.SubagentTypeCounts]: { Explore: 1 },
      [CaptureMetricName.RejectedEditCount]: 1,
      [CaptureMetricName.ModifiedEditCount]: 0,
      [CaptureMetricName.ManualLinesChanged]: 2,
      [CaptureMetricName.AttributedLineCoverage]: 1,
      // The applied edit's one line survives; the refused edit never landed.
      [CaptureMetricName.AgentLinesKept]: 1,
      [CaptureMetricName.AgentLinesRewritten]: 0,
      [CaptureMetricName.AgentLinesReverted]: 0,
      [CaptureMetricName.AgentLinesUnknown]: 0,
      [CaptureMetricName.ManualSaveCount]: 1,
      [CaptureMetricName.TerminalCommandCount]: 1,
      [CaptureMetricName.IdleMs]: 18_000,
      // The scope is open, so its span runs to the second Stop at 50s.
      [CaptureMetricName.ActiveMs]: 32_000,
      // The single file's view is part of the panel review, not a second one.
      [CaptureMetricName.DiffReviewMs]: 5_000,
      [CaptureMetricName.DiffReviewCount]: 1,
      [CaptureMetricName.ReviewAfterTurnRate]: 0.5,
    });
  });

  test("a V8 scope, with no editor extension stream, writes no editor metric", async () => {
    const values = await computeValues({
      ...(await projectFeatureScenario()),
      capabilities: toDisclosedCapabilities(AssessmentDisclosureVersion.V8),
    });
    expect(values).toHaveProperty(CaptureMetricName.ManualLinesChanged, 2);
    expect(values).not.toHaveProperty(CaptureMetricName.ManualSaveCount);
    expect(values).not.toHaveProperty(CaptureMetricName.ActiveMs);
    expect(values).not.toHaveProperty(CaptureMetricName.ReviewAfterTurnRate);
  });

  test("a V9 scope writes every editor metric", async () => {
    const values = await computeValues({
      ...(await projectFeatureScenario()),
      capabilities: toDisclosedCapabilities(AssessmentDisclosureVersion.V9),
    });
    expect(values).toMatchObject({
      [CaptureMetricName.ManualSaveCount]: 1,
      [CaptureMetricName.IdleMs]: 18_000,
      [CaptureMetricName.DiffReviewCount]: 1,
    });
  });

  test("a closed scope's active time runs to its close", async () => {
    const { rows } = await projectFeatureScenario();
    const values = await computeValues({
      rows,
      scopeSpan: {
        startedAt: new Date("2026-10-04T10:00:00.000Z"),
        endedAt: new Date("2026-10-04T10:01:40.000Z"),
      },
      capabilities: Object.values(CaptureCapability),
    });
    expect(values).toHaveProperty(CaptureMetricName.ActiveMs, 82_000);
  });

  test("a review shorter than the minimum dwell reviews no turn", async () => {
    const { rows, scopeSpan } = await projectFeatureScenario();
    const values = await computeValues({
      rows: {
        ...rows,
        humanActions: rows.humanActions.map((action) => ({
          ...action,
          durationMs: Math.min(action.durationMs ?? 0, 1_000),
        })),
      },
      scopeSpan,
      capabilities: Object.values(CaptureCapability),
    });
    expect(values).toHaveProperty(CaptureMetricName.ReviewAfterTurnRate, 0);
  });

  test("a V4 scope writes no row for what its hooks never reported", async () => {
    const values = await computeValues({
      ...(await projectFeatureScenario()),
      capabilities: toDisclosedCapabilities(AssessmentDisclosureVersion.V4),
    });
    expect(Object.keys(values).toSorted()).toEqual(
      [
        CaptureMetricName.PromptCount,
        CaptureMetricName.MedianPromptGapMs,
        CaptureMetricName.MedianPromptChars,
        CaptureMetricName.InterruptCount,
        CaptureMetricName.FailedTurnCount,
        CaptureMetricName.ToolUseCount,
        CaptureMetricName.SessionCount,
      ].toSorted(),
    );
  });

  test("a V6 scope, with no snapshots, writes no working-tree metric", async () => {
    const values = await computeValues({
      ...(await projectFeatureScenario()),
      capabilities: toDisclosedCapabilities(AssessmentDisclosureVersion.V6),
    });
    expect(values).toHaveProperty(CaptureMetricName.CompactionCount, 1);
    expect(values).toHaveProperty(CaptureMetricName.RejectedEditCount, 1);
    expect(values).not.toHaveProperty(CaptureMetricName.ManualLinesChanged);
    expect(values).not.toHaveProperty(CaptureMetricName.AttributedLineCoverage);
  });

  test("an empty denominator writes a row with a null value", async () => {
    const { rows, scopeSpan } = await projectScope(
      await toProjectScopeInput({
        hooks: [{ event: sessionStartStartupFixture, atMs: 0 }],
      }),
    );
    const values = await computeValues({
      rows,
      scopeSpan,
      capabilities: Object.values(CaptureCapability),
    });
    expect(values).toMatchObject({
      [CaptureMetricName.PromptCount]: 0,
      [CaptureMetricName.MedianPromptGapMs]: null,
      [CaptureMetricName.MedianPromptChars]: null,
      [CaptureMetricName.AttributedLineCoverage]: null,
      [CaptureMetricName.ReviewAfterTurnRate]: null,
    });
  });

  test("unattributed lines count as neither the candidate's nor attributed", async () => {
    const { rows, scopeSpan } = await projectFeatureScenario();
    const values = await computeValues({
      scopeSpan,
      rows: {
        ...rows,
        codeChanges: rows.codeChanges.map((change) =>
          change.origin === CodeChangeOrigin.Human
            ? { ...change, origin: CodeChangeOrigin.Unattributed }
            : change,
        ),
      },
      capabilities: Object.values(CaptureCapability),
    });
    expect(values).toMatchObject({
      [CaptureMetricName.ManualLinesChanged]: 0,
      [CaptureMetricName.AttributedLineCoverage]: 0.5,
    });
  });

  test("a recompute derives the same ids", async () => {
    const input = {
      scopeId: TEST_SCOPE_ID,
      sessionRecordId: null,
      ...(await projectFeatureScenario()),
      capabilities: Object.values(CaptureCapability),
    };
    const first = await computeCaptureFeatures(input);
    expect(await computeCaptureFeatures(input)).toEqual(first);
    expect(new Set(first.map(({ id }) => id)).size).toBe(first.length);
  });

  test("an agent change with no retention counts its lines as unknown", async () => {
    const { rows, scopeSpan } = await projectFeatureScenario();
    const unknown = await computeValues({
      scopeSpan,
      rows: {
        ...rows,
        codeChanges: rows.codeChanges.map((change) =>
          change.origin === CodeChangeOrigin.AgentTool &&
          change.status === CodeChangeStatus.Applied
            ? { ...change, keptLines: null }
            : change,
        ),
      },
      capabilities: Object.values(CaptureCapability),
    });
    expect(unknown).toMatchObject({
      [CaptureMetricName.AgentLinesKept]: 0,
      [CaptureMetricName.AgentLinesUnknown]: 1,
    });
  });

  test("retained lines sum over landed agent changes only", async () => {
    const { rows, scopeSpan } = await projectFeatureScenario();
    const values = await computeValues({
      scopeSpan,
      rows: {
        ...rows,
        codeChanges: rows.codeChanges.map((change) => ({
          ...change,
          keptLines: 3,
          rewrittenLines: 2,
          revertedLines: 1,
        })),
      },
      capabilities: Object.values(CaptureCapability),
    });
    // One applied agent edit; the human edit and the refused one never count.
    expect(values).toMatchObject({
      [CaptureMetricName.AgentLinesKept]: 3,
      [CaptureMetricName.AgentLinesRewritten]: 2,
      [CaptureMetricName.AgentLinesReverted]: 1,
      [CaptureMetricName.AgentLinesUnknown]: 0,
    });
  });

  test("a scope with no media coverage writes no recording metric", async () => {
    const values = await computeValues({
      ...(await projectFeatureScenario()),
      capabilities: Object.values(CaptureCapability),
    });
    for (const metricName of RECORDING_METRICS) {
      expect(values).not.toHaveProperty(metricName);
    }
  });

  test("recording metrics read screen gaps only, merging overlapping takes", async () => {
    const { rows, scopeSpan } = await projectFeatureScenario();
    const values = await computeValues({
      scopeSpan,
      rows: {
        ...rows,
        mediaCoverage: [
          {
            stream: AssessmentRecordingStream.Screen,
            covered: true,
            fromMs: 0,
            toMs: 30_000,
          },
          {
            stream: AssessmentRecordingStream.Screen,
            covered: true,
            fromMs: 20_000,
            toMs: 30_000,
          },
          {
            stream: AssessmentRecordingStream.Screen,
            covered: false,
            fromMs: 30_000,
            toMs: 50_000,
          },
          {
            stream: AssessmentRecordingStream.Camera,
            covered: false,
            fromMs: 0,
            toMs: 50_000,
          },
        ].map(toCoverageRow),
      },
      capabilities: Object.values(CaptureCapability),
    });
    // The 40s prompt and the 40s hand edit fall in the screen gap; the refused
    // edit at 41s never landed.
    expect(values).toMatchObject({
      [CaptureMetricName.RecordingCoverageRatio]: 0.6,
      [CaptureMetricName.UnrecordedPromptCount]: 1,
      [CaptureMetricName.UnrecordedEditCount]: 1,
    });
  });

  test("a live id stays as it was and a frozen id differs per record", async () => {
    const projection = await projectFeatureScenario();
    const input = {
      scopeId: TEST_SCOPE_ID,
      ...projection,
      capabilities: Object.values(CaptureCapability),
    };
    const live = await computeCaptureFeatures({
      ...input,
      sessionRecordId: null,
    });
    const frozen = await computeCaptureFeatures({
      ...input,
      sessionRecordId: TEST_SESSION_RECORD_ID,
    });
    const livePromptCount = live.find(
      ({ metricName }) => metricName === CaptureMetricName.PromptCount,
    );
    expect(livePromptCount?.id).toBe(
      await toCaptureRowId({
        namespace: CAPTURE_ANNOTATION_NAMESPACE,
        parts: [
          TEST_SCOPE_ID,
          CaptureAnnotationKind.Metric,
          CaptureMetricName.PromptCount,
          "1",
        ],
      }),
    );
    const liveIds = new Set(live.map(({ id }) => id));
    expect(frozen.some(({ id }) => liveIds.has(id))).toBe(false);
    expect(
      frozen.every(
        ({ sessionRecordId }) => sessionRecordId === TEST_SESSION_RECORD_ID,
      ),
    ).toBe(true);
    expect(frozen.map(({ metricName }) => metricName).toSorted()).toEqual(
      live.map(({ metricName }) => metricName).toSorted(),
    );
  });
});
