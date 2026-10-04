import { describe, expect, test } from "vitest";
import {
  AgentSpanKind,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import { ClaudeHookEventName, SnapshotBoundary } from "@/lib/enums/harness";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { projectEditChanges } from "@/lib/helpers/capture-projector/project-edit-changes";
import { projectSnapshotChanges } from "@/lib/helpers/capture-projector/project-snapshot-changes";
import { rebuildSnapshotChain } from "@/lib/helpers/capture-projector/rebuild-snapshot-chain";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { AgentSpanRow, ProjectedCodeChangeRow } from "@/lib/types/capture";
import {
  postToolUseAgentAsyncFixture,
  postToolUseBashFixture,
  postToolUseEditAppliedFixture,
  preToolUseEditFixture,
  stopFixture,
  stopWithBackgroundTaskFixture,
  subagentStartFixture,
  subagentStopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import {
  atOffset,
  type HookStep,
  type ProjectedHooks,
  projectHooks,
  type SnapshotStep,
  TEST_SCOPE_ID,
  toCapturedSnapshots,
} from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SnapshotScenario = {
  hooks: readonly HookStep[];
  snapshots: readonly SnapshotStep[];
};

type ProjectedScenario = {
  hooks: ProjectedHooks;
  editChanges: ProjectedCodeChangeRow[];
  snapshotChanges: ProjectedCodeChangeRow[];
};

type BashCallInput = {
  toolUseId: string;
  command: string;
  agentId?: string;
};

type TurnSnapshotsInput = {
  patch: string;
  headMoved?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SESSION_ID = "6f1e9c74-2a3b-4c8d-9e10-abcdef012345";
const CWD = "/home/candidate/assessment-clone";
const BACKGROUND_AGENT_ID = "a76ced2a1dfdf105b";
const OTHER_AGENT_ID = "b1c2d3e4f5a6b7c8d";
const DEV_SERVER_TASK_ID = "bash_01DEVSERVER";

const TREE_A = "a".repeat(40);
const TREE_B = "b".repeat(40);
const TREE_C = "c".repeat(40);

const SED_COMMAND = "sed -i 's/10/20/' ./src/queue.ts";

// A foreground call is live from its Post less its duration.
const BASH_DURATION_MS = 2_000;

const QUEUE_PATCH = [
  "diff --git a/src/queue.ts b/src/queue.ts",
  "index 1111111..2222222 100644",
  "--- a/src/queue.ts",
  "+++ b/src/queue.ts",
  "@@ -1,2 +1,2 @@",
  "-export const LIMIT = 10;",
  "+export const LIMIT = 20;",
  " export const NAME = 'queue';",
  "",
].join("\n");

const GREET_PATCH = [
  "diff --git a/src/greet.ts b/src/greet.ts",
  "index 1111111..2222222 100644",
  "--- a/src/greet.ts",
  "+++ b/src/greet.ts",
  "@@ -1,3 +1,3 @@",
  " export function greet(name: string) {",
  '-  return "hello " + name;',
  '+  return "hi " + name;',
  " }",
  "",
].join("\n");

const LOCKFILE_PATCH = [
  "diff --git a/bun.lock b/bun.lock",
  "index 1111111..2222222 100644",
  "--- a/bun.lock",
  "+++ b/bun.lock",
  "@@ -1 +1,2 @@",
  ' "lockfileVersion": 1,',
  '+ "left-pad": "1.3.0",',
  "",
].join("\n");

const GREET_HAND_PATCH = GREET_PATCH.replace('"hi "', '"hey "');

const GREET_TWO_HUNK_PATCH = [
  "diff --git a/src/greet.ts b/src/greet.ts",
  "index 1111111..2222222 100644",
  "--- a/src/greet.ts",
  "+++ b/src/greet.ts",
  "@@ -1,3 +1,3 @@",
  " export function greet(name: string) {",
  '-  return "hello " + name;',
  '+  return "hi " + name;',
  " }",
  "@@ -6 +6 @@",
  '-export const OTHER = "hello";',
  '+export const OTHER = "hey";',
  "",
].join("\n");

const SECOND_PROMPT: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.UserPromptSubmit,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: "prompt_02",
  prompt: "now raise the queue limit",
};

const SECOND_STOP: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.Stop,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: "prompt_02",
  background_tasks: [],
};

const DEV_SERVER_RUNNING_STOP: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.Stop,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: "prompt_01H8XABCDEF",
  background_tasks: [
    { id: DEV_SERVER_TASK_ID, type: "local_bash", status: "running" },
  ],
};

