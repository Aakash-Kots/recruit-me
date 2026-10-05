import { describe, expect, test } from "vitest";
import { CAPTURE_PROJECTOR_VERSION } from "@/lib/constants/capture";
import {
  AgentSpanKind,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
  HumanActionKind,
} from "@/lib/enums/capture";
import { ClaudeHookEventName, SnapshotBoundary } from "@/lib/enums/harness";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { projectEditChanges } from "@/lib/helpers/capture-projector/project-edit-changes";
import { projectSnapshotChanges } from "@/lib/helpers/capture-projector/project-snapshot-changes";
import { rebuildSnapshotChain } from "@/lib/helpers/capture-projector/rebuild-snapshot-chain";
import type { ClaudeHookEvent, SnapshotOpener } from "@/lib/schemas";
import type {
  AgentSpanRow,
  HumanActionRow,
  ProjectedCodeChangeRow,
} from "@/lib/types/capture";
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
  type SnapshotFileStep,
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
  fileSaves?: readonly HumanActionRow[];
};

type FileSaveInput = {
  path: string;
  atMs: number;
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

type CommandSnapshotsInput = {
  /** What the candidate changed between the two commands; nothing uploads then when empty. */
  handFiles: readonly SnapshotFileStep[];
};

type TurnSnapshotsInput = {
  files: readonly SnapshotFileStep[];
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
const TREE_D = "d".repeat(40);

const SED_COMMAND = "sed -i 's/10/20/' ./src/queue.ts";
const CODEGEN_COMMAND = "bun run codegen";

const PROMPT_ID = "prompt_01H8XABCDEF";

const FIRST_PROMPT_OPENER: SnapshotOpener = {
  boundary: SnapshotBoundary.Prompt,
  sessionId: SESSION_ID,
  hookKey: PROMPT_ID,
};

const FIRST_STOP_OPENER: SnapshotOpener = {
  boundary: SnapshotBoundary.Stop,
  sessionId: SESSION_ID,
  hookKey: PROMPT_ID,
};

// A foreground call is live from its Post less its duration.
const BASH_DURATION_MS = 2_000;

const QUEUE_BEFORE = "export const LIMIT = 10;\nexport const NAME = 'queue';\n";

const QUEUE_FILE: SnapshotFileStep = {
  path: "src/queue.ts",
  before: QUEUE_BEFORE,
  after: QUEUE_BEFORE.replace("10", "20"),
};

const GREET_ORIGINAL =
  'export function greet(name: string) {\n  return "hello " + name;\n}\n\nexport const LABEL = "hello";\nexport const OTHER = "hello";\n';

// What the Edit fixtures leave the file as.
const GREET_EDITED = GREET_ORIGINAL.replace('"hello " + name', '"hi " + name');

const GREET_FILE: SnapshotFileStep = {
  path: "src/greet.ts",
  before: GREET_ORIGINAL,
  after: GREET_EDITED,
};

const GREET_HAND_FILE: SnapshotFileStep = {
  ...GREET_FILE,
  after: GREET_ORIGINAL.replace('"hello " + name', '"hey " + name'),
};

const GREET_EDITED_AND_HAND_FILE: SnapshotFileStep = {
  ...GREET_FILE,
  after: GREET_EDITED.replace('OTHER = "hello"', 'OTHER = "hey"'),
};

// The candidate rewrote the very line the agent's edit had just written.
const GREET_REWRITTEN_FILE: SnapshotFileStep = {
  ...GREET_FILE,
  after: GREET_EDITED.replace('"hi " + name', '"hey " + name'),
};

const GENERATED_FILE: SnapshotFileStep = {
  path: "src/generated.ts",
  before: null,
  after: "export const VERSION = 1;\n",
};

const LOCKFILE: SnapshotFileStep = {
  path: "bun.lock",
  before: '"lockfileVersion": 1,\n',
  after: '"lockfileVersion": 1,\n"left-pad": "1.3.0",\n',
};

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
    prompt_id: PROMPT_ID,
    ...(agentId ? { agent_id: agentId, agent_type: "general-purpose" } : {}),
    tool_name: "Bash",
    tool_input: { command },
    tool_response: { stdout: "", stderr: "", interrupted: false },
    tool_use_id: toolUseId,
    duration_ms: BASH_DURATION_MS,
  };
}

