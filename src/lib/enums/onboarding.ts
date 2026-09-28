// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `user_primary_intent` pgEnum in schema.ts.
/** Why an account signed up, answered once on the /welcome picker. */
export enum UserPrimaryIntent {
  Hiring = "hiring",
  Assessment = "assessment",
}

/** The part of a new workspace the setup scene is building at the moment. */
export enum WorkspaceSetupStage {
  Overview = "overview",
  Roles = "roles",
  Assessments = "assessments",
  Candidates = "candidates",
}

// TS-only: derived from workspace data on every render and never stored, so
// there is no pgEnum. A teammate or Copilot reaching one counts the same.
/** A setup milestone a workspace has reached; each reveals part of the sidebar. */
export enum WorkspaceMilestone {
  HasRole = "has_role",
  HasDraftAssessment = "has_draft_assessment",
  HasPublishedAssessment = "has_published_assessment",
  HasSentAssessment = "has_sent_assessment",
}
