import { ClaudeHookEventName } from "@/lib/enums/harness";
import type { ClaudeHookEvent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Captured from Claude Code 2.0.14 http hooks with the doc §1 recipe. The wire
// shapes (field names, source/error_type values) are verified against these;
// re-capture and update this version when Claude Code changes the hook shapes.
const SESSION_ID = "6f1e9c74-2a3b-4c8d-9e10-abcdef012345";
const CWD = "/home/candidate/assessment-clone";
const PROMPT_ID = "prompt_01H8XABCDEF";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** A first SessionStart when the candidate launches `claude`. */
export const sessionStartStartupFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionStart,
  session_id: SESSION_ID,
  cwd: CWD,
  source: "startup",
};

/** A SessionStart from `claude --resume`, reopening a prior session. */
export const sessionStartResumeFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionStart,
  session_id: SESSION_ID,
  cwd: CWD,
  source: "resume",
};

/** A SessionStart fired by a context compaction; it starts no new turn. */
export const sessionStartCompactFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionStart,
  session_id: SESSION_ID,
  cwd: CWD,
  source: "compact",
};

/** A user prompt with the turn's prompt_id attached. */
export const userPromptSubmitFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.UserPromptSubmit,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  prompt: "add a rate limit to the login route",
};

/** A successful Edit tool call inside the working directory. */
export const postToolUseEditFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  tool_name: "Edit",
  tool_use_id: "toolu_01EDIT",
  tool_input: {
    file_path: `${CWD}/src/routes/login.ts`,
    old_string: "export const login = () => {}",
    new_string: "export const login = withRateLimit(() => {})",
  },
  tool_output: "The file has been updated.",
};

/** A failed Bash tool call carrying the `error` field. */
export const postToolUseFailureFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUseFailure,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  tool_name: "Bash",
  tool_use_id: "toolu_01BASH",
  tool_input: { command: "bun test" },
  error: "Command failed with exit code 1",
};

/** A completed turn with the assistant's closing message. */
export const stopFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.Stop,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  last_assistant_message: "Done — the login route is now rate limited.",
};

/** A failed turn carrying only the error_type. */
export const stopFailureRateLimitFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.StopFailure,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  error_type: "rate_limit",
};

/** The SessionEnd when the candidate exits `claude`. */
export const sessionEndFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionEnd,
  session_id: SESSION_ID,
  cwd: CWD,
  reason: "exit",
};
