// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `user_primary_intent` pgEnum in schema.ts.
/** Why an account signed up, answered once on the /welcome picker. */
export enum UserPrimaryIntent {
  Hiring = "hiring",
  Assessment = "assessment",
}

/** An optional full-screen step after workspace creation, as the path segment after the slug. */
export enum OrgOnboardingStep {
  CompanyContext = "company-context",
}

/** The part of a new workspace the setup scene is building at the moment. */
export enum WorkspaceSetupStage {
  Overview = "overview",
  Roles = "roles",
  Assessments = "assessments",
  Candidates = "candidates",
}

// TS-only: derived from workspace data on every render and never stored, so
// there is no pgEnum. A teammate or Copilot reaching one counts the same.
/** A setup milestone a workspace has reached; each reveals part of the sidebar. */
export enum WorkspaceMilestone {
  HasRole = "has_role",
  HasDraftAssessment = "has_draft_assessment",
  HasPublishedAssessment = "has_published_assessment",
  HasSentAssessment = "has_sent_assessment",
}

// TS-only: the guided tour lives in code and localStorage, never Postgres, so
// steps can be reworded, reordered or deleted without a migration.
/** One spotlight sequence in the guided tours, played once per browser. */
export enum TourStep {
  CompanyStart = "company_start",
  RolesRevealed = "roles_revealed",
  AssessmentDraft = "assessment_draft",
  SearchRevealed = "search_revealed",
  AssessmentsRevealed = "assessments_revealed",
  CandidateWelcome = "candidate_welcome",
  /** The first visit to an assessment with a completed eval. */
  EvalReview = "eval_review",
}

/** An element the guided tour can spotlight, rendered as its `data-tour` attribute. */
export enum TourTarget {
  SidebarTrigger = "sidebar-trigger",
  CopilotCard = "copilot-card",
  NavRoles = "nav-roles",
  NavCandidates = "nav-candidates",
  NavAssessments = "nav-assessments",
  NavSearch = "nav-search",
  NavSettings = "nav-settings",
  NavGithub = "nav-github",
  SetupCreateRole = "setup-create-role",
  RoleAddAssessment = "role-add-assessment",
  SetupPublish = "setup-publish",
  AssessmentOverview = "assessment-overview",
  EvalTile = "eval-tile",
  EvalReportVerdict = "eval-report-verdict",
  EvalReportScorecard = "eval-report-scorecard",
  EvalReportConcerns = "eval-report-concerns",
  IncidentWatch = "incident-watch",
  EvalEvidencePane = "eval-evidence-pane",
  EvalReportColumn = "eval-report-column",
  EvalInspectorTabs = "eval-inspector-tabs",
}

/** A condition a tour target shows only while it holds. */
export enum TourCondition {
  GithubNotConnected = "github_not_connected",
}
