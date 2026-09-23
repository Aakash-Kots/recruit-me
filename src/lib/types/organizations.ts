import type {
  InvitationStatus,
  OrganizationRole,
  OverviewAttentionKind,
} from "@/lib/enums/organizations";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type { WorkspaceCallRow } from "@/lib/types/calls";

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

/** An assessment on the overview that is waiting on the workspace or has run past its deadline. */
export type OverviewAssessmentAttentionItem = {
  kind: OverviewAttentionKind.AssessmentSubmitted | OverviewAttentionKind.AssessmentOverdue;
  /** When it started waiting, so the list can put the longest wait first. */
  since: Date;
  assessment: AssessmentSummary;
};

/** A call on the overview whose end has passed with no outcome recorded. */
export type OverviewCallAttentionItem = {
  kind: OverviewAttentionKind.CallAwaitingOutcome;
  /** When it started waiting, so the list can put the longest wait first. */
  since: Date;
  call: WorkspaceCallRow;
};

/** One row in the overview's "Needs your attention" box. */
export type OverviewAttentionItem =
  | OverviewAssessmentAttentionItem
  | OverviewCallAttentionItem;

/** What the overview reads to build its attention list. */
export type BuildOverviewAttentionItemsInput = {
  assessments: AssessmentSummary[];
  calls: WorkspaceCallRow[];
  /** Passed in rather than read, so a page renders the same twice. */
  now: Date;
};

/** What the overview reads to build its stat strip. */
export type BuildOverviewStatsInput = {
  activeCandidateCount: number;
  assessments: AssessmentSummary[];
  calls: WorkspaceCallRow[];
  /** Passed in rather than read, so a page renders the same twice. */
  now: Date;
};

/** The four headline numbers across the top of the overview. */
export type OverviewStats = {
  activeCandidateCount: number;
  liveAssessmentCount: number;
  awaitingReviewCount: number;
  upcomingCallCount: number;
};
