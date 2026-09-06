// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `assessment_brief_status` pgEnum in schema.ts.
/** Whether a brief can be issued to a candidate. */
export enum AssessmentBriefStatus {
  Draft = "draft",
  Active = "active",
  Archived = "archived",
}

// Mirrors the `assessment_status` pgEnum in schema.ts.
/** The lifecycle of an issued assessment, from invitation to a terminal state. */
export enum AssessmentStatus {
  Invited = "invited",
  Accepted = "accepted",
  InProgress = "in_progress",
  Submitted = "submitted",
  Completed = "completed",
  Declined = "declined",
  Expired = "expired",
  Cancelled = "cancelled",
}

// Mirrors the `assessment_repository_status` pgEnum in schema.ts.
/** Where the provisioned repository stands: created, joined, frozen, or archived. */
export enum AssessmentRepositoryStatus {
  Provisioned = "provisioned",
  CollaboratorAccepted = "collaborator_accepted",
  Frozen = "frozen",
  Archived = "archived",
}
