// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `role_candidate_status` pgEnum in schema.ts.
/** The decision on a role candidate: still being assessed, or closed one way or another. */
export enum RoleCandidateStatus {
  Active = "active",
  Hired = "hired",
  Rejected = "rejected",
  Withdrawn = "withdrawn",
}

// Mirrors the `role_candidate_source` pgEnum in schema.ts.
/** How a role candidate entered the role. */
export enum RoleCandidateSource {
  Search = "search",
  Manual = "manual",
  Copilot = "copilot",
  Invite = "invite",
}

/** What one entry of a role candidate's timeline records. */
export enum RoleCandidateTimelineEntryKind {
  Created = "created",
  Assessment = "assessment",
  StatusChanged = "status_changed",
}

/** Which step of an assessment a role candidate timeline entry marks. */
export enum RoleCandidateAssessmentMilestone {
  Sent = "sent",
  Started = "started",
  Submitted = "submitted",
  Completed = "completed",
}

/** How a role candidate decision menu opens: a bare icon in a row, a glass icon in a header, or a labelled button. */
export enum RoleCandidateDecisionMenuTriggerKind {
  Icon = "icon",
  HeaderIcon = "header_icon",
  Labelled = "labelled",
}
