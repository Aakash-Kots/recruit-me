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

/** No agent credential exists for the candidate and provider. */
export class AgentCredentialNotFoundError extends AppError {
  constructor(message = "No agent credential is connected") {
    super("AGENT_CREDENTIAL_NOT_FOUND", message);
  }
}

/** The agent credential could not be sealed or persisted. */
export class AgentCredentialSaveError extends AppError {
  constructor(message = "The agent credential could not be saved") {
    super("AGENT_CREDENTIAL_SAVE_FAILED", message);
  }
}

/** No agent session matches the id, or it belongs to another candidate. */
export class AgentSessionNotFoundError extends AppError {
  constructor(message = "This agent session was not found") {
    super("AGENT_SESSION_NOT_FOUND", message);
  }
}

/** The agent session is closed and can no longer take turns. */
export class AgentSessionClosedError extends AppError {
  constructor(message = "This agent session is closed") {
    super("AGENT_SESSION_CLOSED", message);
  }
}

/** A prompt arrived while the session already had an open turn. */
export class AgentSessionBusyError extends AppError {
  constructor(message = "This agent session is already running a turn") {
    super("AGENT_SESSION_BUSY", message);
  }
}

// Distinct from AgentCredentialNotFoundError (save/find): this is the
// session-time signal the composer keys off to show the reconnect flow.
/** A turn was attempted with no active Claude credential. */
export class AgentCredentialMissingError extends AppError {
  constructor(message = "Connect a Claude credential to start a turn") {
    super("AGENT_CREDENTIAL_MISSING", message);
  }
}

/** A prompt/interrupt/close arrived from a socket that does not drive the session. */
export class WorkbenchNotDriverError extends AppError {
  constructor(message = "This tab is observing; take over to send") {
    super("WORKBENCH_NOT_DRIVER", message);
  }
}

/** The assessment already holds the most worktrees it may. */
export class WorktreeLimitError extends AppError {
  constructor(message = "This assessment has reached its worktree limit") {
    super("WORKTREE_LIMIT_REACHED", message);
  }
}

/** The default worktree is the primary checkout and cannot be deleted. */
export class WorktreeDefaultProtectedError extends AppError {
  constructor(message = "The default worktree cannot be deleted") {
    super("WORKTREE_DEFAULT_PROTECTED", message);
  }
}

/** No worktree matches the id, or it belongs to another candidate. */
export class WorktreeNotFoundError extends AppError {
  constructor(message = "This worktree was not found") {
    super("WORKTREE_NOT_FOUND", message);
  }
}

/** A session or tab was attached to a worktree the daemon has not materialized. */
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
// the terminal or agent wrote underneath it, so the save must not clobber.
/** A write's base hash no longer matches the file on disk. */
export class FsWriteConflictError extends AppError {
  constructor(message = "This file changed on disk since you opened it") {
    super("FS_WRITE_CONFLICT", message);
  }
}

/** A worktree, agent or credential command reached a follow-up sandbox, which has none. */
export class FollowUpUnsupportedError extends AppError {
  constructor(message = "The follow-up workbench has no agent or extra worktrees") {
    super("FOLLOW_UP_UNSUPPORTED", message);
  }
}

/** A follow-up sandbox's daemon did not hand back the candidate's edits. */
export class FollowUpFinalDiffError extends AppError {
  constructor(message = "The follow-up edits could not be read from the sandbox") {
    super("FOLLOW_UP_FINAL_DIFF_FAILED", message);
  }
}
