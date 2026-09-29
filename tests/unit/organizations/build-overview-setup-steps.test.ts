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
  hasCompanyContext?: boolean;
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
  hasCompanyContext = false,
  isManager = true,
}: SetupStepsFixtureInput): BuildOverviewSetupStepsInput {
  return {
    progress: { milestones, isGithubConnected, hasCompanyContext },
    isManager,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildOverviewSetupSteps", () => {
  test("starts a fresh workspace on creating a role, with GitHub and company context open and the rest locked", () => {
    expect(buildOverviewSetupSteps(buildInput({}))).toEqual([
      { key: OverviewSetupStepKey.CreateRole, state: OverviewSetupStepState.Next },
      { key: OverviewSetupStepKey.AddAssessment, state: OverviewSetupStepState.Locked },
      { key: OverviewSetupStepKey.ConnectGithub, state: OverviewSetupStepState.Open },
      { key: OverviewSetupStepKey.SendAssessment, state: OverviewSetupStepState.Locked },
      { key: OverviewSetupStepKey.AddCompanyContext, state: OverviewSetupStepState.Open },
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
      OverviewSetupStepState.Open,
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
      { key: OverviewSetupStepKey.AddCompanyContext, state: OverviewSetupStepState.Open },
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
      OverviewSetupStepState.Open,
    ]);

    const ready = buildOverviewSetupSteps(
      buildInput({ milestones: WITH_PUBLISHED, isGithubConnected: true }),
    );
    expect(
      ready.find((step) => step.key === OverviewSetupStepKey.SendAssessment)?.state,
    ).toBe(OverviewSetupStepState.Next);
  });

  test("never makes company context next while sending is takeable", () => {
    const steps = buildOverviewSetupSteps(
      buildInput({ milestones: WITH_PUBLISHED, isGithubConnected: true }),
    );
    expect(steps.at(-1)).toEqual({
      key: OverviewSetupStepKey.AddCompanyContext,
      state: OverviewSetupStepState.Open,
    });
  });

  test("marks company context done once a document is in", () => {
    const steps = buildOverviewSetupSteps(buildInput({ hasCompanyContext: true }));
    expect(steps[0]).toEqual({
      key: OverviewSetupStepKey.AddCompanyContext,
      state: OverviewSetupStepState.Done,
    });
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
      OverviewSetupStepState.NeedsManager,
    ]);
  });

  test("offers company context as next only once the required steps are done", () => {
    const steps = buildOverviewSetupSteps(
      buildInput({
        milestones: [...WITH_PUBLISHED, WorkspaceMilestone.HasSentAssessment],
        isGithubConnected: true,
      }),
    );
    expect(steps.at(-1)).toEqual({
      key: OverviewSetupStepKey.AddCompanyContext,
      state: OverviewSetupStepState.Next,
    });
  });

  test("marks nothing next once every step is done", () => {
    const steps = buildOverviewSetupSteps(
      buildInput({
        milestones: [...WITH_PUBLISHED, WorkspaceMilestone.HasSentAssessment],
        isGithubConnected: true,
        hasCompanyContext: true,
      }),
    );
    expect(steps.every((step) => step.state === OverviewSetupStepState.Done)).toBe(true);
  });
});