const NOTHING_RUNNING_STOP: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.Stop,
  session_id: SESSION_ID,
  cwd: CWD,
  prompt_id: "prompt_01H8XABCDEF",
  background_tasks: [],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function bashCall({
  toolUseId,
  command,
  agentId,
}: BashCallInput): ClaudeHookEvent {
  return {
    hook_event_name: ClaudeHookEventName.PostToolUse,
    session_id: SESSION_ID,
    cwd: CWD,
    prompt_id: "prompt_01H8XABCDEF",
    ...(agentId ? { agent_id: agentId, agent_type: "general-purpose" } : {}),
    tool_name: "Bash",
    tool_input: { command },
    tool_response: { stdout: "", stderr: "", interrupted: false },
    tool_use_id: toolUseId,
    duration_ms: BASH_DURATION_MS,
  };
}

/** The first turn's two windows: an empty one at the prompt, then `patch` at its Stop. */
function turnSnapshots({
  patch,
  headMoved = false,
}: TurnSnapshotsInput): SnapshotStep[] {
  return [
    {
      hook: userPromptSubmitFixture,
      boundary: SnapshotBoundary.Prompt,
      tree: TREE_A,
      atMs: 500,
    },
    {
      hook: stopFixture,
      boundary: SnapshotBoundary.Stop,
      prevBoundary: SnapshotBoundary.Prompt,
      prevTree: TREE_A,
      tree: TREE_B,
      patch,
      headMoved,
      atMs: 10_500,
    },
  ];
}

async function projectScenario({
  hooks,
  snapshots,
}: SnapshotScenario): Promise<ProjectedScenario> {
  const projected = await projectHooks(hooks);
  const editChanges = await projectEditChanges({
    scopeId: TEST_SCOPE_ID,
    streams: projected.streams,
    events: projected.events,
    bodies: projected.bodies,
    sessions: projected.sessions,
    turns: projected.turns,
  });
  const captured = await toCapturedSnapshots(snapshots);
  const result = await projectSnapshotChanges({
    scopeId: TEST_SCOPE_ID,
    windows: await rebuildSnapshotChain({
      scopeId: TEST_SCOPE_ID,
      snapshots: captured.snapshots,
      hookEvents: projected.events,
    }),
    bodies: captured.bodies,
    events: projected.events,
    sessions: projected.sessions,
    turns: projected.turns,
    spans: projected.spans,
    editChanges,
  });
  return { hooks: projected, ...result };
}

function findShellSpan(hooks: ProjectedHooks, command: string): AgentSpanRow {
  const span = hooks.spans.find(
    ({ detail }) =>
      detail.kind === AgentSpanKind.ToolCall &&
      readStringField(detail.input, "command") === command,
  );
  if (!span) throw new Error(`expected a span running ${command}`);
  return span;
}

