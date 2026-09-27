// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `lead_status` pgEnum in schema.ts.
/** The decision on a lead: still being assessed, or closed one way or another. */
export enum LeadStatus {
  Active = "active",
  Hired = "hired",
  Rejected = "rejected",
  Withdrawn = "withdrawn",
}

// Mirrors the `lead_source` pgEnum in schema.ts.
/** How a lead entered the role. */
export enum LeadSource {
  Search = "search",
  Manual = "manual",
  Copilot = "copilot",
}

/** What one entry of a lead's timeline records. */
export enum LeadTimelineEntryKind {
  Created = "created",
  Assessment = "assessment",
  StatusChanged = "status_changed",
}

/** Which step of an assessment a lead timeline entry marks. */
export enum LeadAssessmentMilestone {
  Sent = "sent",
  Started = "started",
  Submitted = "submitted",
  Completed = "completed",
}

/** How a lead decision menu opens: a bare icon in a row, or a labelled button in a header. */
export enum LeadDecisionMenuTriggerKind {
  Icon = "icon",
  Labelled = "labelled",
}
