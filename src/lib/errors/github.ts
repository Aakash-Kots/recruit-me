import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The candidate has no linked GitHub account, or the linked account stores no token. */
export class GithubAccountNotLinkedError extends AppError {
  constructor(message = "No GitHub account is linked to this candidate") {
    super("GITHUB_ACCOUNT_NOT_LINKED", message);
  }
}

/** A commit came back from an author-filtered query attributed to someone else. */
export class GithubCommitAttributionError extends AppError {
  constructor(message = "Commit is not attributed to the candidate") {
    super("GITHUB_COMMIT_ATTRIBUTION_MISMATCH", message);
  }
}

/** A GitHub row could not be written or read back. */
export class GithubPersistenceError extends AppError {
  constructor(message = "Could not persist GitHub ingestion data") {
    super("GITHUB_PERSISTENCE_FAILED", message);
  }
}

/** GitHub rejected the stored token — revoked, or its scopes were reduced. */
export class GithubTokenInvalidError extends AppError {
  constructor(message = "GitHub rejected the stored access token") {
    super("GITHUB_TOKEN_INVALID", message);
  }
}

/** GitHub answered with errors that no per-repository skip could absorb. */
export class GithubGraphqlError extends AppError {
  constructor(message = "GitHub GraphQL request failed") {
    super("GITHUB_GRAPHQL_FAILED", message);
  }
}

/** A primary or secondary rate limit is exhausted until `resetAt`. */
export class GithubRateLimitError extends AppError {
  readonly resetAt: Date;

  constructor(resetAt: Date, message = "GitHub rate limit exhausted") {
    super("GITHUB_RATE_LIMITED", message);
    this.resetAt = resetAt;
  }
}

/** A retriable transport failure — a 5xx, a non-JSON body, or a dropped connection. */
export class GithubTransientError extends AppError {
  constructor(message = "GitHub request failed transiently") {
    super("GITHUB_TRANSIENT_FAILURE", message);
  }
}

/** REST answered 404 — deleted, renamed, or never visible to this token. */
export class GithubResourceNotFoundError extends AppError {
  constructor(message = "GitHub resource not found") {
    super("GITHUB_RESOURCE_NOT_FOUND", message);
  }
}

/** REST rejected the request for a reason no retry will change. */
export class GithubRestError extends AppError {
  constructor(message = "GitHub REST request failed") {
    super("GITHUB_REST_FAILED", message);
  }
}

/** No App installation is recorded for the workspace, or GitHub does not know it. */
export class GithubInstallationNotFoundError extends AppError {
  constructor(message = "No GitHub App installation for this workspace") {
    super("GITHUB_INSTALLATION_NOT_FOUND", message);
  }
}

/** The installation is already bound to a different workspace. */
export class GithubInstallationAlreadyConnectedError extends AppError {
  constructor(
    message = "That GitHub installation is already connected to another workspace",
  ) {
    super("GITHUB_INSTALLATION_ALREADY_CONNECTED", message);
  }
}

/** The install `state` was absent, tampered with, expired, or replayed. */
export class GithubInstallStateInvalidError extends AppError {
  constructor(message = "The GitHub installation link is no longer valid") {
    super("GITHUB_INSTALL_STATE_INVALID", message);
  }
}

/** A GITHUB_APP_* variable is missing or not the shape the App auth needs. */
export class GithubAppConfigurationError extends AppError {
  constructor(message = "The GitHub App is not configured correctly") {
    super("GITHUB_APP_MISCONFIGURED", message);
  }
}
