import { describe, expect, test } from "vitest";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { CodeChangeOrigin } from "@/lib/enums/capture";
import { SnapshotBoundary } from "@/lib/enums/harness";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import type {
  CaptureRowSet,
  ProjectedRecording,
  ProjectedRepositoryCommit,
} from "@/lib/types/capture";
import { transcriptTurnLines } from "../capture/transcript-fixtures";
import {
  extensionDiffPanelDwellFixture,
  extensionFileSavedFixture,
  extensionTerminalCommandFixture,
} from "../capture/extension-fixtures";
import {
  postToolUseAgentFixture,
  postToolUseEditAppliedFixture,
  preToolUseEditFixture,
  stopFixture,
  subagentStartFixture,
  subagentStopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import {
  atOffset,
  type ExtensionStep,
  type HookStep,
  type ScopeScenario,
  type SnapshotFileStep,
  type SnapshotStep,
  toProjectScopeInput,
} from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Every table's ids, so two projections compare by identity alone.
type CaptureRowIds = Record<keyof CaptureRowSet, string[]>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TREE_A = "a".repeat(40);
const TREE_B = "b".repeat(40);

const QUEUE_BEFORE = "export const LIMIT = 10;\nexport const NAME = 'queue';\n";

const QUEUE_FILE: SnapshotFileStep = {
  path: "src/queue.ts",
  before: QUEUE_BEFORE,
  after: QUEUE_BEFORE.replace("10", "20"),
};

const SUBAGENT_HOOKS: readonly HookStep[] = [
  { event: userPromptSubmitFixture, atMs: 0 },
  { event: preToolUseEditFixture, atMs: 1_000 },
  { event: postToolUseEditAppliedFixture, atMs: 2_000 },
  { event: subagentStartFixture, atMs: 3_000 },
  { event: subagentStopFixture, atMs: 5_000 },
];

const TURN_HOOKS: readonly HookStep[] = [
  ...SUBAGENT_HOOKS,
  { event: postToolUseAgentFixture, atMs: 5_500 },
  { event: stopFixture, atMs: 10_000 },
];

const PROMPT_WINDOW: SnapshotStep = {
  hook: userPromptSubmitFixture,
  boundary: SnapshotBoundary.Prompt,
  tree: TREE_A,
  atMs: 500,
};

const STOP_WINDOW: SnapshotStep = {
  hook: stopFixture,
  boundary: SnapshotBoundary.Stop,
  openedBy: {
    boundary: SnapshotBoundary.Prompt,
    sessionId: userPromptSubmitFixture.session_id,
    hookKey: userPromptSubmitFixture.prompt_id ?? null,
  },
  prevTree: TREE_A,
  tree: TREE_B,
  files: [QUEUE_FILE],
  atMs: 10_500,
};

// After the turn, so no save lands in the stop window's gap.
const EXTENSION_STEPS: readonly ExtensionStep[] = [
  { event: extensionTerminalCommandFixture, atMs: 11_000 },
  { event: extensionFileSavedFixture, atMs: 11_500 },
  { event: extensionDiffPanelDwellFixture, atMs: 12_000 },
];

const RECORDING: ProjectedRecording = {
  takes: [
    {
      id: "take-1",
      status: AssessmentRecordingStatus.Ended,
      startedAt: atOffset(0),
      endedAt: atOffset(12_000),
      endReason: AssessmentRecordingEndReason.ShareStopped,
    },
  ],
  segments: [
    {
      recordingId: "take-1",
      stream: AssessmentRecordingStream.Screen,
      startedAt: atOffset(0),
      endedAt: atOffset(12_000),
    },
  ],
  stampedGaps: null,
};

const CANDIDATE_COMMIT: ProjectedRepositoryCommit = {
  sha: "1".repeat(40),
  message: "feat: raise the queue limit",
  authoredAt: atOffset(11_000),
  committedAt: atOffset(11_000),
  additions: 1,
  deletions: 1,
  changedFileCount: 1,
  afterDeadline: false,
  isCandidateAuthored: true,
  isBaseline: false,
  isMergeCommit: false,
};

const SCENARIO: ScopeScenario = {
  hooks: TURN_HOOKS,
  snapshots: [PROMPT_WINDOW, STOP_WINDOW],
  extension: EXTENSION_STEPS,
  transcript: transcriptTurnLines,
  recording: RECORDING,
  commits: [CANDIDATE_COMMIT],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function projectScenario(
  scenario: ScopeScenario,
): Promise<CaptureRowSet> {
  const { rows } = await projectScope(await toProjectScopeInput(scenario));
  return rows;
}

function toRowIds(rows: CaptureRowSet): CaptureRowIds {
  return {
    sessions: rows.sessions.map(({ id }) => id),
    turns: rows.turns.map(({ id }) => id),
    spans: rows.spans.map(({ id }) => id),
    codeChanges: rows.codeChanges.map(({ id }) => id),
    commits: rows.commits.map(({ id }) => id),
    mediaCoverage: rows.mediaCoverage.map(({ id }) => id),
    humanActions: rows.humanActions.map(({ id }) => id),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectScope", () => {
  test("every table projects, each sorted by id", async () => {
    const rows = await projectScenario(SCENARIO);
    expect(rows.sessions).toHaveLength(2);
    expect(rows.turns).toHaveLength(1);
    expect(rows.codeChanges.map(({ origin }) => origin).toSorted()).toEqual([
      CodeChangeOrigin.AgentTool,
      CodeChangeOrigin.Untracked,
    ]);
    expect(rows.commits).toHaveLength(1);
    expect(rows.mediaCoverage).toHaveLength(1);
    expect(rows.humanActions).toHaveLength(3);
    for (const ids of Object.values(toRowIds(rows))) {
      expect(ids).toEqual(ids.toSorted());
    }
  });

  test("the order events are read in never changes the rows", async () => {
    const input = await toProjectScopeInput(SCENARIO);
    const shuffled = {
      ...input,
      streams: input.streams.toReversed(),
      events: [
        ...input.events.filter((_, index) => index % 2 === 1),
        ...input.events.filter((_, index) => index % 2 === 0).toReversed(),
      ],
    };
    expect(await projectScope(shuffled)).toEqual(await projectScope(input));
  });

  test("a snapshot uploaded before its hook projects as one uploaded after", async () => {
    const early = await projectScenario({
      ...SCENARIO,
      snapshots: [PROMPT_WINDOW, { ...STOP_WINDOW, atMs: 9_000 }],
    });
    expect(early).toEqual(await projectScenario(SCENARIO));
  });

  test("an open scope's span runs to its latest event", async () => {
    const input = await toProjectScopeInput(SCENARIO);
    const latestMs = Math.max(
      ...input.events.map(({ occurredAt }) => occurredAt.getTime()),
    );
    const { scopeSpan } = await projectScope(input);
    expect(scopeSpan).toEqual({
      startedAt: atOffset(0),
      endedAt: new Date(latestMs),
    });
  });

  test("a closed scope's span runs to its close", async () => {
    const { scopeSpan } = await projectScope(
      await toProjectScopeInput({ ...SCENARIO, endedAtMs: 30_000 }),
    );
    expect(scopeSpan.endedAt).toEqual(atOffset(30_000));
  });

  test("a started scope's span runs from the clock's start, not from accept", async () => {
    const input = await toProjectScopeInput({ ...SCENARIO, endedAtMs: 30_000 });
    const { scopeSpan } = await projectScope({
      ...input,
      scope: { ...input.scope, workStartedAt: atOffset(5_000) },
    });
    expect(scopeSpan).toEqual({
      startedAt: atOffset(5_000),
      endedAt: atOffset(30_000),
    });
  });

  test("ids are the same on every run", async () => {
    const first = toRowIds(await projectScenario(SCENARIO));
    expect(toRowIds(await projectScenario(SCENARIO))).toEqual(first);
  });

  test("a sub-agent's rows keep their ids when its Agent result lands", async () => {
    const unlinked = await projectScenario({ hooks: SUBAGENT_HOOKS });
    const linked = await projectScenario({
      hooks: [
        ...SUBAGENT_HOOKS,
        { event: postToolUseAgentFixture, atMs: 5_500 },
      ],
    });
    const linkedIds = toRowIds(linked);
    expect(toRowIds(unlinked).sessions).toEqual(linkedIds.sessions);
    expect(toRowIds(unlinked).turns).toEqual(linkedIds.turns);
    expect(linkedIds.spans).toEqual(
      expect.arrayContaining(toRowIds(unlinked).spans),
    );
  });
});
