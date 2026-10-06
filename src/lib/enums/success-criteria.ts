// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** How much a success criterion matters to the company that wrote it. */
export enum SuccessCriterionPriority {
  Must = "must",
  Should = "should",
  Nice = "nice",
}

/** Whether a submission did what a success criterion asked. */
export enum CriterionVerdict {
  Met = "met",
  PartlyMet = "partly_met",
  Missed = "missed",
  NotApplicable = "not_applicable",
  /** Ours, never the reviewer's: a met claim with no valid citation, or a skipped criterion. */
  Unverified = "unverified",
}

// The local lint can only say Vague or QualityStatement; the model can say all four.
/** Why a success criterion reads as weak to the lint. */
export enum SuccessCriterionLintKind {
  Vague = "vague",
  QualityStatement = "quality_statement",
  NotCheckableFromCode = "not_checkable_from_code",
  NotInBrief = "not_in_brief",
  RevealsReference = "reveals_reference",
}
