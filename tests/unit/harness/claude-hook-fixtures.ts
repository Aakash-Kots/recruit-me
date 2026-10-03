import { ClaudeHookEventName } from "@/lib/enums/harness";
import type { ClaudeHookEvent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Re-captured from Claude Code 2.1.280 command hooks under `claude -p`. The wire
// shapes (field names, source/error values) are verified against these;
// re-capture and update this version when Claude Code changes the hook shapes.
const SESSION_ID = "6f1e9c74-2a3b-4c8d-9e10-abcdef012345";
const CWD = "/home/candidate/assessment-clone";
const TRANSCRIPT_PATH = `/home/candidate/.claude/projects/-home-candidate-assessment-clone/${SESSION_ID}.jsonl`;
const PROMPT_ID = "prompt_01H8XABCDEF";
const EXPLORE_AGENT_ID = "a9465b0fec5bb2d25";
const BACKGROUND_AGENT_ID = "a76ced2a1dfdf105b";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** A first SessionStart when the candidate launches `claude`. */
export const sessionStartStartupFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionStart,
  session_id: SESSION_ID,
  cwd: CWD,
  transcript_path: TRANSCRIPT_PATH,
  source: "startup",
};

/** A SessionStart from `claude --resume`, reopening a prior session. */
export const sessionStartResumeFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionStart,
  session_id: SESSION_ID,
  cwd: CWD,
  transcript_path: TRANSCRIPT_PATH,
  source: "resume",
};

/** A SessionStart fired by a context compaction; it starts no new turn. */
export const sessionStartCompactFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionStart,
  session_id: SESSION_ID,
  cwd: CWD,
  transcript_path: TRANSCRIPT_PATH,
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

/** A failed turn in the legacy doc-02 shape, carrying only `error_type`. */
export const stopFailureRateLimitFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.StopFailure,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  error_type: "rate_limit",
};

/** A failed turn as Claude Code sends it: `error`, plus the message it showed. */
export const stopFailureAuthenticationFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.StopFailure,
  session_id: SESSION_ID,
  transcript_path: TRANSCRIPT_PATH,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  error: "authentication_failed",
  last_assistant_message:
    "Failed to authenticate. API Error: 401 API key is invalid.",
};

/** The SessionEnd when the candidate exits `claude`. */
export const sessionEndFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionEnd,
  session_id: SESSION_ID,
  cwd: CWD,
  reason: "exit",
};

// The full hook set below was captured the same way; a sub-agent's hooks share
// the parent's session_id and add agent_id and agent_type.
/** A `claude --resume` SessionStart carrying the resume-only context fields. */
export const sessionStartResumeContextFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SessionStart,
  session_id: SESSION_ID,
  cwd: CWD,
  transcript_path: TRANSCRIPT_PATH,
  source: "resume",
  seconds_since_last_response: 167,
  context_tokens: 22711,
  prompt_cache_likely_expired: false,
  estimated_cache_write_usd: 0.0454,
};

/** A prompt sent in plan mode, with the effort level Claude Code reports. */
export const userPromptSubmitPlanModeFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.UserPromptSubmit,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "plan",
  effort: { level: "medium" },
  prompt: "Plan how you would add a multiply function to src/math.ts.",
};

/** A project slash command expanding before the prompt is sent. */
export const userPromptExpansionFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.UserPromptExpansion,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "default",
  expansion_type: "slash_command",
  command_name: "greet",
  command_args: "Alice",
  command_source: "projectSettings",
  prompt: "/greet Alice",
};

/** A default-mode permission prompt for a Bash call; it carries no tool_use_id. */
export const permissionRequestFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PermissionRequest,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "default",
  tool_name: "Bash",
  tool_input: { command: "bun test", description: "Run the tests" },
  permission_suggestions: [],
};

