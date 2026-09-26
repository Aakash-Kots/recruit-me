// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `lead_status` pgEnum in schema.ts. An outcome is a status rather
// than a final column, so "hired" does not have to be a stage every role
// carries and a rejected lead keeps the stage it was rejected from.
/** Where a lead stands, independently of which stage it sits in. */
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
  StageChanged = "stage_changed",
  StatusChanged = "status_changed",
  Call = "call",
}

/** Whether the move-lead menu opens from an icon button or a labelled button. */
export enum MoveLeadMenuTriggerKind {
  Icon = "icon",
  Labelled = "labelled",
}
