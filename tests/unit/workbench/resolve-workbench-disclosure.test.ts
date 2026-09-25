import { describe, expect, test } from "vitest";
import {
  AssessmentDisclosureVersion,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { SessionEventSource, WorkbenchDisclosureKind } from "@/lib/enums/workbench";
import { computeWorkbenchMetrics } from "@/lib/helpers/workbench/compute-workbench-metrics";
import { resolveWorkbenchDisclosure } from "@/lib/helpers/workbench/resolve-workbench-disclosure";
import type {
  ResolveWorkbenchDisclosureInput,
  WorkbenchMetrics,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const METRICS: WorkbenchMetrics = computeWorkbenchMetrics({
  events: [],
  prompts: [],
  countedCommitShas: [],
  sessionCount: 1,
  subagentTypeBySessionId: new Map(),
  worktreeCount: 1,
  presentSources: [SessionEventSource.Harness],
  heartbeatSources: [],
  codeEditStatusCounts: [],
  disclosureVersion: AssessmentDisclosureVersion.V5,
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function inputOf(
  overrides: Partial<ResolveWorkbenchDisclosureInput>,
): ResolveWorkbenchDisclosureInput {
  return {
    audience: DashboardAudience.Business,
    status: AssessmentStatus.Submitted,
    metrics: null,
    hasActivity: false,
    prompts: [],
    sessions: [],
    reasoning: null,
    captureConfigChange: null,
    midSessionSettingsChange: null,
    snapshotsUnavailable: false,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveWorkbenchDisclosure", () => {
  // Own-harness has no sandbox row, so absence of activity — not absence of a
  // sandbox — is what renders the empty state.
  test("no metrics and no activity renders the no-activity state", () => {
    expect(
      resolveWorkbenchDisclosure(inputOf({ metrics: null, hasActivity: false })),
    ).toEqual({ kind: WorkbenchDisclosureKind.NoActivity });
  });

  test("activity before the first rollup still renders the panel", () => {
    expect(
      resolveWorkbenchDisclosure(
        inputOf({ metrics: null, hasActivity: true }),
      ).kind,
    ).toBe(WorkbenchDisclosureKind.Available);
  });

  test("a metrics row renders the panel even with no other activity signal", () => {
    expect(
      resolveWorkbenchDisclosure(
        inputOf({ metrics: METRICS, hasActivity: false }),
      ).kind,
    ).toBe(WorkbenchDisclosureKind.Available);
  });
});
