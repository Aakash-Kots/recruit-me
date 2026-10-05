import { describe, expect, test } from "vitest";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CaptureCapability, CaptureMetricName } from "@/lib/enums/capture";
import { CodeEditStatus } from "@/lib/enums/harness";
import { AgentProviderKind, SessionEventSource } from "@/lib/enums/workbench";
import { computeCaptureFeatures } from "@/lib/helpers/capture-features/compute-capture-features";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import { mapClaudeHookEvent } from "@/lib/helpers/harness/map-claude-hook-event";
import { computeActivityMetrics } from "@/lib/helpers/workbench/compute-activity-metrics";
import type { CaptureAnnotationValue } from "@/lib/types/capture";
import type {
  ActivityMetrics,
  StoredSessionEvent,
} from "@/lib/types/workbench";
import {
  atOffset,
  TEST_SCOPE_ID,
  toProjectScopeInput,
} from "../capture-projector/_capture-fixtures";
import { FEATURE_HOOKS, FEATURE_SNAPSHOTS } from "./_feature-scenario";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ComparedMetrics = Partial<
  Record<CaptureMetricName, number | CaptureAnnotationValue | null>
>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TOP_SESSION_ID = "top";
const WORKTREE_ID = "worktree-1";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Ingest gives each sub-agent its own session row, so its hooks are keyed apart;
// zero stop metrics and no compaction duration feed no compared field.
async function toStoredSessionEvents(): Promise<StoredSessionEvent[]> {
  const mapped = await Promise.all(
    FEATURE_HOOKS.map(({ event, atMs }) =>
      mapClaudeHookEvent({
        event,
        receivedAt: atOffset(atMs),
        provider: AgentProviderKind.ClaudeCode,
        agentSessionId:
          event.agent_id === undefined
            ? TOP_SESSION_ID
            : `sub:${event.agent_id}`,
        worktreeId: WORKTREE_ID,
        sessionTurnCount: 0,
        stopMetrics: { durationMs: 0, toolUseCount: 0 },
        compactionDurationMs: null,
        disclosureVersion: AssessmentDisclosureVersion.V8,
      }),
    ),
  );
  return mapped.flatMap(({ sessionEvents }, index) =>
    sessionEvents.map(
      ({ clientEventId: _clientEventId, occurredAt, ...sessionEvent }) =>
        ({
          ...sessionEvent,
          occurredAt: new Date(occurredAt),
          receivedAt: atOffset(FEATURE_HOOKS[index]?.atMs ?? 0),
        }) as StoredSessionEvent,
    ),
  );
}

async function computeTodaysMetrics(): Promise<ActivityMetrics> {
  const subagentTypeBySessionId = new Map(
    FEATURE_HOOKS.flatMap(({ event }) =>
      event.agent_id === undefined
        ? []
        : [[`sub:${event.agent_id}`, event.agent_type ?? null] as const],
    ),
  );
  return computeActivityMetrics({
    events: await toStoredSessionEvents(),
    countedCommitShas: [],
    sessionCount: 1,
    subagentTypeBySessionId,
    worktreeCount: 1,
    presentSources: [SessionEventSource.Harness],
    heartbeatSources: [],
    // The ledger the scenario's two edit tool calls leave: one applied, one refused.
    codeEditStatusCounts: [
      { status: CodeEditStatus.Applied, count: 1 },
      { status: CodeEditStatus.Rejected, count: 1 },
    ],
    disclosureVersion: AssessmentDisclosureVersion.V8,
  });
}

async function computeLiveMetrics(): Promise<ComparedMetrics> {
  const { rows, scopeSpan } = await projectScope(
    await toProjectScopeInput({
      hooks: FEATURE_HOOKS,
      snapshots: FEATURE_SNAPSHOTS,
    }),
  );
  const annotations = await computeCaptureFeatures({
    scopeId: TEST_SCOPE_ID,
    sessionRecordId: null,
    rows,
    scopeSpan,
    capabilities: Object.values(CaptureCapability),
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

describe("live rule metrics against today's activity rollup", () => {
  test("the same hooks give the same values, bar the asserted differences", async () => {
    const today = await computeTodaysMetrics();
    const live = await computeLiveMetrics();
    const todaysMedianGap = today.medianPromptGapMs;

    expect(live).toMatchObject({
      [CaptureMetricName.PromptCount]: today.promptCount,
      [CaptureMetricName.MedianPromptGapMs]:
        todaysMedianGap === null ? null : Math.round(todaysMedianGap),
      [CaptureMetricName.MedianPromptChars]: today.medianPromptChars,
      [CaptureMetricName.InterruptCount]: today.interruptCount,
      [CaptureMetricName.FailedTurnCount]: today.failedTurnCount,
      [CaptureMetricName.PlanModePromptCount]: today.planModePromptCount,
      [CaptureMetricName.ToolUseCount]: today.toolUseCount,
      [CaptureMetricName.PermissionPromptCount]: today.permissionPromptCount,
      [CaptureMetricName.CompactionCount]: today.compactionCount,
      [CaptureMetricName.SubagentToolCallCount]: today.subagentToolCallCount,
      [CaptureMetricName.SessionCount]: today.sessionCount,
      [CaptureMetricName.SubagentCount]: today.subagentCount,
      [CaptureMetricName.SubagentTypeCounts]: today.subagentTypeCounts,
      [CaptureMetricName.RejectedEditCount]: today.rejectedEditCount,
      [CaptureMetricName.ModifiedEditCount]: today.modifiedEditCount,
    });
  });

  test("hand edits count only in L1, which has snapshots to see them", async () => {
    const today = await computeTodaysMetrics();
    const live = await computeLiveMetrics();
    expect(today.manualLinesChanged).toBe(0);
    expect(live).toMatchObject({
      [CaptureMetricName.ManualLinesChanged]: 2,
      [CaptureMetricName.AttributedLineCoverage]: 1,
    });
  });
});
