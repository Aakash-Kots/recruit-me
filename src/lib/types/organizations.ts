import type {
  InvitationStatus,
  OrganizationRole,
  OverviewAttentionKind,
  OverviewSetupStepKey,
  OverviewSetupStepState,
} from "@/lib/enums/organizations";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { WorkspaceSetupProgress } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One workspace the viewer belongs to, with their role in it. */
export type WorkspaceSummary = {
  id: string;
  name: string;
  slug: string;
  role: OrganizationRole;
};

/** The workspace a page renders inside and who the viewer is within it. */
export type WorkspaceContext = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  memberId: string;
  userId: string;
  role: OrganizationRole;
};

/** One row of the members table. */
export type WorkspaceMemberRow = {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: OrganizationRole;
  joinedAt: Date;
};

/** An email-bound invitation that has not been answered or expired. */
export type PendingInvitationSummary = {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  email: string;
  role: OrganizationRole;
  inviterName: string;
  expiresAt: Date;
};

/** What the invitation page needs to decide which state to show. */
export type InvitationPreview = {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  email: string;
  role: OrganizationRole;
  inviterName: string;
  status: InvitationStatus;
  expiresAt: Date;
};

/** An open join link as listed to the people who manage it. */
export type JoinLinkSummary = {
  id: string;
  token: string;
  role: OrganizationRole;
  useCount: number;
  expiresAt: Date | null;
  createdAt: Date;
};

/** What the join page shows before the viewer commits. */
export type JoinLinkPreview = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: OrganizationRole;
};

/** One row in the overview's "Your move" section: an assessment waiting on the workspace or past its deadline. */
export type OverviewAttentionItem = {
  kind: OverviewAttentionKind.AssessmentSubmitted | OverviewAttentionKind.AssessmentOverdue;
  /** When it started waiting, so the list can put the longest wait first. */
  since: Date;
  assessment: AssessmentSummary;
};

/** What the overview reads to build its attention list. */
export type BuildOverviewAttentionItemsInput = {
  assessments: AssessmentSummary[];
};

/** One row in the overview's "Waiting on candidates" section: an assessment still with the candidate and inside its deadline. */
export type OverviewWaitingItem = {
  /** The next deadline the candidate is working to, or null when there is none. */
  deadline: Date | null;
  assessment: AssessmentSummary;
};

/** What the overview reads to build its waiting-on-candidates list. */
export type BuildOverviewWaitingItemsInput = {
  assessments: AssessmentSummary[];
};

/** Where one role's candidates stand, as the overview's open-roles rows show it. */
export type OverviewRoleProgress = {
  toReviewCount: number;
  inProgressCount: number;
};

/** What the overview reads to count each role's assessments. */
export type BuildOverviewRoleProgressInput = {
  assessments: AssessmentSummary[];
  /** Each role assessment's role, so an attempt can be counted against it. */
  roleIdByRoleAssessmentId: ReadonlyMap<string, string>;
};

/** What the overview reads to build its getting-started checklist. */
export type BuildOverviewSetupStepsInput = {
  progress: WorkspaceSetupProgress;
  /** Whether the viewer is an owner or admin, who alone can add, send and connect. */
  isManager: boolean;
};

/** One row of the overview's getting-started checklist. */
export type OverviewSetupStep = {
  key: OverviewSetupStepKey;
  state: OverviewSetupStepState;
};
