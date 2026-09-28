import { describe, expect, test } from "vitest";
import { TourPlacement } from "@/lib/enums/guided-tour";
import {
  TourStep,
  TourTarget,
  UserPrimaryIntent,
  WorkspaceMilestone,
} from "@/lib/enums/onboarding";
import { resolvePendingTourStep } from "@/lib/helpers/onboarding/resolve-pending-tour-step";
import type { ResolvePendingTourStepInput } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FRESH_OWNER: ResolvePendingTourStepInput = {
  intent: UserPrimaryIntent.Hiring,
  isDismissed: false,
  isOwner: true,
  isGithubConnected: false,
  isMobile: false,
  milestones: [],
  seenSteps: [],
  mountedTargets: Object.values(TourTarget),
};

const PUBLISHED_MILESTONES = [
  WorkspaceMilestone.HasRole,
  WorkspaceMilestone.HasDraftAssessment,
  WorkspaceMilestone.HasPublishedAssessment,
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolvePendingTourStep", () => {
  test("a fresh owner starts with the create-role step", () => {
    expect(resolvePendingTourStep(FRESH_OWNER)?.step).toBe(TourStep.CompanyStart);
  });

  test("creating a role expires the start step and reveals roles", () => {
    expect(
      resolvePendingTourStep({
        ...FRESH_OWNER,
        milestones: [WorkspaceMilestone.HasRole],
      })?.step,
    ).toBe(TourStep.RolesRevealed);
  });

  test("seen steps are skipped in favour of the next one", () => {
    expect(
      resolvePendingTourStep({
        ...FRESH_OWNER,
        milestones: [
          WorkspaceMilestone.HasRole,
          WorkspaceMilestone.HasDraftAssessment,
        ],
        seenSteps: [TourStep.RolesRevealed],
      })?.step,
    ).toBe(TourStep.AssessmentDraft);
  });

  test("publishing expires the draft step even if it was never seen", () => {
    expect(
      resolvePendingTourStep({
        ...FRESH_OWNER,
        milestones: PUBLISHED_MILESTONES,
        seenSteps: [TourStep.RolesRevealed],
      })?.step,
    ).toBe(TourStep.SearchRevealed);
  });

  test("teammates who aren't the owner are never spotlit", () => {
    expect(resolvePendingTourStep({ ...FRESH_OWNER, isOwner: false })).toBeNull();
  });

  test("a dismissed tour resolves nothing", () => {
    expect(
      resolvePendingTourStep({ ...FRESH_OWNER, isDismissed: true }),
    ).toBeNull();
  });

  test.each([
    [false, [TourTarget.NavSearch, TourTarget.CopilotCard, TourTarget.NavSettings]],
    [true, [TourTarget.NavSearch, TourTarget.CopilotCard]],
  ])(
    "with GitHub connected %s, the search step points at %j",
    (isGithubConnected, targets) => {
      expect(
        resolvePendingTourStep({
          ...FRESH_OWNER,
          isGithubConnected,
          milestones: PUBLISHED_MILESTONES,
          seenSteps: [TourStep.RolesRevealed],
        })?.targets.map(({ target }) => target),
      ).toEqual(targets);
    },
  );

  test("a step waits until its page target is on screen", () => {
    expect(
      resolvePendingTourStep({
        ...FRESH_OWNER,
        milestones: [WorkspaceMilestone.HasRole],
        mountedTargets: [TourTarget.NavRoles],
      }),
    ).toBeNull();
  });

  test("a waiting step doesn't block a later step whose targets are on screen", () => {
    expect(
      resolvePendingTourStep({
        ...FRESH_OWNER,
        milestones: PUBLISHED_MILESTONES,
        mountedTargets: [
          TourTarget.NavRoles,
          TourTarget.NavSearch,
          TourTarget.CopilotCard,
          TourTarget.NavSettings,
        ],
      })?.step,
    ).toBe(TourStep.SearchRevealed);
  });

  test("on mobile, sidebar targets point at the menu button", () => {
    expect(
      resolvePendingTourStep({
        ...FRESH_OWNER,
        isMobile: true,
        milestones: [WorkspaceMilestone.HasRole],
        mountedTargets: [TourTarget.SidebarTrigger, TourTarget.RoleAddAssessment],
      })?.targets.map(({ target, placement }) => [target, placement]),
    ).toEqual([
      [TourTarget.SidebarTrigger, TourPlacement.BottomStart],
      [TourTarget.RoleAddAssessment, TourPlacement.BottomEnd],
    ]);
  });

  test("an assessment-intent user gets the candidate welcome", () => {
    expect(
      resolvePendingTourStep({
        ...FRESH_OWNER,
        intent: UserPrimaryIntent.Assessment,
        isOwner: false,
      })?.step,
    ).toBe(TourStep.CandidateWelcome);
  });

  test("an assessment-intent user never gets hiring steps", () => {
    expect(
      resolvePendingTourStep({
        ...FRESH_OWNER,
        intent: UserPrimaryIntent.Assessment,
        milestones: PUBLISHED_MILESTONES,
        seenSteps: [TourStep.CandidateWelcome],
      }),
    ).toBeNull();
  });
});
