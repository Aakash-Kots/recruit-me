import { describe, expect, test } from "vitest";
import { CaptureWindowRangeKind } from "@/lib/enums/capture-query";
import { getWindow } from "@/lib/helpers/capture-query/get-window";
import type {
  CaptureTimeRange,
  CaptureWindowRow,
} from "@/lib/types/capture-query";
import {
  at,
  codeChange,
  commit,
  coverage,
  humanAction,
  session,
  SESSION_ID,
  span,
  toCaptureView,
  turn,
} from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A time range between two fixture offsets, in seconds. */
function range(from: number, to: number): CaptureTimeRange {
  return { kind: CaptureWindowRangeKind.Time, from: at(from), to: at(to) };
}

/** Each window row as `<kind>:<id>@<depth>`, in the order returned. */
function summarize(rows: readonly CaptureWindowRow[]): string[] {
  return rows.map(({ kind, row, depth }) => `${kind}:${row.id}@${depth}`);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("getWindow", () => {
  test("takes every row that overlaps the range, not only those inside it", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "long", start: 0, end: 100 })],
      spans: [
        span({ id: "before", start: 10, end: 20, turnId: "long" }),
        span({ id: "straddles", start: 45, end: 55, turnId: "long" }),
        span({ id: "open", start: 52, turnId: "long" }),
        span({ id: "open-before", start: 30, turnId: "long" }),
      ],
      codeChanges: [
        codeChange({ id: "resolved-in", proposedAt: 40, resolvedAt: 51 }),
        codeChange({ id: "proposed-only", proposedAt: 58, resolvedAt: null }),
        codeChange({ id: "untimed", proposedAt: null, resolvedAt: null }),
      ],
      humanActions: [humanAction({ id: "after", start: 61, end: 62 })],
      commits: [
        commit({ sha: "abc123", at: 60 }),
        commit({ sha: "late", at: 61 }),
      ],
      mediaCoverage: [coverage({ id: "screen", start: 0, end: 300 })],
    });

    expect(summarize(getWindow({ view, range: range(50, 60) }))).toEqual([
      "media_coverage:screen@0",
      "turn:long@0",
      "code_change:resolved-in@0",
      "span:straddles@1",
      "span:open@1",
      "code_change:proposed-only@0",
      "commit:commit-abc123@0",
    ]);
  });

  test("returns rows in time order, a turn before what starts with it", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      spans: [span({ id: "first-call", start: 10, end: 12, turnId: "t1" })],
      humanActions: [humanAction({ id: "earlier", start: 5, end: 6 })],
      turns: [turn({ id: "t1", start: 10, end: 30 })],
    });

    const rows = getWindow({ view, range: range(0, 60) });

    expect(summarize(rows)).toEqual([
      "human_action:earlier@0",
      "turn:t1@0",
      "span:first-call@1",
    ]);
    expect(rows[1]?.endedAt).toEqual(at(30));
  });

  test("nests a sub-agent's turns, spans and changes inside the turn that launched it", async () => {
    const view = await toCaptureView({
      sessions: [
        session({ id: SESSION_ID }),
        session({ id: "sub", parentSpanId: "launch" }),
      ],
      turns: [
        turn({ id: "parent", start: 0, end: 100 }),
        turn({ id: "child", sessionId: "sub", start: 20, end: 80 }),
      ],
      spans: [
        span({
          id: "launch",
          start: 10,
          end: 90,
          turnId: "parent",
          toolName: "Task",
        }),
        span({
          id: "child-call",
          sessionId: "sub",
          start: 30,
          end: 31,
          turnId: "child",
        }),
      ],
      codeChanges: [
        codeChange({
          id: "child-edit",
          proposedAt: 40,
          resolvedAt: 41,
          turnId: "child",
        }),
      ],
    });

    expect(summarize(getWindow({ view, range: range(0, 100) }))).toEqual([
      "turn:parent@0",
      "span:launch@1",
      "turn:child@1",
      "span:child-call@2",
      "code_change:child-edit@2",
    ]);
  });

  test("a range nothing overlaps returns no rows", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "t1", start: 0, end: 10 })],
      commits: [commit({ sha: "abc123", at: 5 })],
    });

    expect(getWindow({ view, range: range(20, 30) })).toEqual([]);
  });
});