function bashPre({ toolUseId, command }: BashCallInput): ClaudeHookEvent {
  return {
    hook_event_name: ClaudeHookEventName.PreToolUse,
    session_id: SESSION_ID,
    cwd: CWD,
    prompt_id: PROMPT_ID,
    tool_name: "Bash",
    tool_input: { command },
    tool_use_id: toolUseId,
  };
}

function fileSave({ path, atMs }: FileSaveInput): HumanActionRow {
  return {
    id: `save-${atMs}`,
    scopeId: TEST_SCOPE_ID,
    projectorVersion: CAPTURE_PROJECTOR_VERSION,
    kind: HumanActionKind.FileSaved,
    path,
    command: null,
    exitCode: null,
    verificationCategory: null,
    startedAt: atOffset(atMs),
    endedAt: atOffset(atMs),
    durationMs: 0,
  };
}

/** The first turn's two windows: an empty one at the prompt, then `files` at its Stop. */
function turnSnapshots({
  files,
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
      openedBy: FIRST_PROMPT_OPENER,
      prevTree: TREE_A,
      tree: TREE_B,
      files,
      headMoved,
      atMs: 10_500,
    },
  ];
}

// A codegen then a sed, each bracketed by its own Pre and Post, in one turn.
function twoCommandHooks(): HookStep[] {
  const codegen = { toolUseId: "toolu_CODEGEN", command: CODEGEN_COMMAND };
  const sed = { toolUseId: "toolu_SED", command: SED_COMMAND };
  return [
    { event: userPromptSubmitFixture, atMs: 0 },
    { event: bashPre(codegen), atMs: 2_000 },
    { event: bashCall(codegen), atMs: 4_000 },
    { event: bashPre(sed), atMs: 6_000 },
    { event: bashCall(sed), atMs: 8_000 },
    { event: stopFixture, atMs: 10_000 },
  ];
}

/** What the script uploads for twoCommandHooks: only the observations whose tree moved, plus the turn's two ends. */
function twoCommandSnapshots({
  handFiles,
}: CommandSnapshotsInput): SnapshotStep[] {
  const codegenPre: SnapshotOpener = {
    boundary: SnapshotBoundary.ToolPre,
    sessionId: SESSION_ID,
    hookKey: "toolu_CODEGEN",
  };
  const codegenPost: SnapshotOpener = {
    ...codegenPre,
    boundary: SnapshotBoundary.ToolPost,
  };
  const sedPre: SnapshotOpener = { ...codegenPre, hookKey: "toolu_SED" };
  const sedPost: SnapshotOpener = {
    ...sedPre,
    boundary: SnapshotBoundary.ToolPost,
  };
  const handWindow: SnapshotStep[] =
    handFiles.length === 0
      ? []
      : [
          {
            hook: bashPre({ toolUseId: "toolu_SED", command: SED_COMMAND }),
            boundary: SnapshotBoundary.ToolPre,
            openedBy: codegenPost,
            prevTree: TREE_B,
            tree: TREE_D,
            files: handFiles,
            atMs: 6_500,
          },
        ];
  return [
    {
      hook: userPromptSubmitFixture,
      boundary: SnapshotBoundary.Prompt,
      tree: TREE_A,
      atMs: 500,
    },
    {
      hook: bashCall({ toolUseId: "toolu_CODEGEN", command: CODEGEN_COMMAND }),
      boundary: SnapshotBoundary.ToolPost,
      openedBy: codegenPre,
      prevTree: TREE_A,
      tree: TREE_B,
      files: [GENERATED_FILE],
      atMs: 4_500,
    },
    ...handWindow,
    {
      hook: bashCall({ toolUseId: "toolu_SED", command: SED_COMMAND }),
      boundary: SnapshotBoundary.ToolPost,
      openedBy: handFiles.length === 0 ? sedPre : codegenPost,
      prevTree: handFiles.length === 0 ? TREE_B : TREE_D,
      tree: TREE_C,
      files: [QUEUE_FILE],
      atMs: 8_500,
    },
    {
      hook: stopFixture,
      boundary: SnapshotBoundary.Stop,
      openedBy: sedPost,
      prevTree: TREE_C,
      tree: TREE_C,
      atMs: 10_500,
    },
  ];
}

