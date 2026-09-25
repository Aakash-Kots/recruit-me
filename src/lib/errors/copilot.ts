import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

// A thread another member started reads as missing to a plain Member, so a thread id
// never reveals whether it exists.
/** No copilot thread with that id is readable by this member. */
export class CopilotThreadNotFoundError extends AppError {
  constructor(message = "That chat is no longer available") {
    super("COPILOT_THREAD_NOT_FOUND", message);
  }
}

// Thrown inside a tool, so the loop hands the model this message as an error result
// and it can explain the gap instead of the turn failing.
/** A tool cannot answer for this record, with a reason the model can relay. */
export class CopilotToolUnavailableError extends AppError {
  constructor(message: string) {
    super("COPILOT_TOOL_UNAVAILABLE", message);
  }
}

/** A tool was handed a record id the workspace does not own. */
export class CopilotEntityNotFoundError extends AppError {
  constructor(message = "No record with that id exists in this workspace") {
    super("COPILOT_ENTITY_NOT_FOUND", message);
  }
}

/** A manager reading another member's thread tried to send or cancel on it. */
export class CopilotReadOnlyError extends AppError {
  constructor(message = "This thread is read-only for you") {
    super("COPILOT_READ_ONLY", message);
  }
}
