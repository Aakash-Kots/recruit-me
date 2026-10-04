import { describe, expect, test } from "vitest";
import { AgentSpanKind } from "@/lib/enums/capture";
import {
  ClaudeHookEventName,
  ClaudeSessionStartSource,
} from "@/lib/enums/harness";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { AgentSessionRow } from "@/lib/types/capture";
import {
  postToolUseAgentFixture,
  sessionStartCompactFixture,
  sessionStartStartupFixture,
  stopFixture,
  subagentStartFixture,
  subagentStopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import { atOffset, type HookStep, projectHooks } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUBAGENT_STEPS: readonly HookStep[] = [
  { event: sessionStartStartupFixture, atMs: 0 },
  { event: userPromptSubmitFixture, atMs: 1_000 },
  { event: subagentStartFixture, atMs: 2_000 },
  { event: subagentStopFixture, atMs: 5_000 },
];

const MODEL_SWITCH: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostModelSwitch,
  session_id: sessionStartStartupFixture.session_id,
  cwd: sessionStartStartupFixture.cwd,
  from_model: "claude-opus-5-5",
  to_model: "claude-sonnet-5-5",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function findSubagentSession(
  sessions: readonly AgentSessionRow[],
): AgentSessionRow {
  const session = sessions.find(({ parentSessionId }) => parentSessionId);
  if (!session) throw new Error("expected a sub-agent session");
  return session;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectAgentSessions", () => {
  test("a sub-agent links to the Agent call whose result names it", async () => {
    const { sessions, spans } = await projectHooks([
      ...SUBAGENT_STEPS,
      { event: postToolUseAgentFixture, atMs: 5_500 },
      { event: stopFixture, atMs: 6_000 },
    ]);
    const [top] = sessions.rows;
    const subagent = findSubagentSession(sessions.rows);
    const agentCall = spans.find(
      ({ toolUseId }) => toolUseId === "toolu_01AGENT",
    );
    expect(sessions.rows).toHaveLength(2);
    expect(subagent).toMatchObject({
      providerSessionId: subagentStartFixture.agent_id,
      parentSessionId: top?.id,
      parentSpanId: agentCall?.id,
      subagentType: "Explore",
      model: "claude-sonnet-5",
      startedAt: atOffset(2_000),
      endedAt: atOffset(5_000),
    });
  });

  test("a sub-agent before its Agent result keeps its id, on the parent's open turn", async () => {
    const linked = await projectHooks([
      ...SUBAGENT_STEPS,
      { event: postToolUseAgentFixture, atMs: 5_500 },
    ]);
    const unlinked = await projectHooks(SUBAGENT_STEPS);
    const subagent = findSubagentSession(unlinked.sessions.rows);
    const launchSpan = unlinked.spans.find(
      ({ kind }) => kind === AgentSpanKind.Subagent,
    );
    expect(subagent.id).toBe(findSubagentSession(linked.sessions.rows).id);
    expect(subagent.parentSpanId).toBeNull();
    expect(subagent.model).toBeNull();
    expect(launchSpan?.turnId).toBe(unlinked.turns.rows[0]?.id);
    expect(launchSpan?.id).toBe(
      linked.spans.find(({ kind }) => kind === AgentSpanKind.Subagent)?.id,
    );
  });

  test("start_source is the first SessionStart's, not a later compact one's", async () => {
    const { sessions } = await projectHooks([
      { event: sessionStartStartupFixture, atMs: 0 },
      { event: sessionStartCompactFixture, atMs: 4_000 },
    ]);
    expect(sessions.rows[0]?.startSource).toBe(
      ClaudeSessionStartSource.Startup,
    );
  });

  test("model comes from SessionStart, then the latest model switch", async () => {
    const started = await projectHooks([
      {
        event: { ...sessionStartCompactFixture, model: "claude-opus-5-5" },
        atMs: 0,
      },
    ]);
    expect(started.sessions.rows[0]?.model).toBe("claude-opus-5-5");

    const switched = await projectHooks([
      {
        event: { ...sessionStartCompactFixture, model: "claude-opus-5-5" },
        atMs: 0,
      },
      { event: MODEL_SWITCH, atMs: 1_000 },
    ]);
    expect(switched.sessions.rows[0]?.model).toBe("claude-sonnet-5-5");
  });

  test("a session spans its first to its last hook", async () => {
    const { sessions } = await projectHooks([
      { event: sessionStartStartupFixture, atMs: 0 },
      { event: userPromptSubmitFixture, atMs: 1_000 },
      { event: stopFixture, atMs: 7_000 },
    ]);
    expect(sessions.rows).toEqual([
      expect.objectContaining({
        providerSessionId: sessionStartStartupFixture.session_id,
        parentSessionId: null,
        startedAt: atOffset(0),
        endedAt: atOffset(7_000),
      }),
    ]);
  });
});
