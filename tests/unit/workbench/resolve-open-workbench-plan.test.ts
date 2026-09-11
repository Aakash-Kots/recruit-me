import { describe, expect, test } from "vitest";
import { WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS } from "@/lib/constants/workbench";
import { OpenWorkbenchPlan, WorkbenchSandboxStatus } from "@/lib/enums/workbench";
import { resolveOpenWorkbenchPlan } from "@/lib/helpers/workbench/resolve-open-workbench-plan";
import type { LiveSandboxView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PlanCase = {
  name: string;
  liveSandbox: LiveSandboxView | null;
  expected: OpenWorkbenchPlan;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-10T12:00:00Z");

const PLAN_CASES: readonly PlanCase[] = [
  {
    name: "no live sandbox at all",
    liveSandbox: null,
    expected: OpenWorkbenchPlan.Create,
  },
  {
    name: "a creating row another opener is still working on",
    liveSandbox: {
      status: WorkbenchSandboxStatus.Creating,
      providerSandboxId: null,
      createdAt: new Date(NOW.getTime() - 1_000),
    },
    expected: OpenWorkbenchPlan.Report,
  },
  {
    name: "a creating row whose opener died before reaching the provider",
    liveSandbox: {
      status: WorkbenchSandboxStatus.Creating,
      providerSandboxId: null,
      createdAt: new Date(
        NOW.getTime() - WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS - 1_000,
      ),
    },
    expected: OpenWorkbenchPlan.RecreateStale,
  },
  {
    name: "a creating row that already has a box, however old",
    liveSandbox: {
      status: WorkbenchSandboxStatus.Creating,
      providerSandboxId: "e2b_1",
      createdAt: new Date(
        NOW.getTime() - WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS - 1_000,
      ),
    },
    expected: OpenWorkbenchPlan.Report,
  },
  {
    name: "a paused row",
    liveSandbox: {
      status: WorkbenchSandboxStatus.Paused,
      providerSandboxId: "e2b_1",
      createdAt: NOW,
    },
    expected: OpenWorkbenchPlan.Resume,
  },
  {
    name: "a running row",
    liveSandbox: {
      status: WorkbenchSandboxStatus.Running,
      providerSandboxId: "e2b_1",
      createdAt: NOW,
    },
    expected: OpenWorkbenchPlan.Verify,
  },
  {
    name: "a terminated row left behind by an earlier session",
    liveSandbox: {
      status: WorkbenchSandboxStatus.Terminated,
      providerSandboxId: "e2b_1",
      createdAt: NOW,
    },
    expected: OpenWorkbenchPlan.Create,
  },
  {
    name: "a failed row left behind by an earlier session",
    liveSandbox: {
      status: WorkbenchSandboxStatus.Failed,
      providerSandboxId: null,
      createdAt: NOW,
    },
    expected: OpenWorkbenchPlan.Create,
  },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveOpenWorkbenchPlan", () => {
  test.each(PLAN_CASES)("$name resolves to $expected", ({
    liveSandbox,
    expected,
  }) => {
    expect(resolveOpenWorkbenchPlan({ liveSandbox, now: NOW })).toBe(expected);
  });
});
