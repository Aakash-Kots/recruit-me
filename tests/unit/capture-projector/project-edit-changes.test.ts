import { describe, expect, test } from "vitest";
import {
  AgentSpanKind,
  CaptureCapability,
  CodeChangeAttributionBasis,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { projectEditChanges } from "@/lib/helpers/capture-projector/project-edit-changes";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { ProjectedCodeChangeRow } from "@/lib/types/capture";
import {
  postToolUseEditAppliedFixture,
  postToolUseFailureEditFixture,
  postToolUseWriteCreateFixture,
  preToolUseEditFixture,
  preToolUseSubagentEditFixture,
  stopFixture,
  subagentStartFixture,
  subagentStopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import {
  atOffset,
  type HookStep,
  type ProjectedHooks,
  projectHooks,
  TEST_SCOPE_ID,
} from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectEditsOptions = {
  /** Drop every edit body, as for an event whose edit content was never kept. */
  withoutBodies?: boolean;
  capabilities?: CaptureCapability[];
};

type ProjectedEdits = {
  hooks: ProjectedHooks;
  changes: ProjectedCodeChangeRow[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CWD = "/home/candidate/assessment-clone";
const SUBAGENT_ID = "a76ced2a1dfdf105b";

const GREET_PROPOSAL =
  '--- a/src/greet.ts\n+++ b/src/greet.ts\n@@ -1,1 +1,1 @@\n-  return "hello " + name;\n+  return "hi " + name;\n';

const GREET_APPLIED =
  '--- a/src/greet.ts\n+++ b/src/greet.ts\n@@ -1,5 +1,5 @@\n export function greet(name: string) {\n-  return "hello " + name;\n+  return "hi " + name;\n }\n \n export const LABEL = "hello";\n';

const ENV_WRITE: ClaudeHookEvent = {
  ...postToolUseWriteCreateFixture,
  tool_input: { file_path: `${CWD}/.env`, content: "SECRET=1\n" },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The applied Edit with the candidate's change reported. */
function toModifiedEdit(): ClaudeHookEvent {
  if (
    postToolUseEditAppliedFixture.hook_event_name !==
    ClaudeHookEventName.PostToolUse
  ) {
    throw new Error("expected a PostToolUse fixture");
  }
  const { tool_response: toolResponse } = postToolUseEditAppliedFixture;
  return {
    ...postToolUseEditAppliedFixture,
    tool_response: {
      ...(typeof toolResponse === "object" ? toolResponse : {}),
      userModified: true,
    },
  };
}

async function projectEdits(
  steps: readonly HookStep[],
  { withoutBodies = false, capabilities }: ProjectEditsOptions = {},
): Promise<ProjectedEdits> {
  const hooks = await projectHooks([
    { event: userPromptSubmitFixture, atMs: 0 },
    ...steps,
  ]);
  const changes = await projectEditChanges({
    scopeId: TEST_SCOPE_ID,
    streams: hooks.streams.map((stream) => ({
      ...stream,
      capabilities: capabilities ?? stream.capabilities,
    })),
    events: hooks.events,
    bodies: withoutBodies ? new Map() : hooks.bodies,
    sessions: hooks.sessions,
    turns: hooks.turns,
  });
  return { hooks, changes };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectEditChanges", () => {
  test("a proposal then its result is one applied change on the call's span", async () => {
    const { hooks, changes } = await projectEdits([
      { event: preToolUseEditFixture, atMs: 1_000 },
      { event: postToolUseEditAppliedFixture, atMs: 2_000 },
    ]);
    const call = hooks.spans.find(({ kind }) => kind === AgentSpanKind.ToolCall);
    expect(changes).toEqual([
      expect.objectContaining({
        origin: CodeChangeOrigin.AgentTool,
        attributionBasis: CodeChangeAttributionBasis.EditHook,
        status: CodeChangeStatus.Applied,
        path: "src/greet.ts",
        patch: GREET_APPLIED,
        proposedPatch: null,
        patchTruncated: false,
        linesAdded: 1,
        linesRemoved: 1,
        proposedAt: atOffset(1_000),
        resolvedAt: atOffset(2_000),
        spanId: call?.id,
        turnId: hooks.turns.rows[0]?.id,
        sessionId: hooks.sessions.rows[0]?.id,
      }),
    ]);
  });

  test("a candidate-modified edit keeps the agent's proposal beside it", async () => {
    const { changes } = await projectEdits([
      { event: preToolUseEditFixture, atMs: 1_000 },
      { event: toModifiedEdit(), atMs: 2_000 },
    ]);
    expect(changes[0]).toMatchObject({
      status: CodeChangeStatus.Modified,
      patch: GREET_APPLIED,
      proposedPatch: GREET_PROPOSAL,
    });
  });

  test("an edit that failed on disk is failed", async () => {
    const { changes } = await projectEdits([
      { event: postToolUseFailureEditFixture, atMs: 1_000 },
    ]);
    expect(changes[0]).toMatchObject({
      status: CodeChangeStatus.Failed,
      path: "src/ro/locked.txt",
      resolvedAt: atOffset(1_000),
    });
  });

  test("a proposal still open when its turn stops is rejected then", async () => {
    const { changes } = await projectEdits([
      { event: preToolUseEditFixture, atMs: 1_000 },
      { event: stopFixture, atMs: 3_000 },
    ]);
    expect(changes[0]).toMatchObject({
      status: CodeChangeStatus.Rejected,
      patch: GREET_PROPOSAL,
      proposedAt: atOffset(1_000),
      resolvedAt: atOffset(3_000),
    });
  });

  test("a sub-agent's open proposal is rejected at its SubagentStop", async () => {
    const { hooks, changes } = await projectEdits([
      {
        event: { ...subagentStartFixture, agent_id: SUBAGENT_ID },
        atMs: 500,
      },
      {
        event: { ...preToolUseSubagentEditFixture, agent_id: SUBAGENT_ID },
        atMs: 1_000,
      },
      { event: { ...subagentStopFixture, agent_id: SUBAGENT_ID }, atMs: 2_000 },
    ]);
    const subagent = hooks.sessions.rows.find(
      ({ providerSessionId }) => providerSessionId === SUBAGENT_ID,
    );
    expect(changes[0]).toMatchObject({
      status: CodeChangeStatus.Rejected,
      sessionId: subagent?.id,
      resolvedAt: atOffset(2_000),
    });
  });

  test("a PreToolUse landing after its result only fills proposed_at", async () => {
    const { changes } = await projectEdits([
      { event: postToolUseEditAppliedFixture, atMs: 1_000 },
      { event: preToolUseEditFixture, atMs: 2_000 },
      { event: stopFixture, atMs: 3_000 },
    ]);
    expect(changes).toEqual([
      expect.objectContaining({
        status: CodeChangeStatus.Applied,
        patch: GREET_APPLIED,
        proposedPatch: null,
        proposedAt: atOffset(2_000),
        resolvedAt: atOffset(1_000),
      }),
    ]);
  });

  test("an edit with no edit body has unknown content", async () => {
    const { changes } = await projectEdits(
      [{ event: postToolUseEditAppliedFixture, atMs: 1_000 }],
      { withoutBodies: true },
    );
    expect(changes[0]).toMatchObject({
      status: CodeChangeStatus.Applied,
      patch: "",
      patchTruncated: true,
      linesAdded: 0,
      linesRemoved: 0,
    });
  });

  test("a credential file keeps the change but none of its content", async () => {
    const { changes } = await projectEdits([{ event: ENV_WRITE, atMs: 1_000 }]);
    expect(changes[0]).toMatchObject({
      status: CodeChangeStatus.Applied,
      path: ".env",
      patch: "",
      patchTruncated: false,
      linesAdded: 0,
    });
  });

  test("a stream without the edits capability projects no changes", async () => {
    const { changes } = await projectEdits(
      [{ event: postToolUseEditAppliedFixture, atMs: 1_000 }],
      {
        capabilities: Object.values(CaptureCapability).filter(
          (capability) => capability !== CaptureCapability.Edits,
        ),
      },
    );
    expect(changes).toEqual([]);
  });
});
