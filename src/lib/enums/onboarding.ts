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
