import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  ClaudeEditToolName,
  ClaudeHookEventName,
  ClaudeNotificationType,
  HarnessRouteSegment,
} from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import type { ClaudeHookRegistration } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The status gate closes ingest 15 minutes after submit or close, so the TTL
// only bounds a token left lying around before the assessment starts.
/** How long a minted harness push token stays valid. */
export const HARNESS_PUSH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// Short-lived because it only has to survive the one-line install exchanging it
// for a push token.
/** How long a harness setup token stays valid. */
export const HARNESS_SETUP_TOKEN_TTL_MS = 10 * 60 * 1000;

// A hook-based client posts one request per tool call, far more chatty than the
// sandbox daemon's batched telemetry.
/** Harness telemetry requests accepted per assessment per minute. */
export const HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE = 600;

// Claude Code renamed `Task` to `Agent`; the result it returns names the child's
// agent id, model and totals, which is how a child session gets them.
/** The Claude Code tool a parent calls to start a sub-agent. */
export const HARNESS_CLAUDE_AGENT_TOOL_NAME = "Agent";

/** The Claude Code tool that runs a shell command. */
export const HARNESS_CLAUDE_BASH_TOOL_NAME = "Bash";

// Its input's `plan` is the plan the candidate approved to leave plan mode.
/** The Claude Code tool the agent calls to present its plan and leave plan mode. */
export const HARNESS_CLAUDE_EXIT_PLAN_MODE_TOOL_NAME = "ExitPlanMode";

/** The most agent sessions one assessment may hold before new ones are rejected. */
export const HARNESS_MAX_SESSIONS_PER_ASSESSMENT = 50;

// Separate from the top-level cap so a sub-agent fan-out can never lock the
// candidate out of starting a fresh session of their own.
/** The most sub-agent sessions one top-level session may hold before new ones are rejected. */
export const HARNESS_MAX_SUBAGENTS_PER_SESSION = 200;

/** The longest name (a model, mode, command, type or source) a harness event stores. */
export const HARNESS_EVENT_LABEL_MAX_CHARS = 200;

/** The longest free text (command arguments, a task subject, a denial reason) a harness event stores. */
export const HARNESS_EVENT_DETAIL_MAX_CHARS = 2_000;

/** The longest compaction summary a transcript note keeps as its detail. */
export const HARNESS_COMPACT_SUMMARY_MAX_CHARS = 16_000;

// A per-tool-call hook blocks the agent until we answer, so the ceiling trades a
// dropped event for never stalling the candidate's turn past a few seconds.
/** Seconds a turn-time Claude hook (prompt, tool, stop) waits on our endpoint before Claude gives up. */
export const HARNESS_HOOK_TURN_TIMEOUT_SECONDS = 3;

// SessionEnd fires as the process exits, so it gets a tighter budget than a
// mid-turn hook: a slow answer here only delays the shell prompt returning.
/** Seconds a SessionEnd Claude hook waits on our endpoint before Claude gives up. */
export const HARNESS_HOOK_SESSION_END_TIMEOUT_SECONDS = 2;

// Notification also fires for auth and other UI chatter; only these types say
// something about how the candidate worked with the agent.
const NOTIFICATION_MATCHER = Object.values(ClaudeNotificationType).join("|");

const EDIT_TOOL_MATCHER = Object.values(ClaudeEditToolName).join("|");

/** The Claude tools whose every call the committed hooks bracket with a snapshot. */
export const HARNESS_SNAPSHOT_TOOL_MATCHER = HARNESS_CLAUDE_BASH_TOOL_NAME;

