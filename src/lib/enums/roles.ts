// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `role_status` pgEnum in schema.ts.
/** Whether a role still accepts new role candidates. */
export enum RoleStatus {
  Open = "open",
  Closed = "closed",
}

// Mirrors the `role_category` pgEnum in schema.ts.
/** The kind of work a role hires for, which picks the avatar it shows. */
export enum RoleCategory {
  Engineering = "engineering",
  Design = "design",
  Product = "product",
  Data = "data",
  Sales = "sales",
  Marketing = "marketing",
  Operations = "operations",
  CustomerSupport = "customer_support",
  People = "people",
  General = "general",
}

/** Sub-pages nested under one role, as the last path segment of each. */
export enum RoleView {
  Settings = "settings",
}

// TS-only: a UI tab, held in the role page's state.
/** The tabs of a role page. */
export enum RoleTab {
  Assessments = "assessments",
  Candidates = "candidates",
}

/** Qualifier keys the role filter box understands, matching the search flags. */
export enum RoleCandidateFilterKey {
  Lang = "lang",
}

/** Search params that hold a role page's filters. */
export enum RoleCandidatesSearchParam {
  Lang = "lang",
  Query = "q",
}

// TS-only: a UI tab, held in the Candidates tab's state. Submitted reads as
// Ranked, Submitted or Sent depending on how far the cohort has got.
/** Where a role assessment's candidates stand, one tab each. */
export enum RoleAssessmentCandidateTab {
  Submitted = "submitted",
  InProgress = "in_progress",
  NotRanked = "not_ranked",
  NotSent = "not_sent",
}
