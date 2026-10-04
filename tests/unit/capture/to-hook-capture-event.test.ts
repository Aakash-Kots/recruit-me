import { describe, expect, test } from "vitest";
import { CAPTURE_HOOK_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { WORKBENCH_REDACTED_SECRET } from "@/lib/constants/workbench";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { CaptureBodyField, CaptureEventKind } from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { toHookCaptureEvent } from "@/lib/helpers/capture/to-hook-capture-event";
import { toHarnessClientEventId } from "@/lib/helpers/harness/to-harness-client-event-id";
import {
  type CaptureHookPayload,
  type CaptureJson,
  type ClaudeHookEvent,
  captureHookPayloadSchema,
  captureJsonSchema,
} from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";
import * as fixtures from "../harness/claude-hook-fixtures";
import {
  permissionRequestFixture,
  postToolUseAgentFixture,
  postToolUseBashFixture,
  postToolUseEditAppliedFixture,
  postToolUseFailureEditFixture,
  postToolUseFailureFixture,
  postToolUseNotebookEditFixture,
  postToolUseWriteCreateFixture,
  preToolUseEditFixture,
  sessionEndFixture,
  sessionStartStartupFixture,
  stopFixture,
  stopWithBackgroundTaskFixture,
  subagentStopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureInput = {
  event: ClaudeHookEvent;
  disclosureVersion?: AssessmentDisclosureVersion;
  blocked?: boolean;
};

// An edit tool hook's two bodies, parsed back from the JSON they hold.
type EditBodies = {
  toolInput: CaptureJson;
  toolResponse: CaptureJson | undefined;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECEIVED_AT = new Date("2026-10-02T12:00:00.000Z");

const SECRET = `sk-ant-${"C".repeat(30)}`;

const CWD = "/home/candidate/assessment-clone";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function capture({
  event,
  disclosureVersion = AssessmentDisclosureVersion.V8,
  blocked = false,
}: CaptureInput): Promise<CaptureEventInput> {
  const captured = await toHookCaptureEvent({
    event,
    disclosureVersion,
    receivedAt: RECEIVED_AT,
    blocked,
  });
  if (captured === null) throw new Error("expected the hook to be captured");
  return captured;
}

// Round-tripped through JSON as jsonb stores it, so an undefined field is absent.
function asHookPayload(captured: CaptureEventInput): CaptureHookPayload {
  return captureHookPayloadSchema.parse(
    JSON.parse(JSON.stringify(captured.payload)),
  );
}

function toEditBodies(captured: CaptureEventInput): EditBodies {
  const input = captured.bodies[CaptureBodyField.EditInput];
  if (input === undefined) throw new Error("expected an edit input body");
  const response = captured.bodies[CaptureBodyField.EditResponse];
  return {
    toolInput: captureJsonSchema.parse(JSON.parse(input)),
    toolResponse:
      response === undefined
        ? undefined
        : captureJsonSchema.parse(JSON.parse(response)),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toHookCaptureEvent", () => {
  test("every captured fixture parses against the payload contract", async () => {
    const events = Object.values(fixtures);
    for (const event of events) {
      const captured = await toHookCaptureEvent({
        event,
        disclosureVersion: AssessmentDisclosureVersion.V8,
        receivedAt: RECEIVED_AT,
        blocked: false,
      });
      if (captured === null) continue;
      expect(captureHookPayloadSchema.safeParse(captured.payload).success).toBe(
        true,
      );
    }
  });

  test("stamps the kind, version and receive time", async () => {
    const captured = await capture({ event: userPromptSubmitFixture });

    expect(captured).toMatchObject({
      kind: CaptureEventKind.HookUserPromptSubmit,
      payloadVersion: CAPTURE_HOOK_PAYLOAD_VERSION,
      receivedAt: RECEIVED_AT,
      occurredAt: RECEIVED_AT,
      emitterOccurredAt: null,
      sentAt: null,
    });
  });

  test("redacts a secret in the prompt and in a Bash command", async () => {
    const prompt = await capture({
      event: { ...userPromptSubmitFixture, prompt: `use ${SECRET} please` },
    });
    const failure = asHookPayload(
      await capture({
        event: {
          ...postToolUseFailureFixture,
          tool_input: { command: `curl -H "x-api-key: ${SECRET}"` },
        },
      }),
    );

    expect(prompt.bodies[CaptureBodyField.Prompt]).toContain(
      WORKBENCH_REDACTED_SECRET,
    );
    expect(JSON.stringify(prompt)).not.toContain(SECRET);
    expect(JSON.stringify(failure)).toContain(WORKBENCH_REDACTED_SECRET);
    expect(JSON.stringify(failure)).not.toContain(SECRET);
  });

  test("keeps the prompt as a body and counts its characters and words", async () => {
    const captured = await capture({ event: userPromptSubmitFixture });

    expect(captured.bodies).toEqual({
      [CaptureBodyField.Prompt]: "add a rate limit to the login route",
    });
    expect(asHookPayload(captured)).not.toHaveProperty("prompt");
    expect(asHookPayload(captured)).toMatchObject({
      prompt_truncated: false,
      prompt_char_count: 35,
      prompt_word_count: 8,
    });
  });

  test("a Stop's reply and a tool's output are bodies, not payload", async () => {
    const stop = await capture({ event: stopFixture });
    const tool = await capture({ event: postToolUseBashFixture });

    expect(stop.bodies[CaptureBodyField.AssistantMessage]).toBe(
      stopFixture.last_assistant_message,
    );
    expect(asHookPayload(stop)).not.toHaveProperty("last_assistant_message");
    expect(tool.bodies[CaptureBodyField.ToolOutput]).toBeDefined();
    expect(asHookPayload(tool)).not.toHaveProperty("tool_output");
  });

  test("never keeps the session or sub-agent transcript paths", async () => {
    const captured = await capture({ event: subagentStopFixture });

    expect(JSON.stringify(captured.payload)).not.toContain(".jsonl");
    expect(captured.payload).not.toHaveProperty("transcript_path");
    expect(captured.payload).not.toHaveProperty("agent_transcript_path");
  });

  test("a keyed hook gets the same seq on redelivery", async () => {
    const first = await capture({ event: userPromptSubmitFixture });
    const second = await capture({ event: userPromptSubmitFixture });

    expect(first.seq).toBe(second.seq);
  });

  test("an unkeyed hook gets a fresh seq each time", async () => {
    const first = await capture({ event: sessionEndFixture });
    const second = await capture({ event: sessionEndFixture });

    expect(first.seq).not.toBe(second.seq);
  });

  test("a SessionStart's seq still depends on its transcript path", async () => {
    const first = await capture({ event: sessionStartStartupFixture });
    const moved = await capture({
      event: {
        ...sessionStartStartupFixture,
        transcript_path: "/elsewhere.jsonl",
      },
    });

    expect(first.seq).not.toBe(moved.seq);
  });

  test("a SubagentStop's seq keys on the plain agent id", async () => {
    const captured = await capture({ event: subagentStopFixture });

    expect(captured.seq).toBe(
      await toHarnessClientEventId({
        sessionId: subagentStopFixture.session_id,
        hookEventName: ClaudeHookEventName.SubagentStop,
        discriminator: "a9465b0fec5bb2d25",
      }),
    );
  });

  test("a blocked hook is marked and gets its own seq", async () => {
    const allowed = await capture({ event: userPromptSubmitFixture });
    const blocked = await capture({
      event: userPromptSubmitFixture,
      blocked: true,
    });

    expect(asHookPayload(blocked).blocked).toBe(true);
    expect(asHookPayload(allowed).blocked).toBe(false);
    expect(blocked.seq).toBe(`${allowed.seq}:blocked`);
  });

  test("an Edit keeps only its path inline and its input, result and prior file as bodies", async () => {
    const captured = await capture({ event: postToolUseEditAppliedFixture });
    const payload = asHookPayload(captured);
    const { toolInput, toolResponse } = toEditBodies(captured);

    expect(payload).toMatchObject({
      tool_input: { file_path: `${CWD}/src/greet.ts` },
    });
    expect(payload).not.toHaveProperty("tool_output_omitted_chars");
    expect(captured.bodies).not.toHaveProperty(CaptureBodyField.ToolOutput);
    expect(toolInput).toMatchObject({
      old_string: '  return "hello " + name;',
      new_string: '  return "hi " + name;',
    });
    expect(toolResponse).toMatchObject({ userModified: false });
    expect(toolResponse).toHaveProperty("structuredPatch");
    expect(toolResponse).not.toHaveProperty("originalFile");
    expect(captured.bodies[CaptureBodyField.EditOriginalFile]).toContain(
      'return "hello " + name;',
    );
    expect(toolResponse).not.toHaveProperty("oldString");
    expect(toolResponse).not.toHaveProperty("replaceAll");
  });

  test("an edit's Pre and Post hooks name the same input body", async () => {
    const pre = await capture({ event: preToolUseEditFixture });
    const post = await capture({ event: postToolUseEditAppliedFixture });

    expect(pre.bodies[CaptureBodyField.EditInput]).toBe(
      post.bodies[CaptureBodyField.EditInput],
    );
    expect(pre.bodies).not.toHaveProperty(CaptureBodyField.EditResponse);
  });

  test("every edit tool hook gets an input body, before and after the write", async () => {
    const events = [
      preToolUseEditFixture,
      postToolUseEditAppliedFixture,
      postToolUseWriteCreateFixture,
      postToolUseNotebookEditFixture,
      postToolUseFailureEditFixture,
    ];
    for (const event of events) {
      expect((await capture({ event })).bodies).toHaveProperty(
        CaptureBodyField.EditInput,
      );
    }
  });

  test("a Write's response body keeps the result's type and content", async () => {
    const captured = await capture({ event: postToolUseWriteCreateFixture });
    const { toolResponse } = toEditBodies(captured);

    expect(toolResponse).toMatchObject({
      type: "create",
      content: "alpha\nbeta\n",
    });
    expect(toolResponse).not.toHaveProperty("originalFile");
    expect(captured.bodies).not.toHaveProperty(
      CaptureBodyField.EditOriginalFile,
    );
  });

  test("a NotebookEdit keeps its notebook path and whole-file results", async () => {
    const captured = await capture({ event: postToolUseNotebookEditFixture });
    const { toolResponse } = toEditBodies(captured);

    expect(asHookPayload(captured)).toMatchObject({
      tool_input: { notebook_path: `${CWD}/src/nb.ipynb` },
    });
    expect(captured.bodies).toHaveProperty(CaptureBodyField.EditOriginalFile);
    expect(toolResponse).toHaveProperty("updated_file");
    expect(toolResponse).not.toHaveProperty("old_source");
  });

  test("an approved plan is a whole body, not a capped input string", async () => {
    const plan = "1. Add multiply. ".repeat(300);
    const captured = await capture({
      event: {
        ...postToolUseBashFixture,
        tool_name: "ExitPlanMode",
        tool_input: { plan },
        tool_response: "User approved the plan.",
      },
    });

    expect(captured.bodies[CaptureBodyField.Plan]).toBe(plan);
    expect(asHookPayload(captured)).toMatchObject({ tool_input: {} });
  });

  test("a write to a credential file keeps its path and no content", async () => {
    const captured = await capture({
      event: {
        ...postToolUseWriteCreateFixture,
        tool_input: { file_path: `${CWD}/.env`, content: "API_KEY=hunter2" },
      },
    });

    expect(captured.bodies).toEqual({});
    expect(asHookPayload(captured)).toMatchObject({
      tool_input: { file_path: `${CWD}/.env` },
    });
    expect(JSON.stringify(captured.payload)).not.toContain("hunter2");
  });

  test("a permission request for an edit keeps its path and no body", async () => {
    const captured = await capture({
      event: {
        ...permissionRequestFixture,
        tool_name: "Edit",
        tool_input: preToolUseEditFixture.tool_input,
      },
    });

    expect(captured.bodies).toEqual({});
    expect(asHookPayload(captured)).toMatchObject({
      tool_input: { file_path: `${CWD}/src/greet.ts` },
    });
  });

  test("a Read of a credential file keeps the read but not its contents", async () => {
    const captured = await capture({
      event: {
        ...postToolUseBashFixture,
        tool_name: "Read",
        tool_input: { file_path: `${CWD}/.env` },
        tool_response: "API_KEY=hunter2",
      },
    });

    expect(asHookPayload(captured)).toMatchObject({
      tool_output_omitted_chars: 0,
    });
    expect(captured.bodies).toEqual({});
  });

  test("a sub-agent's hook below V5 is not captured", async () => {
    expect(
      await toHookCaptureEvent({
        event: { ...stopFixture, agent_id: "agent-1", agent_type: "Explore" },
        disclosureVersion: AssessmentDisclosureVersion.V4,
        receivedAt: RECEIVED_AT,
        blocked: false,
      }),
    ).toBeNull();
  });

  test("below V5 the permission mode, effort and background tasks are dropped", async () => {
    const tool = asHookPayload(
      await capture({
        event: postToolUseAgentFixture,
        disclosureVersion: AssessmentDisclosureVersion.V3,
      }),
    );
    const stop = asHookPayload(
      await capture({
        event: stopWithBackgroundTaskFixture,
        disclosureVersion: AssessmentDisclosureVersion.V4,
      }),
    );

    expect(tool).not.toHaveProperty("permission_mode");
    expect(tool).not.toHaveProperty("effort");
    expect(stop).not.toHaveProperty("background_tasks");
    expect(stop).not.toHaveProperty("session_cron_count");
  });

  test("from V5 a Stop keeps its background tasks, trimmed", async () => {
    const payload = asHookPayload(
      await capture({
        event: stopWithBackgroundTaskFixture,
        disclosureVersion: AssessmentDisclosureVersion.V5,
      }),
    );

    expect(payload).toMatchObject({
      permission_mode: "bypassPermissions",
      effort: { level: "medium" },
      session_cron_count: 0,
      background_tasks: [
        {
          id: "a76ced2a1dfdf105b",
          type: "subagent",
          status: "running",
          agent_type: "general-purpose",
        },
      ],
    });
    expect(JSON.stringify(payload)).not.toContain("Count lines");
  });

  test("a Bash call keeps its background facts past the output cap", async () => {
    const payload = asHookPayload(
      await capture({ event: postToolUseBashFixture }),
    );

    expect(payload).toMatchObject({
      tool_input: {
        command: "bun run dev",
        timeout: 120000,
        run_in_background: true,
      },
      interrupted: false,
      background_task_id: "bash_01DEVSERVER",
    });
    if (payload.hook_event_name !== ClaudeHookEventName.PostToolUse) {
      throw new Error("expected a PostToolUse payload");
    }
    expect(payload.tool_output_omitted_chars).toBeGreaterThan(0);
  });

  test("an Agent call keeps only the sub-agent's identity, model and totals", async () => {
    const payload = asHookPayload(
      await capture({ event: postToolUseAgentFixture }),
    );

    expect(payload).toMatchObject({
      agent_result: {
        agentId: "a9465b0fec5bb2d25",
        status: "completed",
        resolvedModel: "claude-sonnet-5",
        totalDurationMs: 3602,
        usage: {
          input_tokens: 2,
          output_tokens: 61,
          cache_creation_input_tokens: 1394,
          cache_read_input_tokens: 12561,
        },
      },
    });
  });

  test("a lone surrogate comes out well formed", async () => {
    const prompt = await capture({
      event: { ...userPromptSubmitFixture, prompt: "half a pair \uD83D" },
    });
    const stop = await capture({
      event: { ...stopFixture, last_assistant_message: "\uDE00 trailing" },
    });

    expect(prompt.bodies[CaptureBodyField.Prompt]?.isWellFormed()).toBe(true);
    expect(
      stop.bodies[CaptureBodyField.AssistantMessage]?.isWellFormed(),
    ).toBe(true);
  });
});
