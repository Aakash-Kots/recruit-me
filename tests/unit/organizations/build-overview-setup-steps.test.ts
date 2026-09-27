import { describe, expect, test } from "vitest";
import {
  OverviewSetupStepKey,
  OverviewSetupStepState,
} from "@/lib/enums/organizations";
import { buildOverviewSetupSteps } from "@/lib/helpers/organizations/build-overview-setup-steps";
import type { BuildOverviewSetupStepsInput } from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FRESH_WORKSPACE: BuildOverviewSetupStepsInput = {
  hasRole: false,
  hasActiveRoleAssessment: false,
  isGithubConnected: false,
  hasSentAssessment: false,
  isManager: true,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOverviewSetupSteps", () => {
  test("starts a fresh workspace on creating a role, with GitHub open and the rest locked", () => {
    expect(buildOverviewSetupSteps(FRESH_WORKSPACE)).toEqual([
      { key: OverviewSetupStepKey.CreateRole, state: OverviewSetupStepState.Next },
      { key: OverviewSetupStepKey.AddAssessment, state: OverviewSetupStepState.Locked },
      { key: OverviewSetupStepKey.ConnectGithub, state: OverviewSetupStepState.Open },
      { key: OverviewSetupStepKey.SendAssessment, state: OverviewSetupStepState.Locked },
    ]);
  });

  test("moves next to adding an assessment once a role exists", () => {
    const states = buildOverviewSetupSteps({ ...FRESH_WORKSPACE, hasRole: true }).map(
      (step) => step.state,
    );
    expect(states).toEqual([
      OverviewSetupStepState.Done,
      OverviewSetupStepState.Next,
      OverviewSetupStepState.Open,
      OverviewSetupStepState.Locked,
    ]);
  });

  test("lifts done steps to the top while the rest keep their order", () => {
    expect(
      buildOverviewSetupSteps({ ...FRESH_WORKSPACE, isGithubConnected: true }),
    ).toEqual([
      { key: OverviewSetupStepKey.ConnectGithub, state: OverviewSetupStepState.Done },
      { key: OverviewSetupStepKey.CreateRole, state: OverviewSetupStepState.Next },
      { key: OverviewSetupStepKey.AddAssessment, state: OverviewSetupStepState.Locked },
      { key: OverviewSetupStepKey.SendAssessment, state: OverviewSetupStepState.Locked },
    ]);
  });

  test("keeps sending locked until both a published assessment and GitHub are in place", () => {
    const withoutGithub = buildOverviewSetupSteps({
      ...FRESH_WORKSPACE,
      hasRole: true,
      hasActiveRoleAssessment: true,
    });
    expect(withoutGithub.map((step) => step.state)).toEqual([
      OverviewSetupStepState.Done,
      OverviewSetupStepState.Done,
      OverviewSetupStepState.Next,
      OverviewSetupStepState.Locked,
    ]);

    const ready = buildOverviewSetupSteps({
      ...FRESH_WORKSPACE,
      hasRole: true,
      hasActiveRoleAssessment: true,
      isGithubConnected: true,
    });
    expect(ready.at(-1)?.state).toBe(OverviewSetupStepState.Next);
  });

  test("hands a plain member the manager-only steps as asks rather than actions", () => {
    const states = buildOverviewSetupSteps({
      ...FRESH_WORKSPACE,
      hasRole: true,
      isManager: false,
    }).map((step) => step.state);
    expect(states).toEqual([
      OverviewSetupStepState.Done,
      OverviewSetupStepState.NeedsManager,
      OverviewSetupStepState.NeedsManager,
      OverviewSetupStepState.Locked,
    ]);
  });

  test("marks nothing next once every step is done", () => {
    const steps = buildOverviewSetupSteps({
      hasRole: true,
      hasActiveRoleAssessment: true,
      isGithubConnected: true,
      hasSentAssessment: true,
      isManager: true,
    });
    expect(steps.every((step) => step.state === OverviewSetupStepState.Done)).toBe(true);
  });
});