// SessionStart has no http transport in Claude Code, so it is always a command
// hook; the rest follow the writer's transport. Each row names the first
// disclosure version covering it, so a committed file never registers an event
// the candidate's stamped version does not disclose.
/** The Claude hook events both the setup script and the committed settings register. */
export const HARNESS_CLAUDE_HOOK_EVENTS: readonly ClaudeHookRegistration[] = [
  {
    event: ClaudeHookEventName.SessionStart,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: true,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V3,
  },
  {
    event: ClaudeHookEventName.UserPromptSubmit,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V3,
  },
  {
    event: ClaudeHookEventName.PostToolUse,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V3,
  },
  {
    event: ClaudeHookEventName.PostToolUseFailure,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V3,
  },
  {
    event: ClaudeHookEventName.Stop,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V3,
  },
  {
    event: ClaudeHookEventName.StopFailure,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V3,
  },
  {
    event: ClaudeHookEventName.SessionEnd,
    timeoutSeconds: HARNESS_HOOK_SESSION_END_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V3,
  },
  {
    event: ClaudeHookEventName.UserPromptExpansion,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.PermissionRequest,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.PermissionDenied,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  // PostToolBatch blocks the next model call until it answers, so it rides the
  // async command hook to keep a slow endpoint off the candidate's turn.
  {
    event: ClaudeHookEventName.PostToolBatch,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: true,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.Notification,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
    matcher: NOTIFICATION_MATCHER,
  },
  {
    event: ClaudeHookEventName.SubagentStart,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.SubagentStop,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.PreCompact,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.PostCompact,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.InstructionsLoaded,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.ConfigChange,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.PostModelSwitch,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.CwdChanged,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.TaskCreated,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  {
    event: ClaudeHookEventName.TaskCompleted,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: false,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V5,
  },
  // PreToolUse blocks the tool until it answers, so it rides the async command
  // hook; its proposal may then land after the tool's own PostToolUse.
  {
    event: ClaudeHookEventName.PreToolUse,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: true,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V6,
    matcher: EDIT_TOOL_MATCHER,
  },
  // Gives a shell command's span its true start, so a snapshot window bracketing
  // the command can be matched to it.
  {
    event: ClaudeHookEventName.PreToolUse,
    timeoutSeconds: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
    commandOnly: true,
    sinceDisclosureVersion: AssessmentDisclosureVersion.V9,
    matcher: HARNESS_SNAPSHOT_TOOL_MATCHER,
  },
];

// Cursor sets CURSOR_VERSION in hook environments and replays Claude's settings
// file, so a command hook tags its POST and the route drops Cursor's copy.
/** The request header a committed command hook uses to name the host running it. */
export const HARNESS_HOST_HEADER = "X-Harness-Host";

// A committed token must outlive a long assessment but no longer; the ingest
// gate still kills it 15 minutes after submit or close.
/** How long past the due date a committed repo token stays valid. */
export const HARNESS_REPO_TOKEN_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

// Doubles as the idempotency marker: a settings file carrying this comment was
// written by provisioning, so a replay leaves it alone.
/** The `$comment` provisioning writes into the committed Claude settings file. */
export const HARNESS_COMMITTED_SETTINGS_MARKER =
  "Telos assessment capture v1 — start claude at the repository root; see the assessment page for what is collected";

// Bumped by every PR that changes what the committed file registers, so a later
// reader can tell which repositories carry which hook set.
/** The version of the capture settings provisioning commits today. */
export const HARNESS_COMMITTED_SETTINGS_VERSION = 6;

/** Where provisioning commits the shared Claude Code settings file. */
export const HARNESS_COMMITTED_SETTINGS_PATH = ".claude/settings.json";

// A local settings file is read from the repository root even in subdirectories,
// and a hooks directory holds scripts a settings file can run, so a change to
// either is as much a change to capture as editing the shared file.
/** Repository paths whose post-baseline change flags the capture configuration as modified. */
export const HARNESS_CAPTURE_CONFIG_PATHS = [
  HARNESS_COMMITTED_SETTINGS_PATH,
  ".claude/settings.local.json",
  ".claude/hooks",
] as const;

// A single hook body is one tool call's payload; the ceiling is generous because
// a large Write or Read output is capped downstream, not rejected at the edge.
/** Largest Claude hook request body the endpoint accepts, in bytes. */
export const HOOK_BODY_LIMIT_BYTES = 8 * 1024 * 1024;

/** What Claude Code shows a candidate whose prompt was refused because nothing was recording. */
export const UNRECORDED_PROMPT_BLOCK_REASON =
  "Recording stopped. Return to Telos to keep working.";

// A fixed namespace makes uuidv5 deterministic across processes, so the same
// hook key always yields the same client event id and dedups on redelivery.
/** The uuidv5 namespace that turns a hook's natural key into a stable client event id. */
export const HARNESS_EVENT_NAMESPACE = "a7c1e6d2-9b34-4f88-8e21-0c5d3a9f7b62";

// Large enough for any hand-reviewable edit; a generated or vendored rewrite is
// cut at a line boundary and flagged truncated rather than stored whole.
/** The longest unified diff one edit-ledger row stores, per patch column. */
export const HARNESS_CODE_EDIT_PATCH_MAX_CHARS = 262_144;

// A fixed namespace, distinct from the event one, so an edit's id can never
// collide with a session event id derived from the same tool use.
/** The uuidv5 namespace that turns an edit's tool use into a stable client edit id. */
export const HARNESS_CODE_EDIT_NAMESPACE =
  "3e0b6f58-71c2-4d9a-b4e3-5a8c2f1d6e90";

// Copilot posts through Claude Code's shared hook route, so it can only be told
// apart by the request User-Agent, matched lowercased. PLACEHOLDER: verify these
// against a captured Copilot User-Agent before trusting the provenance.
/** Lowercased User-Agent substrings that mark a GitHub Copilot harness on the shared Claude route. */
export const COPILOT_USER_AGENT_MARKERS = ["copilot"] as const;

// Copilot reads Claude Code's settings file and http hooks, so it rides the same
// `claude-code` route; each later harness maps to its own segment.
/** The route segment each provider's hook and setup routes post to. */
export const HARNESS_PROVIDER_ROUTE_SEGMENTS: Record<
  AgentProviderKind,
  HarnessRouteSegment
> = {
  [AgentProviderKind.ClaudeCode]: HarnessRouteSegment.ClaudeCode,
  [AgentProviderKind.Copilot]: HarnessRouteSegment.ClaudeCode,
};

// Matched against the basename of a Read or edit path; a hit drops the contents
// so a secret file never enters the transcript or edit ledger, while the call still shows.
/** Basename globs whose file contents are withheld from a captured Read tool result or edit diff. */
export const HARNESS_SENSITIVE_FILE_PATTERNS = [
  ".env*",
  "*.pem",
  "id_*",
  "*.key",
] as const;

// sha256 of the git common dir and toplevel, hashed on device so the server
// tells clones and worktrees apart without ever seeing a local path.
/** The shape of the on-device key naming one real git worktree. */
export const HARNESS_GIT_WORKTREE_KEY_PATTERN = /^[0-9a-f]{64}$/;

/** The longest branch or directory name a snapshot's git context may carry. */
export const HARNESS_GIT_NAME_MAX_CHARS = 255;

/** The slug prefix of a harness worktree row after the first, followed by its key's head. */
export const HARNESS_WORKTREE_SLUG_PREFIX = "w-";

/** The branch a harness worktree row records while its HEAD is detached. */
export const HARNESS_DETACHED_BRANCH_NAME = "(detached)";

/** The first disclosure whose committed hooks record the agent's file edits in the edit ledger. */
export const HARNESS_EDIT_LEDGER_SINCE_DISCLOSURE_VERSION =
  AssessmentDisclosureVersion.V6;

/** The first disclosure whose committed hooks snapshot the working tree at each turn edge. */
export const HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION =
  AssessmentDisclosureVersion.V7;

/** Where provisioning commits the working-tree snapshot script the Claude hooks run. */
export const HARNESS_SNAPSHOT_SCRIPT_PATH = ".claude/hooks/telos-snapshot.sh";

// The hook is synchronous so the snapshot is exact at the turn boundary; the
// upload is backgrounded, so this only bounds the local git work.
/** How long Claude Code waits on the snapshot hook before killing it, in seconds. */
export const HARNESS_SNAPSHOT_HOOK_TIMEOUT_SECONDS = 10;

// A per-command snapshot fires on every Bash call, so a held lock is waited out
// in short steps; past them the snapshot is skipped and the next one catches up.
/** How many 50 ms steps the snapshot script waits on another run's lock before giving up. */
export const HARNESS_SNAPSHOT_LOCK_WAIT_STEPS = 20;

// The script cuts its manifest at this many bytes, so a vendored or generated
// rewrite arrives with its file list truncated rather than rejected.
/** The largest raw `git diff-tree` manifest the snapshot script uploads, in bytes. */
export const HARNESS_SNAPSHOT_MANIFEST_MAX_BYTES = 500_000;

/** The most changed files one snapshot window keeps from its manifest. */
export const HARNESS_SNAPSHOT_MAX_FILES = 2_000;

/** The largest single file version the snapshot script uploads, in bytes. */
export const HARNESS_SNAPSHOT_FILE_MAX_BYTES = 1_000_000;

// A version past either cap is never sent, so its content stays unknown and the
// window's change to that file is kept as truncated.
/** The most file-version bytes one snapshot upload carries in total. */
export const HARNESS_SNAPSHOT_BLOBS_MAX_BYTES = 3_000_000;

/** Largest snapshot upload the endpoint accepts: the event, manifest and capped blobs plus overhead. */
export const HARNESS_SNAPSHOT_BODY_LIMIT_BYTES = 6 * 1024 * 1024;

/** Largest missing-versions request the endpoint accepts: the capped manifest plus overhead. */
export const HARNESS_SNAPSHOT_MISSING_BODY_LIMIT_BYTES = 1024 * 1024;

// A range past this is cut and its torn last line left for the next run, so one
// upload stays bounded however long the agent ran between hooks.
/** The most transcript bytes one upload carries. */
export const HARNESS_TRANSCRIPT_RANGE_MAX_BYTES = 5 * 1024 * 1024;

// Async, so this never delays the candidate; it only bounds a slow upload.
/** How long Claude Code lets the transcript hook run before killing it, in seconds. */
export const HARNESS_TRANSCRIPT_HOOK_TIMEOUT_SECONDS = 30;

/** Largest transcript upload the endpoint accepts: the capped range plus overhead. */
export const HARNESS_TRANSCRIPT_BODY_LIMIT_BYTES =
  HARNESS_TRANSCRIPT_RANGE_MAX_BYTES + 1024 * 1024;

// /////////////////////////////////////////////
/* Editor extension */
// /////////////////////////////////////////////

// One reading below WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS, so a beat that lands a
// little late still caps to a full interval and never reads as time away.
/** How often the connected extension reports the candidate is still present. */
export const HARNESS_HEARTBEAT_INTERVAL_MS = 30_000;

// A save this close to an agent's own write is the agent's edit landing on disk,
// not the candidate typing, so it is dropped rather than counted as a manual save.
/** How near an agent file-write a save must fall to be suppressed as agent-caused. */
export const HARNESS_AGENT_SAVE_SUPPRESSION_MS = 2_000;

// A diff opened within this of a turn finishing is the candidate reviewing that
// turn's output, which is what the review-after-turn rate is meant to measure.
/** How soon after a turn a diff dwell must start to count as reviewing that turn. */
export const HARNESS_DIFF_REVIEW_WINDOW_MS = 2 * 60 * 1000;

// Only writes within the suppression window can ever match a save, so the list
// the identity endpoint returns is capped to the most recent handful.
/** The most recent agent file-writes GET /me returns for save suppression. */
export const HARNESS_RECENT_AGENT_WRITES_LIMIT = 50;

// Bounds how far back agent writes are looked up so the list is the last few
// turns' worth, not the whole assessment's history.
/** How far back GET /me looks for recent agent file-writes. */
export const HARNESS_RECENT_AGENT_WRITES_WINDOW_MS = 5 * 60 * 1000;

// Derived from the extension's publisher and name in vscode-extension/package.json;
// shared so the dashboard link and the extension's own "open Marketplace" agree.
/** The Marketplace listing for the VS Code-family editor extension. */
export const HARNESS_EXTENSION_MARKETPLACE_URL =
  "https://marketplace.visualstudio.com/items?itemName=telos.telos-harness";
