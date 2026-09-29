// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors both the `organization_role` pgEnum in schema.ts and the role names
// the Better Auth organization plugin's default access control understands.
/** What a member may do inside one workspace. */
export enum OrganizationRole {
  Owner = "owner",
  Admin = "admin",
  Member = "member",
}

// The plugin's own lifecycle values, stored as text on `invitation.status`.
/** Where an email-bound invitation is in its life. */
export enum InvitationStatus {
  Pending = "pending",
  Accepted = "accepted",
  Rejected = "rejected",
  Canceled = "canceled",
}

/** Which state the invitation landing page is in for the viewer. */
export enum InvitationPageState {
  Missing = "missing",
  Answered = "answered",
  Expired = "expired",
  EmailMismatch = "email_mismatch",
  AlreadyMember = "already_member",
  Open = "open",
}

/** Pages nested under a workspace, as the last path segment of each. */
export enum OrgSection {
  Candidates = "candidates",
  Roles = "roles",
  RoleCandidates = "role-candidates",
  Assessments = "assessments",
  Copilot = "copilot",
  Search = "search",
  Settings = "settings",
}

/** Tabs under the workspace Settings page, as the path segment after `settings`. */
export enum OrgSettingsTab {
  Members = "members",
  Github = "github",
  CompanyContext = "company-context",
  ConnectedApps = "connected-apps",
}

/** Why an item sits in the workspace overview's "Your move" list. */
export enum OverviewAttentionKind {
  AssessmentSubmitted = "assessment_submitted",
  AssessmentOverdue = "assessment_overdue",
}

/** How a workspace overview row is clicked: the whole row, or a name link beside one action button. */
export enum OverviewRowKind {
  WholeRowLink = "whole_row_link",
  WithAction = "with_action",
}

/** One step of the overview's getting-started checklist, in the order it is shown. */
export enum OverviewSetupStepKey {
  CreateRole = "create_role",
  AddAssessment = "add_assessment",
  ConnectGithub = "connect_github",
  SendAssessment = "send_assessment",
  AddCompanyContext = "add_company_context",
}

/** Where one getting-started step stands for the viewer. */
export enum OverviewSetupStepState {
  Done = "done",
  /** The first step the viewer can take now; it gets the primary button. */
  Next = "next",
  /** Takeable now, but after the next step. */
  Open = "open",
  /** Waiting on an earlier step. */
  Locked = "locked",
  /** Takeable, but only by an owner or admin. */
  NeedsManager = "needs_manager",
}
