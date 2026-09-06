// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `assessment_brief_status` pgEnum in schema.ts. The lifecycle of an
// issued assessment is a separate enum that arrives with the assessment table.
/** Whether a brief can be issued to a candidate. */
export enum AssessmentBriefStatus {
  Draft = "draft",
  Active = "active",
  Archived = "archived",
}