/** A foreground Agent call returning the sub-agent's model, usage and duration. */
export const postToolUseAgentFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "bypassPermissions",
  effort: { level: "medium" },
  tool_name: "Agent",
  tool_input: {
    description: "Find add function definition",
    prompt: "Locate where the `add` function is defined.",
    subagent_type: "Explore",
    run_in_background: false,
  },
  tool_response: {
    status: "completed",
    agentId: EXPLORE_AGENT_ID,
    agentType: "Explore",
    content: [{ type: "text", text: "Defined at src/math.ts:1." }],
    resolvedModel: "claude-sonnet-5",
    totalDurationMs: 3602,
    totalTokens: 14018,
    totalToolUseCount: 1,
    usage: {
      input_tokens: 2,
      cache_creation_input_tokens: 1394,
      cache_read_input_tokens: 12561,
      output_tokens: 61,
    },
  },
  tool_use_id: "toolu_01AGENT",
  duration_ms: 3603,
};

/** A background Agent call, which returns before the sub-agent has any totals. */
export const postToolUseAgentAsyncFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  tool_name: "Agent",
  tool_input: {
    description: "Count lines in src/math.ts",
    prompt: "Count the lines in src/math.ts.",
    subagent_type: "general-purpose",
    run_in_background: true,
  },
  tool_response: {
    isAsync: true,
    status: "async_launched",
    agentId: BACKGROUND_AGENT_ID,
    description: "Count lines in src/math.ts",
    resolvedModel: "claude-sonnet-5",
  },
  tool_use_id: "toolu_01AGENTBG",
  duration_ms: 3,
};

/** The batch marker after two parallel Bash calls. */
export const postToolBatchFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolBatch,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "default",
  tool_calls: [
    {
      tool_name: "Bash",
      tool_input: { command: "pwd" },
      tool_use_id: "toolu_01BATCHA",
      tool_response: CWD,
    },
    {
      tool_name: "Bash",
      tool_input: { command: "ls" },
      tool_use_id: "toolu_01BATCHB",
      tool_response: "src",
    },
  ],
};

/** An Explore sub-agent starting under the parent session. */
export const subagentStartFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SubagentStart,
  session_id: SESSION_ID,
  cwd: CWD,
  transcript_path: TRANSCRIPT_PATH,
  prompt_id: PROMPT_ID,
  agent_id: EXPLORE_AGENT_ID,
  agent_type: "Explore",
};

/** The same sub-agent finishing with its closing message. */
export const subagentStopFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.SubagentStop,
  session_id: SESSION_ID,
  cwd: CWD,
  transcript_path: TRANSCRIPT_PATH,
  prompt_id: PROMPT_ID,
  permission_mode: "bypassPermissions",
  agent_id: EXPLORE_AGENT_ID,
  agent_type: "Explore",
  effort: { level: "medium" },
  stop_hook_active: false,
  agent_transcript_path: `/home/candidate/.claude/projects/-home-candidate-assessment-clone/${SESSION_ID}/subagents/agent-${EXPLORE_AGENT_ID}.jsonl`,
  last_assistant_message: "Defined at src/math.ts:1.",
  background_tasks: [],
  session_crons: [],
};

/** A Stop while a background sub-agent is still running. */
export const stopWithBackgroundTaskFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.Stop,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "bypassPermissions",
  effort: { level: "medium" },
  stop_hook_active: false,
  last_assistant_message: "Started a background count.",
  background_tasks: [
    {
      id: BACKGROUND_AGENT_ID,
      type: "subagent",
      status: "running",
      description: "Count lines in src/math.ts",
      agent_type: "general-purpose",
    },
  ],
  session_crons: [],
};

/** A manual `/compact` given instructions, as it starts. */
export const preCompactFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PreCompact,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  trigger: "manual",
  custom_instructions: "focus on the greeting",
};

/** The same compaction finishing with the summary that replaces the conversation. */
export const postCompactFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostCompact,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  trigger: "manual",
  compact_summary:
    "<summary>\nThe user asked for a one-sentence greeting to Alice.\n</summary>",
};

