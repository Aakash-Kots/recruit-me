import {
  OrgOnboardingStep,
  UserPrimaryIntent,
  WorkspaceSetupStage,
} from "@/lib/enums/onboarding";
import { AppRoute } from "@/lib/enums/routes";
import type {
  IntentOptionCopy,
  WorkspaceSetupStep,
} from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// OrgRoot rather than OrgNew: /org already sends anyone without a workspace
// to /org/new, and a hiring user who has one belongs in it.
/** Where each intent lands when no callback was asked for. */
export const INTENT_HOME_ROUTES: Record<UserPrimaryIntent, AppRoute> = {
  [UserPrimaryIntent.Hiring]: AppRoute.OrgRoot,
  [UserPrimaryIntent.Assessment]: AppRoute.Assessments,
};

/** Order the intent cards appear in on the /welcome picker. */
export const INTENT_OPTION_ORDER: readonly UserPrimaryIntent[] = [
  UserPrimaryIntent.Hiring,
  UserPrimaryIntent.Assessment,
];

/** Title and one-line promise of each intent card. */
export const INTENT_OPTION_COPY: Record<UserPrimaryIntent, IntentOptionCopy> = {
  [UserPrimaryIntent.Hiring]: {
    title: "Hiring",
    description:
      "Set up a workspace, create a role and send candidates a real assessment.",
  },
  [UserPrimaryIntent.Assessment]: {
    title: "Taking an assessment",
    description:
      "See the assessments companies have sent you and start when you're ready.",
  },
};

/** Heading of the /welcome picker. */
export const WELCOME_HEADING = "What are you here for?";

/** Line under the /welcome heading. */
export const WELCOME_SUBHEADING =
  "Pick one so we can take you to the right place. You'll still have a candidate profile either way.";

/** The setup scene's beats, in the order its status line cycles through them. */
export const WORKSPACE_SETUP_STEPS: readonly WorkspaceSetupStep[] = [
  { stage: WorkspaceSetupStage.Overview, label: "Setting up your workspace" },
  { stage: WorkspaceSetupStage.Roles, label: "Laying out roles" },
  { stage: WorkspaceSetupStage.Assessments, label: "Preparing assessments" },
  {
    stage: WorkspaceSetupStage.Candidates,
    label: "Getting your candidate pipeline ready",
  },
];

/** How long the setup scene dwells on each beat before moving to the next. */
export const WORKSPACE_SETUP_STEP_MS = 700;

// Long enough for every beat to show once, so an instant save still reads as setup.
/** The shortest time the create-workspace form holds the setup scene before navigating. */
export const WORKSPACE_SETUP_MIN_MS = 2800;

/** The optional full-screen steps a new workspace passes through, in order, before its overview. */
export const ORG_ONBOARDING_STEPS: readonly OrgOnboardingStep[] = [
  OrgOnboardingStep.CompanyContext,
];
