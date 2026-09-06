// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `github_account_type` pgEnum. Repository creation uses a
// different endpoint for each, so the distinction is stored rather than derived.
/** What kind of GitHub account an App installation sits on. */
export enum GithubAccountType {
  User = "user",
  Organization = "organization",
}

/** Mirrors the `github_installation_status` pgEnum. */
export enum GithubInstallationStatus {
  Active = "active",
  Suspended = "suspended",
  Removed = "removed",
}

// TS-only: `webhook_delivery.event` is text, because GitHub adds event types
// without notice and an enum at the ingress would reject a delivery it cannot
// name. This is the handled subset the dispatcher switches on.
/** GitHub webhook event names this codebase processes. */
export enum GithubWebhookEvent {
  Installation = "installation",
  Member = "member",
  Repository = "repository",
  Push = "push",
  PullRequest = "pull_request",
  PullRequestReview = "pull_request_review",
  CheckRun = "check_run",
  CheckSuite = "check_suite",
}

// TS-only: the `member` action the collaborator-acceptance handler acts on.
/** The `action` values a `member` webhook arrives with. */
export enum GithubMemberAction {
  Added = "added",
  Removed = "removed",
  Edited = "edited",
}

// TS-only: the `repository` actions that change an assessment repository row.
/** The `action` values a `repository` webhook arrives with. */
export enum GithubRepositoryAction {
  Archived = "archived",
  Unarchived = "unarchived",
  Renamed = "renamed",
  Deleted = "deleted",
}

// TS-only. Every action carries a full pull request object, so ingestion acts on
// all of them: `ready_for_review` and `converted_to_draft` move the draft flag,
// which moves what the metrics count.
/** The `action` values a `pull_request` webhook arrives with. */
export enum GithubPullRequestAction {
  Opened = "opened",
  Edited = "edited",
  Closed = "closed",
  Reopened = "reopened",
  Synchronize = "synchronize",
  ReadyForReview = "ready_for_review",
  ConvertedToDraft = "converted_to_draft",
}

// TS-only: a review is stored when submitted and re-read when edited or dismissed.
/** The `action` values a `pull_request_review` webhook arrives with. */
export enum GithubPullRequestReviewAction {
  Submitted = "submitted",
  Edited = "edited",
  Dismissed = "dismissed",
}

// TS-only: only `completed` is acted on, because a suite payload carries no runs
// and the handler has to fetch them.
/** The `action` values a `check_suite` webhook arrives with. */
export enum GithubCheckSuiteAction {
  Completed = "completed",
  Requested = "requested",
  Rerequested = "rerequested",
}

/** The `action` values an `installation` webhook arrives with. */
export enum GithubInstallationAction {
  Created = "created",
  Deleted = "deleted",
  Suspend = "suspend",
  Unsuspend = "unsuspend",
  NewPermissionsAccepted = "new_permissions_accepted",
}

// GitHub sends `request` when the installer lacks permission to install and has
// instead asked an owner to approve; no installation exists yet in that case.
/** The `setup_action` GitHub returns on the installation callback. */
export enum GithubSetupAction {
  Install = "install",
  Update = "update",
  Request = "request",
}

/** How a return from GitHub's installation flow ended, as the settings banner reads it. */
export enum GithubConnectOutcome {
  Connected = "connected",
  /** The callback carried no usable `state`, so no workspace could be named. */
  StateMissing = "state_missing",
  /** An owner still has to approve the installation on the GitHub side. */
  RequestPending = "request_pending",
  Failed = "failed",
}