/** The project CLAUDE.md loading at session start. */
export const instructionsLoadedFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.InstructionsLoaded,
  session_id: SESSION_ID,
  cwd: CWD,
  transcript_path: TRANSCRIPT_PATH,
  file_path: `${CWD}/CLAUDE.md`,
  memory_type: "Project",
  load_reason: "session_start",
};

/** The committed project settings changing mid-session. */
export const configChangeFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.ConfigChange,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  source: "project_settings",
  file_path: `${CWD}/.claude/settings.json`,
};

/** A `cd src` inside a Bash call; the hook's own cwd is already the new one. */
export const cwdChangedFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.CwdChanged,
  session_id: SESSION_ID,
  cwd: `${CWD}/src`,
  prompt_id: PROMPT_ID,
  old_cwd: CWD,
  new_cwd: `${CWD}/src`,
};

/** A task the agent added to its list. */
export const taskCreatedFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.TaskCreated,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  task_id: "1",
  task_subject: "write multiply",
  task_description: "Write multiply function",
};

/** The same task marked done. */
export const taskCompletedFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.TaskCompleted,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  task_id: "1",
  task_subject: "write multiply",
  task_description: "Write multiply function",
};

// The edit-ledger fixtures below were captured from the same Claude Code build;
// the result lives under `tool_response`, and a PreToolUse shares its PostToolUse's tool_use_id.
const EDIT_TOOL_USE_ID = "toolu_019uygypTx9RufUcTUg2RD75";
const GREET_ORIGINAL =
  'export function greet(name: string) {\n  return "hello " + name;\n}\n\nexport const LABEL = "hello";\nexport const OTHER = "hello";\n';
const GREET_EDIT_INPUT = {
  file_path: `${CWD}/src/greet.ts`,
  old_string: '  return "hello " + name;',
  new_string: '  return "hi " + name;',
  replace_all: false,
};

/** The agent proposing an Edit, before the permission check or the write. */
export const preToolUseEditFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PreToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "acceptEdits",
  tool_name: "Edit",
  tool_input: GREET_EDIT_INPUT,
  tool_use_id: EDIT_TOOL_USE_ID,
};

/** The same Edit applied, with the prior file text and Claude Code's own hunks. */
export const postToolUseEditAppliedFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "acceptEdits",
  tool_name: "Edit",
  tool_input: GREET_EDIT_INPUT,
  tool_response: {
    filePath: `${CWD}/src/greet.ts`,
    oldString: GREET_EDIT_INPUT.old_string,
    newString: GREET_EDIT_INPUT.new_string,
    originalFile: GREET_ORIGINAL,
    structuredPatch: [
      {
        oldStart: 1,
        oldLines: 5,
        newStart: 1,
        newLines: 5,
        lines: [
          " export function greet(name: string) {",
          '-  return "hello " + name;',
          '+  return "hi " + name;',
          " }",
          " ",
          ' export const LABEL = "hello";',
        ],
      },
    ],
    userModified: false,
    replaceAll: false,
  },
  tool_use_id: EDIT_TOOL_USE_ID,
  duration_ms: 4,
};

/** A Write creating a new file: no prior text and no hunks. */
export const postToolUseWriteCreateFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  tool_name: "Write",
  tool_input: { file_path: `${CWD}/src/created.txt`, content: "alpha\nbeta\n" },
  tool_response: {
    type: "create",
    filePath: `${CWD}/src/created.txt`,
    content: "alpha\nbeta\n",
    structuredPatch: [],
    originalFile: null,
    userModified: false,
  },
  tool_use_id: "toolu_01FwdVWaJNK7FktBsof9asfe",
  duration_ms: 6,
};

