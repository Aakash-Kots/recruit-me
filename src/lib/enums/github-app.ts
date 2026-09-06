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
