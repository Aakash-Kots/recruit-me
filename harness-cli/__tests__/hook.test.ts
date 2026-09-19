import { describe, expect, test } from "bun:test";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { AssessmentSessionEventKind, AgentTranscriptEntryKind } from "@/lib/enums/workbench";
import type { ClaudeHookEvent } from "@/lib/schemas";
import { buildHookSpool } from "../commands/hook.ts";
import type { AssessmentSessions } from "../session/session-state.ts";
import { SpoolLineKind, type SpoolLine } from "../spool/spool-file.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SESSION = "session-1";
const SECRET = "sk-ant-abcdefghijklmnopqrstuvwxyz012345";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function promptEvent(prompt: string): ClaudeHookEvent {
  return {
    hook_event_name: ClaudeHookEventName.UserPromptSubmit,
    session_id: SESSION,
    cwd: "/repo",
    prompt_id: "prompt-1",
    prompt,
  };
}

function stopEvent(): ClaudeHookEvent {
  return {
    hook_event_name: ClaudeHookEventName.Stop,
    session_id: SESSION,
    cwd: "/repo",
    prompt_id: "prompt-1",
    last_assistant_message: "Done.",
  };
}

function toolEvent(): ClaudeHookEvent {
  return {
    hook_event_name: ClaudeHookEventName.PostToolUse,
    session_id: SESSION,
    cwd: "/repo",
    prompt_id: "prompt-1",
    tool_name: "Bash",
    tool_input: { command: "bun test" },
  };
}

function transcriptOrdinals(lines: readonly SpoolLine[]): number[] {
  return lines.flatMap((line) =>
    line.kind === SpoolLineKind.Transcript ? [line.entry.ordinal] : [],
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildHookSpool", () => {
  test("assigns contiguous transcript ordinals across separate hook runs", async () => {
    const submit = await buildHookSpool({
      event: promptEvent("Fix it"),
      receivedAt: new Date("2026-01-01T00:00:00Z"),
      sessions: {},
      enrichment: null,
    });
    const stop = await buildHookSpool({
      event: stopEvent(),
      receivedAt: new Date("2026-01-01T00:00:05Z"),
      sessions: submit.nextSessions,
      enrichment: null,
    });

    const ordinals = [
      ...transcriptOrdinals(submit.spoolLines),
      ...transcriptOrdinals(stop.spoolLines),
    ];
    expect(ordinals).toEqual(ordinals.map((_, index) => index));
  });

  test("computes a Stop's duration and tool count from local state", async () => {
    const submit = await buildHookSpool({
      event: promptEvent("Fix it"),
      receivedAt: new Date("2026-01-01T00:00:00Z"),
      sessions: {},
      enrichment: null,
    });
    const afterTool = await buildHookSpool({
      event: toolEvent(),
      receivedAt: new Date("2026-01-01T00:00:02Z"),
      sessions: submit.nextSessions,
      enrichment: null,
    });
    const stop = await buildHookSpool({
      event: stopEvent(),
      receivedAt: new Date("2026-01-01T00:00:05Z"),
      sessions: afterTool.nextSessions,
      enrichment: null,
    });

    const turn = stop.spoolLines.flatMap((line) =>
      line.kind === SpoolLineKind.Event &&
      line.event.kind === AssessmentSessionEventKind.AgentTurnCompleted
        ? [line.event]
        : [],
    )[0];
    if (turn?.kind !== AssessmentSessionEventKind.AgentTurnCompleted) {
      throw new Error("expected an agent_turn_completed event");
    }
    expect(turn.payload.durationMs).toBe(5000);
    expect(turn.payload.toolUseCount).toBe(1);
  });

  test("redacts secrets before they reach the spool", async () => {
    const { spoolLines } = await buildHookSpool({
      event: promptEvent(`token is ${SECRET}`),
      receivedAt: new Date(),
      sessions: {},
      enrichment: null,
    });

    const serialized = JSON.stringify(spoolLines);
    expect(serialized).not.toContain(SECRET);
    expect(serialized).toContain("[redacted]");
  });

  test("folds transcript enrichment into a Stop", async () => {
    const submit = await buildHookSpool({
      event: promptEvent("Fix it"),
      receivedAt: new Date("2026-01-01T00:00:00Z"),
      sessions: {},
      enrichment: null,
    });
    const stop = await buildHookSpool({
      event: stopEvent(),
      receivedAt: new Date("2026-01-01T00:00:05Z"),
      sessions: submit.nextSessions,
      enrichment: {
        inputTokens: 100,
        outputTokens: 50,
        reportedCostNanoUsd: 1234,
        intermediateTexts: [`thinking about ${SECRET}`],
      },
    });

    const turn = stop.spoolLines.flatMap((line) =>
      line.kind === SpoolLineKind.Event &&
      line.event.kind === AssessmentSessionEventKind.AgentTurnCompleted
        ? [line.event]
        : [],
    )[0];
    if (turn?.kind !== AssessmentSessionEventKind.AgentTurnCompleted) {
      throw new Error("expected an agent_turn_completed event");
    }
    expect(turn.payload.inputTokens).toBe(100);
    expect(turn.payload.outputTokens).toBe(50);

    const intermediate = stop.spoolLines.flatMap((line) =>
      line.kind === SpoolLineKind.Transcript &&
      line.entry.entry.kind === AgentTranscriptEntryKind.AssistantText &&
      line.entry.entry.isPartial
        ? [line.entry.entry]
        : [],
    )[0];
    expect(intermediate).toBeDefined();
    expect(intermediate?.text).not.toContain(SECRET);

    const ordinals = transcriptOrdinals(stop.spoolLines);
    const base = submit.spoolLines.length > 0 ? transcriptOrdinals(submit.spoolLines).length : 0;
    expect(ordinals).toEqual(ordinals.map((_, index) => base + index));
  });
});
