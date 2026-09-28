import { describe, expect, test } from "vitest";
import { WorkspaceMilestone } from "@/lib/enums/onboarding";
import { toWorkspaceMilestones } from "@/lib/helpers/onboarding/to-workspace-milestones";
import type { WorkspaceSetupFlags } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FRESH: WorkspaceSetupFlags = {
  hasRole: false,
  hasDraftAssessment: false,
  hasActiveAssessment: false,
  hasSentAssessment: false,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toWorkspaceMilestones", () => {
  test("a fresh workspace has reached nothing", () => {
    expect(toWorkspaceMilestones(FRESH)).toEqual([]);
  });

  test("each fact maps to its own milestone", () => {
    expect(
      toWorkspaceMilestones({
        ...FRESH,
        hasRole: true,
        hasDraftAssessment: true,
        hasActiveAssessment: true,
      }),
    ).toEqual([
      WorkspaceMilestone.HasRole,
      WorkspaceMilestone.HasDraftAssessment,
      WorkspaceMilestone.HasPublishedAssessment,
    ]);
  });

  test("a sent assessment keeps the published milestone after un-publishing", () => {
    expect(
      toWorkspaceMilestones({ ...FRESH, hasRole: true, hasSentAssessment: true }),
    ).toEqual([
      WorkspaceMilestone.HasRole,
      WorkspaceMilestone.HasPublishedAssessment,
      WorkspaceMilestone.HasSentAssessment,
    ]);
  });
});