async function projectScenario({
  hooks,
  snapshots,
  fileSaves = [],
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
      spans: projected.spans,
    }),
    fileContents: captured.fileContents,
    events: projected.events,
    sessions: projected.sessions,
    turns: projected.turns,
    spans: projected.spans,
    fileSaves,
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
  test("a change while a turn ran but no writer was live is untracked", async () => {
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [QUEUE_FILE] }),
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Untracked,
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

  test("a change no writer explains, saved in the editor mid-turn, is the candidate's", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [QUEUE_FILE] }),
      fileSaves: [fileSave({ path: "src/queue.ts", atMs: 5_000 })],
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Human,
        attributionBasis: CodeChangeAttributionBasis.EditorSave,
        path: "src/queue.ts",
        spanId: null,
      }),
    ]);
  });

  test("a save of another file, or outside the window, leaves the change untracked", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [QUEUE_FILE] }),
      fileSaves: [
        fileSave({ path: "src/greet.ts", atMs: 5_000 }),
        fileSave({ path: "src/queue.ts", atMs: 12_000 }),
      ],
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Untracked,
        attributionBasis: CodeChangeAttributionBasis.NoAgentWriter,
      }),
    ]);
  });

  test("a save beside a live writer keeps the writer's credit", async () => {
    const bash = bashCall({ toolUseId: "toolu_FMT", command: "bun run fmt" });
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: bash, atMs: 5_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [QUEUE_FILE] }),
      fileSaves: [fileSave({ path: "src/queue.ts", atMs: 4_000 })],
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.AgentShell,
        spanId: findShellSpan(hooks, "bun run fmt").id,
      }),
    ]);
  });

  test("a lockfile in the window becomes no change", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [LOCKFILE, QUEUE_FILE] }),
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
      snapshots: turnSnapshots({ files: [QUEUE_FILE] }),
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
      snapshots: turnSnapshots({ files: [QUEUE_FILE] }),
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
        ...turnSnapshots({ files: [] }).map((step) =>
          step.hook === stopFixture
            ? { ...step, hook: stopWithBackgroundTaskFixture }
            : step,
        ),
        {
          hook: SECOND_PROMPT,
          boundary: SnapshotBoundary.Prompt,
          openedBy: FIRST_STOP_OPENER,
          prevTree: TREE_B,
          tree: TREE_C,
          files: [QUEUE_FILE],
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

  test("after a lost window, the next still opens at the hook its opener names", async () => {
    const hooks: HookStep[] = [
      { event: userPromptSubmitFixture, atMs: 0 },
      {
        event: bashCall({ toolUseId: "toolu_FMT", command: "bun run fmt" }),
        atMs: 5_000,
      },
      { event: stopFixture, atMs: 10_000 },
      { event: SECOND_PROMPT, atMs: 20_000 },
    ];
    const [promptWindow, stopWindow] = turnSnapshots({ files: [] });
    const nextWindow: SnapshotStep = {
      hook: SECOND_PROMPT,
      boundary: SnapshotBoundary.Prompt,
      openedBy: FIRST_STOP_OPENER,
      prevTree: TREE_B,
      tree: TREE_C,
      files: [QUEUE_FILE],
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
    expect(withGap.snapshotChanges).toEqual(unbroken.snapshotChanges);
    expect(withGap.snapshotChanges[0]).toMatchObject({
      origin: CodeChangeOrigin.Human,
      attributionBasis: CodeChangeAttributionBasis.IdleWindow,
    });
  });

  test("a proposal whose result was lost and whose content differs leaves the change unattributed", async () => {
    const { hooks, editChanges, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: preToolUseEditFixture, atMs: 1_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [GREET_HAND_FILE] }),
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
      snapshots: turnSnapshots({ files: [QUEUE_FILE], headMoved: true }),
    });
    expect(snapshotChanges).toEqual([]);
  });

  test("a landed edit takes out only the change it explains", async () => {
    const { editChanges, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: preToolUseEditFixture, atMs: 1_000 },
        { event: postToolUseEditAppliedFixture, atMs: 2_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [GREET_EDITED_AND_HAND_FILE] }),
    });
    expect(editChanges[0]?.status).toBe(CodeChangeStatus.Applied);
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Untracked,
        path: "src/greet.ts",
        linesAdded: 1,
        linesRemoved: 1,
        beforeContent: GREET_EDITED,
        afterContent: GREET_EDITED_AND_HAND_FILE.after,
        resolvedAt: atOffset(10_000),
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
        ...turnSnapshots({ files: [] }).map((step) =>
          step.hook === stopFixture ? { ...step, hook: firstStop } : step,
        ),
        {
          hook: SECOND_PROMPT,
          boundary: SnapshotBoundary.Prompt,
          openedBy: FIRST_STOP_OPENER,
          prevTree: TREE_B,
          tree: TREE_C,
          files: [QUEUE_FILE],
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
      attributionBasis: CodeChangeAttributionBasis.IdleWindow,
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
      snapshots: turnSnapshots({ files: [QUEUE_FILE] }),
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
      snapshots: turnSnapshots({ files: [GREET_FILE] }),
    });
    expect(snapshotChanges).toEqual([]);
    expect(editChanges[0]).toMatchObject({
      status: CodeChangeStatus.Applied,
      resolvedAt: atOffset(10_000),
    });
  });

  test("a rewrite of the agent's own line is replayed from the edit's result", async () => {
    const { editChanges, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: preToolUseEditFixture, atMs: 1_000 },
        { event: postToolUseEditAppliedFixture, atMs: 2_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [GREET_REWRITTEN_FILE] }),
    });
    expect(editChanges[0]?.status).toBe(CodeChangeStatus.Applied);
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        path: "src/greet.ts",
        linesAdded: 1,
        linesRemoved: 1,
        beforeContent: GREET_EDITED,
        afterContent: GREET_REWRITTEN_FILE.after,
      }),
    ]);
    expect(snapshotChanges[0]?.patch).toContain('-  return "hi " + name;');
    expect(snapshotChanges[0]?.patch).toContain('+  return "hey " + name;');
  });

  test("a change between turns is the candidate's", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
        { event: SECOND_PROMPT, atMs: 20_000 },
      ],
      snapshots: [
        ...turnSnapshots({ files: [] }),
        {
          hook: SECOND_PROMPT,
          boundary: SnapshotBoundary.Prompt,
          openedBy: FIRST_STOP_OPENER,
          prevTree: TREE_B,
          tree: TREE_C,
          files: [QUEUE_FILE],
          atMs: 20_500,
        },
      ],
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Human,
        attributionBasis: CodeChangeAttributionBasis.IdleWindow,
        path: "src/queue.ts",
        linesAdded: 1,
        linesRemoved: 1,
        resolvedAt: atOffset(20_000),
      }),
    ]);
  });

  test("a file whose versions weren't uploaded is one change of unknown size", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({
        files: [{ ...QUEUE_FILE, isUploaded: false }],
      }),
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        path: "src/queue.ts",
        patch: "",
        patchTruncated: true,
        linesAdded: 0,
        linesRemoved: 0,
        beforeContent: null,
        afterContent: null,
      }),
    ]);
  });

  test("two changing commands in a turn are each credited on their own span", async () => {
    const { hooks, editChanges, snapshotChanges } = await projectScenario({
      hooks: twoCommandHooks(),
      snapshots: twoCommandSnapshots({ handFiles: [] }),
    });
    expect(editChanges).toEqual([]);
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        path: "src/generated.ts",
        origin: CodeChangeOrigin.AgentShell,
        attributionBasis: CodeChangeAttributionBasis.CommandWindow,
        candidateSpanIds: null,
        spanId: findShellSpan(hooks, CODEGEN_COMMAND).id,
        resolvedAt: atOffset(4_000),
      }),
      expect.objectContaining({
        path: "src/queue.ts",
        origin: CodeChangeOrigin.AgentShell,
        attributionBasis: CodeChangeAttributionBasis.CommandWindow,
        candidateSpanIds: null,
        spanId: findShellSpan(hooks, SED_COMMAND).id,
        resolvedAt: atOffset(8_000),
      }),
    ]);
  });

  test("a hand edit between two commands, saved in the editor, is the candidate's", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: twoCommandHooks(),
      snapshots: twoCommandSnapshots({ handFiles: [GREET_HAND_FILE] }),
      fileSaves: [fileSave({ path: "src/greet.ts", atMs: 5_000 })],
    });
    expect(
      snapshotChanges.find(({ path }) => path === "src/greet.ts"),
    ).toMatchObject({
      origin: CodeChangeOrigin.Human,
      attributionBasis: CodeChangeAttributionBasis.EditorSave,
      resolvedAt: atOffset(6_000),
    });
  });

  test("an unsaved hand edit between two commands is untracked", async () => {
    const { snapshotChanges } = await projectScenario({
      hooks: twoCommandHooks(),
      snapshots: twoCommandSnapshots({ handFiles: [GREET_HAND_FILE] }),
    });
    expect(
      snapshotChanges.find(({ path }) => path === "src/greet.ts"),
    ).toMatchObject({
      origin: CodeChangeOrigin.Untracked,
      attributionBasis: CodeChangeAttributionBasis.NoAgentWriter,
    });
  });

  test("a save inside a window two commands overlap leaves the change unattributed", async () => {
    const { snapshotChanges } = await projectScenario({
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
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [QUEUE_FILE] }),
      fileSaves: [fileSave({ path: "src/queue.ts", atMs: 4_000 })],
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.Unattributed,
        attributionBasis: CodeChangeAttributionBasis.TurnWindow,
      }),
    ]);
  });

  test("a Pre that lands after its command finished doesn't make it a writer of the window before", async () => {
    const codegen = { toolUseId: "toolu_CODEGEN", command: CODEGEN_COMMAND };
    const codegenPre: SnapshotOpener = {
      boundary: SnapshotBoundary.ToolPre,
      sessionId: SESSION_ID,
      hookKey: "toolu_CODEGEN",
    };
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        // Ran from 6s; its async Pre reached the server a second after its Post.
        { event: bashCall(codegen), atMs: 8_000 },
        { event: bashPre(codegen), atMs: 9_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: 500,
        },
        {
          hook: bashPre(codegen),
          boundary: SnapshotBoundary.ToolPre,
          openedBy: FIRST_PROMPT_OPENER,
          prevTree: TREE_A,
          tree: TREE_B,
          files: [QUEUE_FILE],
          atMs: 6_500,
        },
        {
          hook: bashCall(codegen),
          boundary: SnapshotBoundary.ToolPost,
          openedBy: codegenPre,
          prevTree: TREE_B,
          tree: TREE_C,
          files: [GENERATED_FILE],
          atMs: 8_500,
        },
      ],
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        path: "src/queue.ts",
        origin: CodeChangeOrigin.Untracked,
        attributionBasis: CodeChangeAttributionBasis.NoAgentWriter,
        resolvedAt: atOffset(6_000),
      }),
      expect.objectContaining({
        path: "src/generated.ts",
        origin: CodeChangeOrigin.AgentShell,
        attributionBasis: CodeChangeAttributionBasis.CommandWindow,
        spanId: findShellSpan(hooks, CODEGEN_COMMAND).id,
      }),
    ]);
  });

  test("a command with a Pre and no Post is a writer", async () => {
    const { hooks, snapshotChanges } = await projectScenario({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        {
          event: bashPre({
            toolUseId: "toolu_CODEGEN",
            command: CODEGEN_COMMAND,
          }),
          atMs: 5_000,
        },
        { event: stopFixture, atMs: 10_000 },
      ],
      snapshots: turnSnapshots({ files: [GENERATED_FILE] }),
    });
    expect(snapshotChanges).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.AgentShell,
        attributionBasis: CodeChangeAttributionBasis.TurnWindow,
        spanId: findShellSpan(hooks, CODEGEN_COMMAND).id,
      }),
    ]);
  });
});
