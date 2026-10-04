import { describe, expect, test } from "vitest";
import { CaptureBodyField } from "@/lib/enums/capture";
import { externalizeProjectionBodies } from "@/lib/helpers/capture-projector/externalize-projection-bodies";
import { projectEditChanges } from "@/lib/helpers/capture-projector/project-edit-changes";
import type { ClaudeHookEvent } from "@/lib/schemas";
import {
  postToolUseEditAppliedFixture,
  preToolUseEditFixture,
  stopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import { projectHooks, TEST_SCOPE_ID } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REPEATED_PROMPT: ClaudeHookEvent = {
  ...userPromptSubmitFixture,
  prompt_id: "prompt_02REPEAT",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("externalizeProjectionBodies", () => {
  test("a prompt and reply copied verbatim share the bodies ingest wrote", async () => {
    const hooks = await projectHooks([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: stopFixture, atMs: 5_000 },
    ]);

    const { turns, bodies } = await externalizeProjectionBodies({
      turns: hooks.turns.rows,
      codeChanges: [],
    });
    const [turn] = turns;

    expect(turn?.promptSha256).toBeDefined();
    expect(hooks.bodies.has(turn?.promptSha256 ?? "")).toBe(true);
    expect(hooks.bodies.has(turn?.finalReplySha256 ?? "")).toBe(true);
    expect(bodies.get(turn?.promptSha256 ?? "")).toBe(
      hooks.turns.rows[0]?.promptText,
    );
  });

  test("the same text in two rows is one body", async () => {
    const hooks = await projectHooks([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: REPEATED_PROMPT, atMs: 5_000 },
    ]);

    const { turns, bodies } = await externalizeProjectionBodies({
      turns: hooks.turns.rows,
      codeChanges: [],
    });

    expect(turns).toHaveLength(2);
    expect(new Set(turns.map(({ promptSha256 }) => promptSha256)).size).toBe(1);
    expect(bodies.size).toBe(1);
  });

  test("a missing text is a null ref with no body", async () => {
    const hooks = await projectHooks([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: preToolUseEditFixture, atMs: 1_000 },
      { event: postToolUseEditAppliedFixture, atMs: 2_000 },
    ]);
    const codeChanges = await projectEditChanges({
      scopeId: TEST_SCOPE_ID,
      streams: hooks.streams,
      events: hooks.events,
      bodies: hooks.bodies,
      sessions: hooks.sessions,
      turns: hooks.turns,
    });

    const externalized = await externalizeProjectionBodies({
      turns: hooks.turns.rows,
      codeChanges,
    });
    const [turn] = externalized.turns;
    const [change] = externalized.codeChanges;

    expect(turn).toMatchObject({ finalReplySha256: null, planSha256: null });
    expect(change?.proposedPatchSha256).toBeNull();
    expect(externalized.bodies.get(change?.patchSha256 ?? "")).toBe(
      codeChanges[0]?.patch,
    );
    expect(externalized.bodies.size).toBe(4);
  });

  test("an edit's prior file text shares the body ingest wrote for it", async () => {
    const hooks = await projectHooks([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: postToolUseEditAppliedFixture, atMs: 2_000 },
    ]);
    const codeChanges = await projectEditChanges({
      scopeId: TEST_SCOPE_ID,
      streams: hooks.streams,
      events: hooks.events,
      bodies: hooks.bodies,
      sessions: hooks.sessions,
      turns: hooks.turns,
    });

    const { codeChanges: [change] = [] } = await externalizeProjectionBodies({
      turns: hooks.turns.rows,
      codeChanges,
    });

    expect(change?.beforeSha256).toBe(
      hooks.events.at(-1)?.bodyRefs[CaptureBodyField.EditOriginalFile],
    );
    expect(change?.afterSha256).not.toBeNull();
  });
});
