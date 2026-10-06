import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The assessment is not in progress or is not a workbench assessment. */
export class WorkbenchNotOpenableError extends AppError {
  constructor(message = "This assessment has no workbench to open") {
    super("WORKBENCH_NOT_OPENABLE", message);
  }
}

/** The sandbox provider failed to create, start, or reach a sandbox. */
export class SandboxProvisionError extends AppError {
  constructor(message = "The workbench could not be started") {
    super("SANDBOX_PROVISION_FAILED", message);
  }
}

/** The provider no longer knows the sandbox id; the row must be recreated. */
export class SandboxGoneError extends AppError {
  constructor(message = "The sandbox no longer exists at the provider") {
    super("SANDBOX_GONE", message);
  }
}

/** An E2B_* or WORKBENCH_* variable is missing or not the shape the provider needs. */
export class SandboxConfigurationError extends AppError {
  constructor(message = "The sandbox provider is not configured correctly") {
    super("SANDBOX_MISCONFIGURED", message);
  }
}

/** The bearer token a daemon presented matches no live sandbox row. */
export class SandboxNotAuthenticatedError extends AppError {
  constructor(message = "The sandbox is not authenticated") {
    super("SANDBOX_NOT_AUTHENTICATED", message);
  }
}

/** The sandbox cannot be turned into a working clone of the assessment repository. */
export class WorkbenchBootstrapError extends AppError {
  constructor(message = "The workbench repository could not be prepared") {
    super("WORKBENCH_BOOTSTRAP_FAILED", message);
  }
}

/** The workbench access token is missing, malformed, expired, or for another sandbox. */
export class WorkbenchAccessDeniedError extends AppError {
  constructor(message = "This workbench connection is not authorized") {
    super("WORKBENCH_ACCESS_DENIED", message);
  }
}

/** A file write arrived from a socket that does not hold the page-driver seat. */
export class WorkbenchNotDriverError extends AppError {
  constructor(message = "This tab is observing; take over to send") {
    super("WORKBENCH_NOT_DRIVER", message);
  }
}

/** A tab was attached to a worktree the daemon has not materialized. */
export class WorktreeNotMaterializedError extends AppError {
  constructor(message = "This worktree is not ready yet") {
    super("WORKTREE_NOT_MATERIALIZED", message);
  }
}

/** A file request named a path that escapes the worktree or is absolute. */
export class FsPathInvalidError extends AppError {
  constructor(message = "This file path is not allowed") {
    super("FS_PATH_INVALID", message);
  }
}

/** The file is larger than the editor will read over the socket. */
export class FsFileTooLargeError extends AppError {
  constructor(message = "This file is too large to open in the editor") {
    super("FS_FILE_TOO_LARGE", message);
  }
}

/** The file's head bytes hold a NUL, so it is not editable text. */
export class FsFileBinaryError extends AppError {
  constructor(message = "This file is binary and cannot be edited") {
    super("FS_FILE_BINARY", message);
  }
}

/** No file exists at the requested path in the worktree. */
export class FsFileNotFoundError extends AppError {
  constructor(message = "This file was not found") {
    super("FS_FILE_NOT_FOUND", message);
  }
}

// The write carries the hash the editor last read; a newer on-disk hash means
// the terminal wrote underneath it, so the save must not clobber.
/** A write's base hash no longer matches the file on disk. */
export class FsWriteConflictError extends AppError {
  constructor(message = "This file changed on disk since you opened it") {
    super("FS_WRITE_CONFLICT", message);
  }
}

/** A follow-up sandbox's daemon did not hand back the candidate's edits. */
export class FollowUpFinalDiffError extends AppError {
  constructor(
    message = "The follow-up edits could not be read from the sandbox",
  ) {
    super("FOLLOW_UP_FINAL_DIFF_FAILED", message);
  }
}
