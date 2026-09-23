// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Qualifier keys the tracked candidates filter box understands. */
export enum CandidatesFilterKey {
  Pipeline = "pipeline",
  Stage = "stage",
}

/** Which of a candidate's leads the tracked list counts: only active ones, or every one. */
export enum CandidateLeadScope {
  Active = "active",
  All = "all",
}

/** Search params that hold the tracked candidates list's scope and filters. */
export enum CandidatesSearchParam {
  Scope = "scope",
  Pipeline = "pipeline",
  Stage = "stage",
  Query = "q",
}
