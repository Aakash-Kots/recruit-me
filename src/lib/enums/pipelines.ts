// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `pipeline_status` pgEnum in schema.ts.
/** Whether a pipeline still accepts new leads. */
export enum PipelineStatus {
  Open = "open",
  Closed = "closed",
}

// Mirrors the `pipeline_stage_kind` pgEnum in schema.ts. The kind is what later
// features attach to — a call stage is where a scheduled call belongs — so a
// renamed stage keeps meaning something to the rest of the product.
/** What kind of step one stage of a pipeline is. */
export enum PipelineStageKind {
  Sourced = "sourced",
  Screening = "screening",
  Call = "call",
  Assessment = "assessment",
  Offer = "offer",
  Custom = "custom",
}

/** Sub-pages nested under one pipeline, as the last path segment of each. */
export enum PipelineView {
  Closed = "closed",
  Settings = "settings",
}
