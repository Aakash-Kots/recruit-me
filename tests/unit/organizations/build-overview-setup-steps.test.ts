import { describe, expect, test } from "vitest";
import { WorkspaceMilestone } from "@/lib/enums/onboarding";
import {
  OverviewSetupStepKey,
  OverviewSetupStepState,
} from "@/lib/enums/organizations";
import { buildOverviewSetupSteps } from "@/lib/helpers/organizations/build-overview-setup-steps";
import type { BuildOverviewSetupStepsInput } from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetupStepsFixtureInput = {
  milestones?: readonly WorkspaceMilestone[];
  isGithubConnected?: boolean;
  isManager?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WITH_ROLE = [WorkspaceMilestone.HasRole];

const WITH_PUBLISHED = [
  WorkspaceMilestone.HasRole,
  WorkspaceMilestone.HasPublishedAssessment,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Checklist input for a workspace at these milestones; a fresh manager's view by default. */
function buildInput({
  milestones = [],
  isGithubConnected = false,
  isManager = true,
}: SetupStepsFixtureInput): BuildOverviewSetupStepsInput {
  return { progress: { milestones, isGithubConnected }, isManager };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOverviewSetupSteps", () => {
  test("starts a fresh workspace on creating a role, with GitHub open and the rest locked", () => {
    expect(buildOverviewSetupSteps(buildInput({}))).toEqual([
      { key: OverviewSetupStepKey.CreateRole, state: OverviewSetupStepState.Next },
      { key: OverviewSetupStepKey.AddAssessment, state: OverviewSetupStepState.Locked },
      { key: OverviewSetupStepKey.ConnectGithub, state: OverviewSetupStepState.Open },
      { key: OverviewSetupStepKey.SendAssessment, state: OverviewSetupStepState.Locked },
    ]);
  });

  test("moves next to adding an assessment once a role exists", () => {
    const states = buildOverviewSetupSteps(buildInput({ milestones: WITH_ROLE })).map(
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
      buildOverviewSetupSteps(buildInput({ isGithubConnected: true })),
    ).toEqual([
      { key: OverviewSetupStepKey.ConnectGithub, state: OverviewSetupStepState.Done },
      { key: OverviewSetupStepKey.CreateRole, state: OverviewSetupStepState.Next },
      { key: OverviewSetupStepKey.AddAssessment, state: OverviewSetupStepState.Locked },
      { key: OverviewSetupStepKey.SendAssessment, state: OverviewSetupStepState.Locked },
    ]);
  });

  test("keeps sending locked until both a published assessment and GitHub are in place", () => {
    const withoutGithub = buildOverviewSetupSteps(
      buildInput({ milestones: WITH_PUBLISHED }),
    );
    expect(withoutGithub.map((step) => step.state)).toEqual([
      OverviewSetupStepState.Done,
      OverviewSetupStepState.Done,
      OverviewSetupStepState.Next,
      OverviewSetupStepState.Locked,
    ]);

    const ready = buildOverviewSetupSteps(
      buildInput({ milestones: WITH_PUBLISHED, isGithubConnected: true }),
    );
    expect(ready.at(-1)?.state).toBe(OverviewSetupStepState.Next);
  });

  test("hands a plain member the manager-only steps as asks rather than actions", () => {
    const states = buildOverviewSetupSteps(
      buildInput({ milestones: WITH_ROLE, isManager: false }),
    ).map((step) => step.state);
    expect(states).toEqual([
      OverviewSetupStepState.Done,
      OverviewSetupStepState.NeedsManager,
      OverviewSetupStepState.NeedsManager,
      OverviewSetupStepState.Locked,
    ]);
  });

  test("marks nothing next once every step is done", () => {
    const steps = buildOverviewSetupSteps(
      buildInput({
        milestones: [...WITH_PUBLISHED, WorkspaceMilestone.HasSentAssessment],
        isGithubConnected: true,
      }),
    );
    expect(steps.every((step) => step.state === OverviewSetupStepState.Done)).toBe(true);
  });
});
