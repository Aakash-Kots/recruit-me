import { ClaudeHookEventName, SnapshotBoundary } from "@/lib/enums/harness";
import type { ClaudeHookEvent } from "@/lib/schemas";
import {
  permissionRequestFixture,
  postCompactFixture,
  postToolUseAgentFixture,
  postToolUseEditAppliedFixture,
  postToolUseFailureFixture,
  preCompactFixture,
  preToolUseEditFixture,
  sessionStartStartupFixture,
  stopFixture,
  subagentStartFixture,
  subagentStopFixture,
  userPromptSubmitPlanModeFixture,
} from "../harness/claude-hook-fixtures";
import {
  extensionDiffFileViewedFixture,
  extensionDiffPanelDwellFixture,
  extensionFileSavedFixture,
  extensionIdleEndedFixture,
  extensionIdleStartedFixture,
  extensionTerminalCommandFixture,
} from "../capture/extension-fixtures";
import type {
  ExtensionStep,
  HookStep,
  SnapshotFileStep,
  SnapshotStep,
} from "../capture-projector/_capture-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The Explore sub-agent the SubagentStart and SubagentStop fixtures carry.
const EXPLORE_AGENT_ID = "a9465b0fec5bb2d25";

const TREE_A = "a".repeat(40);
const TREE_B = "b".repeat(40);
const TREE_C = "c".repeat(40);

const SECOND_PROMPT: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.UserPromptSubmit,
  session_id: sessionStartStartupFixture.session_id,
  cwd: sessionStartStartupFixture.cwd,
  prompt_id: "prompt_02",
  permission_mode: "default",
  prompt: "now raise the queue limit",
};

const SECOND_STOP: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.Stop,
  session_id: sessionStartStartupFixture.session_id,
  cwd: sessionStartStartupFixture.cwd,
  prompt_id: "prompt_02",
  background_tasks: [],
};

// The candidate hand-edits the queue between the two turns: two changed lines.
const QUEUE_BEFORE = "export const LIMIT = 10;\nexport const NAME = 'queue';\n";

const QUEUE_FILE: SnapshotFileStep = {
  path: "src/queue.ts",
  before: QUEUE_BEFORE,
  after: QUEUE_BEFORE.replace("10", "20"),
};

// The first turn: a plan-mode prompt, a permission prompt, a failed check, an
// applied edit, an Explore sub-agent making one call, and a manual compaction.
// The second turn proposes an edit that is never applied.
/** Every hook of the feature scenario's one session. */
export const FEATURE_HOOKS: readonly HookStep[] = [
  { event: sessionStartStartupFixture, atMs: 0 },
  { event: userPromptSubmitPlanModeFixture, atMs: 1_000 },
  { event: permissionRequestFixture, atMs: 1_500 },
  { event: postToolUseFailureFixture, atMs: 2_000 },
  { event: preToolUseEditFixture, atMs: 2_500 },
  { event: postToolUseEditAppliedFixture, atMs: 3_000 },
  { event: subagentStartFixture, atMs: 3_500 },
  {
    event: {
      ...postToolUseFailureFixture,
      agent_id: EXPLORE_AGENT_ID,
      agent_type: "Explore",
      tool_use_id: "toolu_01SUBAGENTBASH",
    },
    atMs: 4_000,
  },
  { event: subagentStopFixture, atMs: 5_000 },
  { event: postToolUseAgentFixture, atMs: 5_500 },
  { event: preCompactFixture, atMs: 6_000 },
  { event: postCompactFixture, atMs: 6_500 },
  { event: stopFixture, atMs: 10_000 },
  { event: SECOND_PROMPT, atMs: 40_000 },
  {
    event: {
      ...preToolUseEditFixture,
      prompt_id: "prompt_02",
      tool_use_id: "toolu_01REFUSEDEDIT",
    },
    atMs: 41_000,
  },
  { event: SECOND_STOP, atMs: 50_000 },
];

/** The scenario's checkout windows: the hand edit lands in the window opened by the second prompt. */
export const FEATURE_SNAPSHOTS: readonly SnapshotStep[] = [
  {
    hook: userPromptSubmitPlanModeFixture,
    boundary: SnapshotBoundary.Prompt,
    tree: TREE_A,
    atMs: 1_200,
  },
  {
    hook: stopFixture,
    boundary: SnapshotBoundary.Stop,
    openedBy: {
      boundary: SnapshotBoundary.Prompt,
      sessionId: userPromptSubmitPlanModeFixture.session_id,
      hookKey: userPromptSubmitPlanModeFixture.prompt_id ?? null,
    },
    prevTree: TREE_A,
    tree: TREE_B,
    atMs: 10_500,
  },
  {
    hook: SECOND_PROMPT,
    boundary: SnapshotBoundary.Prompt,
    openedBy: {
      boundary: SnapshotBoundary.Stop,
      sessionId: stopFixture.session_id,
      hookKey: stopFixture.prompt_id ?? null,
    },
    prevTree: TREE_B,
    tree: TREE_C,
    files: [QUEUE_FILE],
    atMs: 40_500,
  },
];

// The candidate reviews the first turn's diff, idles 18s, then saves the hand
// edit and runs the tests before the second prompt; the second turn goes unreviewed.
/** The scenario's editor extension events. */
export const FEATURE_EXTENSION: readonly ExtensionStep[] = [
  { event: extensionDiffPanelDwellFixture, atMs: 11_000 },
  { event: extensionDiffFileViewedFixture, atMs: 11_500 },
  { event: extensionIdleStartedFixture, atMs: 12_000 },
  { event: extensionIdleEndedFixture, atMs: 30_000 },
  { event: extensionFileSavedFixture, atMs: 35_000 },
  { event: extensionTerminalCommandFixture, atMs: 36_000 },
];
