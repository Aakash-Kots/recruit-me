import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The reviewer template or the proxy's public URL is not configured; not retriable. */
export class ReviewSandboxConfigurationError extends AppError {
  constructor(message = "The review sandbox is not configured") {
    super("REVIEW_SANDBOX_CONFIGURATION", message);
  }
}

/** Creating, connecting to, or running a command in a review VM failed; retriable. */
export class ReviewSandboxError extends AppError {
  constructor(message = "The review sandbox failed") {
    super("REVIEW_SANDBOX_FAILED", message);
  }
}

// GitHub answers "not our ref" once a force-push drops the submitted commit, and
// "not found" once the repo is gone; a retry can't bring either back.
/** The submitted head or baseline could no longer be fetched from GitHub. */
export class CodeReviewCloneUnavailableError extends AppError {
  constructor(message = "The submitted commits could not be fetched") {
    super("CODE_REVIEW_CLONE_UNAVAILABLE", message);
  }
}

/** The assessment has no baseline commit to review the candidate's changes against. */
export class CodeReviewBaselineMissingError extends AppError {
  constructor(message = "The assessment has no baseline commit") {
    super("CODE_REVIEW_BASELINE_MISSING", message);
  }
}

/** The reviewer runner could not prepare the repo or drive the agent. */
export class CodeReviewRunnerError extends AppError {
  constructor(message = "The reviewer runner failed") {
    super("CODE_REVIEW_RUNNER_FAILED", message);
  }
}

/** A review slot ran past its deadline and was aborted. */
export class CodeReviewSlotTimedOutError extends AppError {
  constructor(message = "The review ran past its deadline") {
    super("CODE_REVIEW_SLOT_TIMED_OUT", message);
  }
}

/** The review VM no longer exists: E2B killed it, or someone did by hand. */
export class ReviewSandboxGoneError extends AppError {
  constructor(message = "The review sandbox no longer exists") {
    super("REVIEW_SANDBOX_GONE", message);
  }
}

/** A batch waited every capacity round without a free review VM. */
export class CodeReviewCapacityUnavailableError extends AppError {
  constructor(message = "No review sandbox capacity freed up in time") {
    super("CODE_REVIEW_CAPACITY_UNAVAILABLE", message);
  }
}
