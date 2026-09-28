import { TourPlacement } from "@/lib/enums/guided-tour";
import {
  TourCondition,
  TourStep,
  TourTarget,
  UserPrimaryIntent,
  WorkspaceMilestone,
} from "@/lib/enums/onboarding";
import type { TourStepDefinition } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Bumping this resets every browser's seen steps, so a reworked tour replays
// from whichever milestone each workspace has reached.
/** Version of the guided tour's step list stored in localStorage. */
export const TOUR_VERSION = 1;

/** localStorage key holding which tour steps this browser has seen. */
export const ONBOARDING_TOUR_STORAGE_KEY = "recruit-me:onboarding-tour";

/** Targets inside the sidebar, which on mobile is a closed sheet. */
export const SIDEBAR_TOUR_TARGETS: readonly TourTarget[] = [
  TourTarget.CopilotCard,
  TourTarget.NavRoles,
  TourTarget.NavCandidates,
  TourTarget.NavAssessments,
  TourTarget.NavSearch,
  TourTarget.NavSettings,
  TourTarget.NavGithub,
];

/** Every guided-tour step, in the order they fire. */
export const ONBOARDING_TOUR_STEPS: readonly TourStepDefinition[] = [
  {
    step: TourStep.CompanyStart,
    audience: UserPrimaryIntent.Hiring,
    firesWhen: null,
    expiresWhen: WorkspaceMilestone.HasRole,
    targets: [
      {
        target: TourTarget.SetupCreateRole,
        placement: TourPlacement.Bottom,
        title: "Start with a role",
        body: "Every assessment belongs to one. Name the position you're hiring for.",
      },
    ],
  },
  {
    step: TourStep.RolesRevealed,
    audience: UserPrimaryIntent.Hiring,
    firesWhen: WorkspaceMilestone.HasRole,
    expiresWhen: null,
    targets: [
      {
        target: TourTarget.NavRoles,
        placement: TourPlacement.Right,
        title: "Your roles live here",
        body: "Each role holds its assessments and the candidates taking them.",
      },
      {
        target: TourTarget.RoleAddAssessment,
        placement: TourPlacement.BottomEnd,
        title: "Add an assessment",
        body: "Add the assessment candidates for this role will take.",
      },
    ],
  },
  {
    step: TourStep.AssessmentDraft,
    audience: UserPrimaryIntent.Hiring,
    firesWhen: WorkspaceMilestone.HasDraftAssessment,
    expiresWhen: WorkspaceMilestone.HasPublishedAssessment,
    targets: [
      {
        target: TourTarget.StudioPublish,
        placement: TourPlacement.BottomEnd,
        title: "Publish when it's ready",
        body: "It's a draft. Publish it so you can send it.",
      },
    ],
  },
  {
    step: TourStep.SearchRevealed,
    audience: UserPrimaryIntent.Hiring,
    firesWhen: WorkspaceMilestone.HasPublishedAssessment,
    expiresWhen: null,
    targets: [
      {
        target: TourTarget.NavSearch,
        placement: TourPlacement.Right,
        title: "Find candidates",
        body: "Search for people and send them your assessment.",
      },
      {
        target: TourTarget.CopilotCard,
        placement: TourPlacement.Right,
        title: "Or ask Copilot",
        body: "Copilot can find candidates and send it for you.",
      },
      {
        target: TourTarget.NavSettings,
        placement: TourPlacement.Right,
        title: "Connect GitHub first",
        body: "Sending needs it: each candidate's repo is created in your GitHub organisation.",
        onlyIf: TourCondition.GithubNotConnected,
      },
    ],
  },
  {
    step: TourStep.AssessmentsRevealed,
    audience: UserPrimaryIntent.Hiring,
    firesWhen: WorkspaceMilestone.HasSentAssessment,
    expiresWhen: null,
    targets: [
      {
        target: TourTarget.NavAssessments,
        placement: TourPlacement.Right,
        title: "Track your assessments",
        body: "Every assessment you've sent, and how far each candidate has got.",
      },
      {
        target: TourTarget.NavCandidates,
        placement: TourPlacement.Right,
        title: "Your candidates",
        body: "Everyone you've sent an assessment to.",
      },
    ],
  },
  {
    step: TourStep.CandidateWelcome,
    audience: UserPrimaryIntent.Assessment,
    firesWhen: null,
    expiresWhen: null,
    targets: [
      {
        target: TourTarget.NavAssessments,
        placement: TourPlacement.Right,
        title: "Your assessments",
        body: "Invites from companies arrive here.",
      },
      {
        target: TourTarget.NavGithub,
        placement: TourPlacement.Right,
        title: "Connect GitHub",
        body: "You'll need it to accept an assessment.",
      },
    ],
  },
];
