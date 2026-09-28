// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Qualifier keys the tracked candidates filter box understands. */
export enum CandidatesFilterKey {
  Role = "role",
  Status = "status",
}

/** Which of a candidate's role candidates the tracked list counts: only active ones, or every one. */
export enum CandidateRoleScope {
  Active = "active",
  All = "all",
}

/** Search params that hold the tracked candidates list's scope and filters. */
export enum CandidatesSearchParam {
  Scope = "scope",
  Role = "role",
  Status = "status",
  Query = "q",
}

/** Search params a tracked candidate's own page reads. */
export enum CandidatePersonSearchParam {
  Assessment = "assessment",
}