/** A Write overwriting an existing file, reported with its hunks. */
export const postToolUseWriteUpdateFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  tool_name: "Write",
  tool_input: {
    file_path: `${CWD}/src/overwrite.txt`,
    content: "new contents\n",
  },
  tool_response: {
    type: "update",
    filePath: `${CWD}/src/overwrite.txt`,
    content: "new contents\n",
    structuredPatch: [
      {
        oldStart: 1,
        oldLines: 1,
        newStart: 1,
        newLines: 1,
        lines: ["-old contents", "+new contents"],
      },
    ],
    originalFile: "old contents\n",
    userModified: false,
  },
  tool_use_id: "toolu_01FNKdVVCHpZnA9s3EBp51sM",
  duration_ms: 4,
};

/** A NotebookEdit, which names its target `notebook_path` and reports whole-file JSON. */
export const postToolUseNotebookEditFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  tool_name: "NotebookEdit",
  tool_input: {
    notebook_path: `${CWD}/src/nb.ipynb`,
    cell_id: "c1",
    new_source: "x = 2",
  },
  tool_response: {
    new_source: "x = 2",
    old_source: "x = 1\n",
    cell_type: "code",
    language: "python",
    edit_mode: "replace",
    cell_id: "c1",
    error: "",
    notebook_path: `${CWD}/src/nb.ipynb`,
    original_file:
      '{"cells":[{"cell_type":"code","execution_count":null,"id":"c1","metadata":{},"outputs":[],"source":["x = 1\\n"]}],"metadata":{"language_info":{"name":"python"}},"nbformat":4,"nbformat_minor":5}\n',
    updated_file:
      '{\n "cells": [\n  {\n   "cell_type": "code",\n   "execution_count": null,\n   "id": "c1",\n   "metadata": {},\n   "outputs": [],\n   "source": "x = 2"\n  }\n ],\n "metadata": {\n  "language_info": {\n   "name": "python"\n  }\n },\n "nbformat": 4,\n "nbformat_minor": 5\n}',
  },
  tool_use_id: "toolu_01C8K3BWk4MZya3MyM6YUBSd",
  duration_ms: 4,
};

/** An Edit that failed on disk (a read-only directory); a validation failure fires no hook at all. */
export const postToolUseFailureEditFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUseFailure,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  tool_name: "Edit",
  tool_input: {
    file_path: `${CWD}/src/ro/locked.txt`,
    old_string: "locked",
    new_string: "unlocked",
    replace_all: false,
  },
  tool_use_id: "toolu_01UR4SUKZL4W4m1JRNJmjryL",
  error: `EACCES: permission denied, open '${CWD}/src/ro/locked.txt.tmp.37376.5e8f1eb09054'`,
  is_interrupt: false,
  duration_ms: 3,
};

/** A sub-agent proposing an Edit, tagged with its agent_id and the parent's prompt_id. */
export const preToolUseSubagentEditFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PreToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  permission_mode: "acceptEdits",
  agent_id: BACKGROUND_AGENT_ID,
  agent_type: "general-purpose",
  tool_name: "Edit",
  tool_input: {
    file_path: `${CWD}/src/overwrite.txt`,
    old_string: "new contents",
    new_string: "subagent contents",
    replace_all: false,
  },
  tool_use_id: "toolu_01LHTULhrt3UJ8TzYPzh9FDD",
};

// Shaped after Claude Code's Bash result rather than re-captured: check `interrupted`
// and `backgroundTaskId` against a live hook body before relying on them.
/** A background Bash call whose stdout runs past the tool output cap. */
export const postToolUseBashFixture: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: PROMPT_ID,
  tool_name: "Bash",
  tool_input: {
    command: "bun run dev",
    description: "Start the dev server",
    timeout: 120000,
    run_in_background: true,
  },
  tool_response: {
    stdout: "ready\n".repeat(4_000),
    stderr: "",
    interrupted: false,
    isImage: false,
    backgroundTaskId: "bash_01DEVSERVER",
  },
  tool_use_id: "toolu_01BASHBG",
  duration_ms: 41,
};
