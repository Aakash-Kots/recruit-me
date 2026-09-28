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

// The role candidate moved or changed status after the card was drawn, so confirming would
// apply a change the recruiter never saw; they re-ask and the model re-reads.
/** A proposed action no longer matches the record it was drawn against. */
export class CopilotActionStaleError extends AppError {
  constructor(message: string) {
    super("COPILOT_ACTION_STALE", message);
  }
}

/** No copilot action with that id exists on this thread. */
export class CopilotActionNotFoundError extends AppError {
  constructor(message = "That proposal is no longer available") {
    super("COPILOT_ACTION_NOT_FOUND", message);
  }
}

/** A proposal would leave the record exactly as it is, so there is nothing to confirm. */
export class CopilotActionNoChangeError extends AppError {
  constructor(message: string) {
    super("COPILOT_ACTION_NO_CHANGE", message);
  }
}

// Thrown before a card is drawn, so the model learns which edit missed and can
// re-read the brief and quote the passage exactly.
/** A proposed brief edit cannot be applied to the brief as it stands. */
export class CopilotBriefEditError extends AppError {
  constructor(message: string) {
    super("COPILOT_BRIEF_EDIT_INVALID", message);
  }
}
