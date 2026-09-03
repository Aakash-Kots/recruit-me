// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// The extensibility seam: a new data source joins search by adding a value here
// and a builder that turns its rows into chunk text. Retrieval code is untouched.
/** What a profile chunk was derived from. */
export enum ChunkType {
  /** One role from the candidate's active resume. */
  ResumeExperience = "resume_experience",
  /** Profile-level chunk covering the whole resume: skills, roles, education. */
  ResumeSummary = "resume_summary",
  /** One public, non-fork repository. */
  RepoSummary = "repo_summary",
  /** One repository's commits within one time window, synthesized into prose. */
  CommitCluster = "commit_cluster",
  /** One verifiable claim statement decomposed out of resume prose. */
  ClaimStatement = "claim_statement",
}

// A claim_statement chunk is decomposed from the same prose as its
// resume_experience chunk, so counting chunk types would award breadth to a
// document agreeing with itself. Families are what "the code backs the claim" means.
/** Whether a chunk is the candidate's own account or an outside trace of their work. */
export enum ChunkEvidenceFamily {
  /** Asserted by the candidate: everything derived from the resume. */
  SelfReported = "self_reported",
  /** Observed from GitHub activity rather than asserted. */
  Observed = "observed",
}
