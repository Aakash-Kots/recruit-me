import { GuidedTourAdvance, TourPlacement } from "@/lib/enums/guided-tour";
import {
  TourCondition,
  TourStep,
  TourTarget,
  UserPrimaryIntent,
  WorkspaceMilestone,
} from "@/lib/enums/onboarding";
import type { GuidedTourStep } from "@/lib/types/guided-tour";
import type { TourStepDefinition } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Bumping this resets every browser's seen steps, so a reworked tour replays
// from whichever milestone each workspace has reached.
/** Version of the guided tour's step list stored in localStorage. */
export const TOUR_VERSION = 1;

/** localStorage key holding which tour steps this browser has seen. */
export const ONBOARDING_TOUR_STORAGE_KEY = "telos:onboarding-tour";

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
        target: TourTarget.SetupPublish,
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

// Steps 3 on spotlight the inspector the tile click opens, first whole, then
// part by part; each waits for its target, and one that never shows (a
// scorecard with no dimensions, a Watch button on Code) is skipped.
/** The first-visit walk through an assessment: the page, one eval tile, then the report it opens. */
export const EVAL_REVIEW_TOUR_STEPS: readonly GuidedTourStep[] = [
  {
    selector: `[data-tour="${TourTarget.AssessmentOverview}"]`,
    placement: TourPlacement.Left,
    advance: GuidedTourAdvance.Next,
    title: "Everything about this attempt",
    body: "How each eval scored the work, then what they delivered, their recording and follow-up.",
  },
  {
    selector: `[data-tour="${TourTarget.EvalTile}"]`,
    placement: TourPlacement.BottomStart,
    advance: GuidedTourAdvance.TargetClick,
    title: "Open an eval",
    body: "Each tile is one eval's verdict on the work. Click this one to read its full report.",
  },
  {
    selector: `[data-tour="${TourTarget.EvalReportColumn}"]`,
    placement: TourPlacement.RightCentred,
    advance: GuidedTourAdvance.Next,
    title: "The full report",
    body: "One eval's whole read of the work: its verdict, scores and findings, beside the evidence they cite.",
  },
  {
    selector: `[data-tour="${TourTarget.EvalReportVerdict}"]`,
    placement: TourPlacement.Right,
    advance: GuidedTourAdvance.Next,
    title: "The verdict",
    body: "Its one-line reason and how much of the work it actually saw. An eval still in calibration shows no level yet. An amber note means it only saw part.",
  },
  {
    selector: `[data-tour="${TourTarget.EvalReportScorecard}"]`,
    placement: TourPlacement.Right,
    advance: GuidedTourAdvance.Next,
    title: "Read dimension by dimension",
    body: "Each dimension gets a level, or for evals still in calibration, how often the candidate caught what mattered. Open a row for the full reasoning.",
  },
  {
    selector: `[data-tour="${TourTarget.EvalReportConcerns}"]`,
    placement: TourPlacement.Right,
    advance: GuidedTourAdvance.Next,
    title: "What to go and check",
    body: "Concerns, weakest first, then strengths; for Steering, the moments that mattered. Each cites the code, prompt or moment it rests on.",
  },
  {
    selector: `[data-tour="${TourTarget.IncidentWatch}"]`,
    placement: TourPlacement.Right,
    advance: GuidedTourAdvance.Next,
    title: "Watch the moment",
    body: "Opens their recording at this moment, so you can see what they did about it.",
  },
  {
    selector: `[data-tour="${TourTarget.EvalEvidencePane}"]`,
    placement: TourPlacement.Left,
    advance: GuidedTourAdvance.Next,
    title: "The evidence",
    body: "Click any citation chip and it opens here in full: the code, the prompt, or the recording at that moment.",
  },
  {
    selector: `[data-tour="${TourTarget.EvalInspectorTabs}"]`,
    placement: TourPlacement.Bottom,
    advance: GuidedTourAdvance.Next,
    title: "Move between evals",
    body: "Switch reports here, or press J and K. Close to get back to the page.",
  },
];
