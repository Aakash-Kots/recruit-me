import { describe, expect, test } from "vitest";
import {
  CaptureAnnotationKind,
  CaptureAnnotationProducer,
  CaptureMetricName,
} from "@/lib/enums/capture";
import { diffScopeProjection } from "@/lib/helpers/capture-projector/diff-scope-projection";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import type {
  CaptureAnnotationRow,
  ScopeProjection,
  StoredScopeProjection,
} from "@/lib/types/capture";
import {
  postToolUseEditAppliedFixture,
  preToolUseEditFixture,
  stopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import { TEST_SCOPE_ID, toProjectScopeInput } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROMPT_COUNT: CaptureAnnotationRow = {
  id: "0c9f4a1e-6b2d-4e8f-9a3c-1d2e3f4a5b6c",
  scopeId: TEST_SCOPE_ID,
  sessionRecordId: null,
  runId: null,
  subjectKey: null,
  kind: CaptureAnnotationKind.Metric,
  producer: CaptureAnnotationProducer.Rule,
  version: 1,
  metricName: CaptureMetricName.PromptCount,
  valueNumeric: 1,
  value: null,
  quote: null,
  rangeStart: null,
  rangeEnd: null,
  itemKey: null,
};

const EMPTY_TABLE_DIFF = { inserts: [], updates: [], deleteIds: [] };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function projectTurn(): Promise<ScopeProjection> {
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
  return { ...rows, annotations: [PROMPT_COUNT] };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("diffScopeProjection", () => {
  test("an unchanged projection diffs to nothing, whatever its jsonb key order", async () => {
    const next = await projectTurn();
    const current: StoredScopeProjection = {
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
      annotations: EMPTY_TABLE_DIFF,
    });
  });

  test("one changed column is one update", async () => {
    const next = await projectTurn();
    const [turn] = next.turns;
    if (!turn) throw new Error("expected a turn");
    const current: StoredScopeProjection = {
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
    const current: StoredScopeProjection = {
      ...next,
      codeChanges: [{ ...change, id: staleId }],
    };
    expect(diffScopeProjection({ current, next }).codeChanges).toEqual({
      inserts: [change],
      updates: [],
      deleteIds: [staleId],
    });
  });

  test("annotations diff like any table", async () => {
    const next = await projectTurn();
    const current: StoredScopeProjection = {
      ...next,
      annotations: [{ ...PROMPT_COUNT, valueNumeric: 2 }],
    };
    expect(diffScopeProjection({ current, next }).annotations).toEqual({
      inserts: [],
      updates: [PROMPT_COUNT],
      deleteIds: [],
    });
  });
});
