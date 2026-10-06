import { describe, expect, test } from "vitest";
import { diffScopeProjection } from "@/lib/helpers/capture-projector/diff-scope-projection";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import type { CaptureRowSet, StoredCaptureRowSet } from "@/lib/types/capture";
import {
  postToolUseEditAppliedFixture,
  preToolUseEditFixture,
  stopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import { toProjectScopeInput } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_TABLE_DIFF = { inserts: [], updates: [], deleteIds: [] };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function projectTurn(): Promise<CaptureRowSet> {
  const { rows } = await projectScope(
    await toProjectScopeInput({
      hooks: [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: preToolUseEditFixture, atMs: 1_000 },
        { event: postToolUseEditAppliedFixture, atMs: 2_000 },
        { event: stopFixture, atMs: 10_000 },
      ],
    }),
  );
  return rows;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("diffScopeProjection", () => {
  test("an unchanged projection diffs to nothing, whatever its jsonb key order", async () => {
    const next = await projectTurn();
    const current: StoredCaptureRowSet = {
      ...next,
      spans: next.spans.map((span) => ({
        ...span,
        detail: Object.fromEntries(
          Object.entries(span.detail).toReversed(),
        ) as typeof span.detail,
      })),
    };
    expect(diffScopeProjection({ current, next })).toEqual({
      sessions: EMPTY_TABLE_DIFF,
      turns: EMPTY_TABLE_DIFF,
      spans: EMPTY_TABLE_DIFF,
      codeChanges: EMPTY_TABLE_DIFF,
      commits: EMPTY_TABLE_DIFF,
      mediaCoverage: EMPTY_TABLE_DIFF,
      humanActions: EMPTY_TABLE_DIFF,
    });
  });

  test("one changed column is one update", async () => {
    const next = await projectTurn();
    const [turn] = next.turns;
    if (!turn) throw new Error("expected a turn");
    const current: StoredCaptureRowSet = {
      ...next,
      turns: [{ ...turn, endedAt: null }],
    };
    expect(diffScopeProjection({ current, next }).turns).toEqual({
      inserts: [],
      updates: [turn],
      deleteIds: [],
    });
  });

  test("a vanished row is deleted and a new one inserted", async () => {
    const next = await projectTurn();
    const [change] = next.codeChanges;
    if (!change) throw new Error("expected a code change");
    const staleId = "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b";
    const current: StoredCaptureRowSet = {
      ...next,
      codeChanges: [{ ...change, id: staleId }],
    };
    expect(diffScopeProjection({ current, next }).codeChanges).toEqual({
      inserts: [change],
      updates: [],
      deleteIds: [staleId],
    });
  });
});
