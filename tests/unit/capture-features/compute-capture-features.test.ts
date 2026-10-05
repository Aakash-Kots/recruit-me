import { describe, expect, test } from "vitest";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureCapability,
  CaptureMetricName,
  CaptureScopeKind,
  CaptureSource,
  CodeChangeOrigin,
} from "@/lib/enums/capture";
import { resolveStreamCapabilities } from "@/lib/helpers/capture/resolve-stream-capabilities";
import { computeCaptureFeatures } from "@/lib/helpers/capture-features/compute-capture-features";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import type {
  CaptureAnnotationValue,
  CaptureRowSet,
  CaptureScopeSpan,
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

// Each written metric's value, so a missing metric reads as an absent key.
type MetricValues = Partial<
  Record<CaptureMetricName, number | CaptureAnnotationValue | null>
>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toDisclosedCapabilities(
  disclosureVersion: AssessmentDisclosureVersion,
): CaptureCapability[] {
  return [
    CaptureSource.AgentHooks,
    CaptureSource.WorkingTreeSnapshot,
    CaptureSource.EditorExtension,
  ].flatMap(
    (source) =>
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
      ...(await projectFeatureScenario()),
      capabilities: Object.values(CaptureCapability),
    };
    const first = await computeCaptureFeatures(input);
    expect(await computeCaptureFeatures(input)).toEqual(first);
    expect(new Set(first.map(({ id }) => id)).size).toBe(first.length);
  });
});
