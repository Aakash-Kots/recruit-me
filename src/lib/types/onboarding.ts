import type { TourPlacement } from "@/lib/enums/guided-tour";
import type {
  TourCondition,
  TourStep,
  TourTarget,
  UserPrimaryIntent,
  WorkspaceMilestone,
  WorkspaceSetupStage,
} from "@/lib/enums/onboarding";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The onboarding facts stored on a user, which the session user doesn't carry. */
export type UserOnboardingState = {
  /** Null until the account answers the /welcome picker. */
  primaryIntent: UserPrimaryIntent | null;
  tourDismissedAt: Date | null;
};

/** Input to resolveIntentHome. */
export type ResolveIntentHomeInput = {
  intent: UserPrimaryIntent;
  /** Already resolved by resolveSafeCallbackPath. */
  callbackPath: string;
};

/** What an intent card shows on the /welcome picker. */
export type IntentOptionCopy = {
  title: string;
  description: string;
};

/** What saving an intent learned along the way. */
export type SetPrimaryIntentResult = {
  hasWorkspace: boolean;
};

/** Where the picker navigates once the intent is saved. */
export type IntentChoiceResult = {
  destinationPath: string;
};

/** One beat of the workspace setup scene: what it builds and what the status line says. */
export type WorkspaceSetupStep = {
  stage: WorkspaceSetupStage;
  label: string;
};

/** How far a workspace has got through setup, read by the sidebar and the overview checklist. */
export type WorkspaceSetupProgress = {
  milestones: readonly WorkspaceMilestone[];
  isGithubConnected: boolean;
  /** At least one company document is past its upload and being read or ready. */
  hasCompanyContext: boolean;
};

/** Which setup facts a workspace has, before the milestone ladder is applied. */
export type WorkspaceSetupFlags = {
  hasRole: boolean;
  hasDraftAssessment: boolean;
  hasActiveAssessment: boolean;
  hasSentAssessment: boolean;
};

/** Input to resolveNavVisibility. */
export type ResolveNavVisibilityInput = {
  onboarding: UserOnboardingState;
  milestones: readonly WorkspaceMilestone[];
};

/** One popover in a tour step: what it spotlights and what it says. */
export type TourStepTarget = {
  target: TourTarget;
  placement: TourPlacement;
  title: string;
  body: string;
  /** Shown only while this holds; omitted means always. */
  onlyIf?: TourCondition;
};

/** A guided-tour step: who sees it, the milestone that fires it, and its popovers in order. */
export type TourStepDefinition = {
  step: TourStep;
  audience: UserPrimaryIntent;
  /** Null fires on the first visit. */
  firesWhen: WorkspaceMilestone | null;
  /** Once reached, the step no longer fires; null means it never expires. */
  expiresWhen: WorkspaceMilestone | null;
  targets: readonly TourStepTarget[];
};

/** The step the tour should play now, with only the popovers this viewer gets. */
export type PendingTourStep = {
  step: TourStep;
  targets: readonly TourStepTarget[];
};

/** Input to resolvePendingTourStep. */
export type ResolvePendingTourStepInput = {
  intent: UserPrimaryIntent;
  isDismissed: boolean;
  /** Hiring steps walk the workspace's creator through setup; teammates never get them. */
  isOwner: boolean;
  isGithubConnected: boolean;
  /** On mobile the sidebar is a closed sheet, so its popovers point at the menu button instead. */
  isMobile: boolean;
  milestones: readonly WorkspaceMilestone[];
  seenSteps: readonly TourStep[];
  /** Targets on screen right now; a step waits until all of its targets are. */
  mountedTargets: readonly TourTarget[];
};

/** The tour progress kept in this browser's localStorage. */
export type PersistedOnboardingTour = {
  /** Whose progress this is; another account signing in on the browser starts over. */
  userId: string | null;
  seenSteps: readonly string[];
};

/** Input to readSeenTourSteps. */
export type ReadSeenTourStepsInput = {
  persisted: PersistedOnboardingTour;
  userId: string;
};
