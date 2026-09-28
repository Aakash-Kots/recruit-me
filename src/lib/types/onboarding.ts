import type {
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