function findSubagentSession(hooks: ProjectedHooks, agentId: string): string {
  const session = hooks.sessions.rows.find(
    ({ providerSessionId }) => providerSessionId === agentId,
  );
  if (!session) throw new Error(`expected a session for ${agentId}`);
  return session.id;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectSnapshotChanges", () => {
  test("a change made with no agent writer live is the candidate's", async () => {
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: QUEUE_PATCH }),
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Human,
        attributionBasis: CodeChangeAttributionBasis.NoAgentWriter,
        status: CodeChangeStatus.Applied,
        path: "src/queue.ts",
        candidateSpanIds: null,
        spanId: null,
        sessionId: null,
        turnId: null,
        linesAdded: 1,
        linesRemoved: 1,
        patchTruncated: false,
        proposedAt: null,
        resolvedAt: atOffset(10_000),
      }),
    ]);
    expect(hooks.spans).toEqual([]);
  });

  test("a lockfile in the window becomes no change", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: `${LOCKFILE_PATCH}${QUEUE_PATCH}` }),
    });
    expect(snapshotChanges.map(({ path }) => path)).toEqual(["src/queue.ts"]);
  });

  test("one foreground shell call in the window is credited on its span", async () => {
    const bash = bashCall({ toolUseId: "toolu_FMT", command: "bun run fmt" });
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: bash, atMs: 5_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: QUEUE_PATCH }),
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.AgentShell,
        attributionBasis: CodeChangeAttributionBasis.TurnWindow,
        candidateSpanIds: null,
        spanId: findShellSpan(hooks, "bun run fmt").id,
        sessionId: hooks.sessions.rows[0]?.id,
        turnId: hooks.turns.rows[0]?.id,
      }),
    ]);
  });

  test("two sub-agents' overlapping shell calls leave the change unattributed", async () => {
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        {
          event: { ...subagentStartFixture, agent_id: BACKGROUND_AGENT_ID },
          atMs: 1_000,
        },
        {
          event: { ...subagentStartFixture, agent_id: OTHER_AGENT_ID },
          atMs: 1_100,
        },
        {
          event: bashCall({
            toolUseId: "toolu_TEST",
            command: "bun test",
            agentId: BACKGROUND_AGENT_ID,
          }),
          atMs: 5_000,
        },
        {
          event: bashCall({
            toolUseId: "toolu_LINT",
            command: "bun run lint --fix",
            agentId: OTHER_AGENT_ID,
          }),
          atMs: 5_500,
        },
        {
          event: { ...subagentStopFixture, agent_id: BACKGROUND_AGENT_ID },
          atMs: 8_000,
        },
        {
          event: { ...subagentStopFixture, agent_id: OTHER_AGENT_ID },
          atMs: 8_100,
        },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: QUEUE_PATCH }),
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Unattributed,
        attributionBasis: CodeChangeAttributionBasis.TurnWindow,
        candidateSpanIds: [
          findShellSpan(hooks, "bun test").id,
          findShellSpan(hooks, "bun run lint --fix").id,
        ].toSorted(),
        spanId: null,
        sessionId: null,
        turnId: hooks.turns.rows[0]?.id,
      }),
    ]);
  });

  test("a background sub-agent still running at Stop is credited with the next window", async () => {
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: postToolUseAgentAsyncFixture, atMs: 1_000 },
        {
          event: {
            ...subagentStartFixture,
            agent_id: BACKGROUND_AGENT_ID,
            agent_type: "general-purpose",
          },
          atMs: 1_100,
        },
        { event: stopWithBackgroundTaskFixture, atMs: 10_000 },
        { event: SECOND_PROMPT, atMs: 20_000 },
        {
          event: {
            ...subagentStopFixture,
            agent_id: BACKGROUND_AGENT_ID,
            agent_type: "general-purpose",
          },
          atMs: 25_000,
        },
      ],
      snapshots: [
        ...turnSnapshots({ patch: "" }).map((step) =>
          step.hook === stopFixture
            ? { ...step, hook: stopWithBackgroundTaskFixture }
            : step,
        ),
        {
          hook: SECOND_PROMPT,
          boundary: SnapshotBoundary.Prompt,
          prevBoundary: SnapshotBoundary.Stop,
          prevTree: TREE_B,
          tree: TREE_C,
          patch: QUEUE_PATCH,
          atMs: 20_500,
        },
      ],
    });
    const subagentSpan = hooks.spans.find(
      ({ kind }) => kind === AgentSpanKind.Subagent,
    );
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.AgentShell,
        attributionBasis: CodeChangeAttributionBasis.TurnWindow,
        spanId: subagentSpan?.id,
        sessionId: findSubagentSession(hooks, BACKGROUND_AGENT_ID),
        resolvedAt: atOffset(20_000),
      }),
    ]);
  });

  test("after a lost window, a shell call in the missing stretch is still live", async () => {
    const hooks: HookStep[] = [
      { event: userPromptSubmitFixture, atMs: 0 },
      {
        event: bashCall({ toolUseId: "toolu_FMT", command: "bun run fmt" }),
        atMs: 5_000,
      },
      { event: stopFixture, atMs: 10_000 },
      { event: SECOND_PROMPT, atMs: 20_000 },
    ];
    const [promptWindow, stopWindow] = turnSnapshots({ patch: "" });
    const nextWindow: SnapshotStep = {
      hook: SECOND_PROMPT,
      boundary: SnapshotBoundary.Prompt,
      prevBoundary: SnapshotBoundary.Stop,
      prevTree: TREE_B,
      tree: TREE_C,
      patch: QUEUE_PATCH,
      atMs: 20_500,
    };
    if (!promptWindow || !stopWindow) throw new Error("expected two windows");

    const withGap = await projectScenario({
      hooks,
      snapshots: [promptWindow, nextWindow],
    });
    const unbroken = await projectScenario({
      hooks,
      snapshots: [promptWindow, stopWindow, nextWindow],
    });
    expect(withGap.snapshotChanges[0]).toMatchObject({
      origin: CodeChangeOrigin.AgentShell,
      spanId: findShellSpan(withGap.hooks, "bun run fmt").id,
    });
    expect(unbroken.snapshotChanges[0]).toMatchObject({
      origin: CodeChangeOrigin.Human,
    });
  });

  test("a proposal whose result was lost and whose content differs leaves the change unattributed", async () => {
    const { hooks, editChanges, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: preToolUseEditFixture, atMs: 1_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: GREET_HAND_PATCH }),
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Unattributed,
        attributionBasis: CodeChangeAttributionBasis.TurnWindow,
        path: "src/greet.ts",
        candidateSpanIds: [hooks.spans[0]?.id],
        spanId: null,
        sessionId: hooks.sessions.rows[0]?.id,
        turnId: hooks.turns.rows[0]?.id,
      }),
    ]);
    expect(editChanges[0]?.status).toBe(CodeChangeStatus.Rejected);
  });

  test("a window across a HEAD move attributes nothing", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: QUEUE_PATCH, headMoved: true }),
    });
    expect(snapshotChanges).toEqual([]);
  });

  test("a landed edit takes out only the hunk it explains", async () => {
    const { editChanges, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: preToolUseEditFixture, atMs: 1_000 },
        { event: postToolUseEditAppliedFixture, atMs: 2_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: GREET_TWO_HUNK_PATCH }),
    });
    expect(editChanges[0]?.status).toBe(CodeChangeStatus.Applied);
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Human,
        path: "src/greet.ts",
        linesAdded: 1,
        linesRemoved: 1,
      }),
    ]);
    expect(snapshotChanges[0]?.patch).toContain('+export const OTHER = "hey";');
    expect(snapshotChanges[0]?.patch).not.toContain('"hi "');
  });

  test("a background shell a Stop lists as running is live in the next window", async () => {
    const scenarioFor = (firstStop: ClaudeHookEvent): SnapshotScenario => ({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: postToolUseBashFixture, atMs: 1_000 },
        { event: firstStop, atMs: 10_000 },
        { event: SECOND_PROMPT, atMs: 20_000 },
        { event: SECOND_STOP, atMs: 30_000 },
      ],
      snapshots: [
        ...turnSnapshots({ patch: "" }).map((step) =>
          step.hook === stopFixture ? { ...step, hook: firstStop } : step,
        ),
        {
          hook: SECOND_PROMPT,
          boundary: SnapshotBoundary.Prompt,
          prevBoundary: SnapshotBoundary.Stop,
          prevTree: TREE_B,
          tree: TREE_C,
          patch: QUEUE_PATCH,
          atMs: 20_500,
        },
      ],
    });

    const running = await projectScenario(scenarioFor(DEV_SERVER_RUNNING_STOP));
    const finished = await projectScenario(scenarioFor(NOTHING_RUNNING_STOP));
    expect(running.snapshotChanges[0]).toMatchObject({
      origin: CodeChangeOrigin.AgentShell,
      spanId: findShellSpan(running.hooks, "bun run dev").id,
    });
    expect(finished.snapshotChanges[0]).toMatchObject({
      origin: CodeChangeOrigin.Human,
    });
  });

  test("of two candidate calls, the one whose command names the file is inferred", async () => {
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        {
          event: bashCall({ toolUseId: "toolu_TEST", command: "bun test" }),
          atMs: 4_000,
        },
        {
          event: bashCall({
            toolUseId: "toolu_SED",
            command: SED_COMMAND,
          }),
          atMs: 6_000,
        },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: QUEUE_PATCH }),
    });
    const sed = findShellSpan(hooks, SED_COMMAND);
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.AgentShell,
        attributionBasis: CodeChangeAttributionBasis.Inferred,
        spanId: sed.id,
        candidateSpanIds: [
          findShellSpan(hooks, "bun test").id,
          sed.id,
        ].toSorted(),
      }),
    ]);
  });

  test("a proposal whose result was lost but whose content landed is applied", async () => {
    const { editChanges, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: preToolUseEditFixture, atMs: 1_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ patch: GREET_PATCH }),
    });
    expect(snapshotChanges).toEqual([]);
    expect(editChanges[0]).toMatchObject({
      status: CodeChangeStatus.Applied,
      resolvedAt: atOffset(10_000),
    });
  });
});
