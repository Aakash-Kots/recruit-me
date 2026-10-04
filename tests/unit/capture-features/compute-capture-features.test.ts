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
} from "@/lib/types/capture";
import { sessionStartStartupFixture } from "../harness/claude-hook-fixtures";
import {
  TEST_SCOPE_ID,
  toProjectScopeInput,
} from "../capture-projector/_capture-fixtures";
import { FEATURE_HOOKS, FEATURE_SNAPSHOTS } from "./_feature-scenario";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ComputeValuesInput = {
  rows: CaptureRowSet;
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
  return [CaptureSource.AgentHooks, CaptureSource.WorkingTreeSnapshot].flatMap(
    (source) =>
      resolveStreamCapabilities({
        scopeKind: CaptureScopeKind.Assessment,
        source,
        disclosureVersion,
      }),
  );
}

async function projectFeatureScenario(): Promise<CaptureRowSet> {
  const { rows } = await projectScope(
    await toProjectScopeInput({
      hooks: FEATURE_HOOKS,
      snapshots: FEATURE_SNAPSHOTS,
    }),
  );
  return rows;
}

async function computeValues({
  rows,
  capabilities,
}: ComputeValuesInput): Promise<MetricValues> {
  const annotations = await computeCaptureFeatures({
    scopeId: TEST_SCOPE_ID,
    rows,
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
      rows: await projectFeatureScenario(),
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
    });
  });

  test("a V4 scope writes no row for what its hooks never reported", async () => {
    const values = await computeValues({
      rows: await projectFeatureScenario(),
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
      rows: await projectFeatureScenario(),
      capabilities: toDisclosedCapabilities(AssessmentDisclosureVersion.V6),
    });
    expect(values).toHaveProperty(CaptureMetricName.CompactionCount, 1);
    expect(values).toHaveProperty(CaptureMetricName.RejectedEditCount, 1);
    expect(values).not.toHaveProperty(CaptureMetricName.ManualLinesChanged);
    expect(values).not.toHaveProperty(CaptureMetricName.AttributedLineCoverage);
  });

  test("an empty denominator writes a row with a null value", async () => {
    const { rows } = await projectScope(
      await toProjectScopeInput({
        hooks: [{ event: sessionStartStartupFixture, atMs: 0 }],
      }),
    );
    const values = await computeValues({
      rows,
      capabilities: Object.values(CaptureCapability),
    });
    expect(values).toMatchObject({
      [CaptureMetricName.PromptCount]: 0,
      [CaptureMetricName.MedianPromptGapMs]: null,
      [CaptureMetricName.MedianPromptChars]: null,
      [CaptureMetricName.AttributedLineCoverage]: null,
    });
  });

  test("unattributed lines count as neither the candidate's nor attributed", async () => {
    const rows = await projectFeatureScenario();
    const values = await computeValues({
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
    const rows = await projectFeatureScenario();
    const input = {
      scopeId: TEST_SCOPE_ID,
      rows,
      capabilities: Object.values(CaptureCapability),
    };
    const first = await computeCaptureFeatures(input);
    expect(await computeCaptureFeatures(input)).toEqual(first);
    expect(new Set(first.map(({ id }) => id)).size).toBe(first.length);
  });
});
