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
  Leads = "leads",
  Calls = "calls",
  Assessments = "assessments",
  Copilot = "copilot",
  Settings = "settings",
}

/** Tabs under the workspace Settings page, as the path segment after `settings`. */
export enum OrgSettingsTab {
  Members = "members",
  Github = "github",
}

/** Tabs under the workspace Assessments page, as the path segment after `assessments`. */
export enum OrgAssessmentsTab {
  Briefs = "briefs",
}

/** Tabs under the workspace Candidates page, as the path segment after `candidates`. */
export enum OrgCandidatesTab {
  Search = "search",
}

/** Why an item sits in the workspace overview's "Needs your attention" list. */
export enum OverviewAttentionKind {
  AssessmentSubmitted = "assessment_submitted",
  AssessmentOverdue = "assessment_overdue",
  CallAwaitingOutcome = "call_awaiting_outcome",
}
