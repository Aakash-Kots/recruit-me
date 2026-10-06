import { describe, expect, test } from "vitest";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  CaptureNotWatchedReason,
  CaptureWindowRangeKind,
  CaptureWindowRowKind,
} from "@/lib/enums/capture-query";
import { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import {
  CaptureQueryKeyNotFoundError,
  CaptureQueryRangeInvalidError,
} from "@/lib/errors/capture";
import {
  toCaptureQueryCursor,
  toCaptureWindowRowPosition,
} from "@/lib/helpers/capture-query/capture-query-cursor";
import { getWindow } from "@/lib/helpers/capture-query/get-window";
import type {
  CaptureTimeRange,
  CaptureView,
  CaptureWindowInclude,
  CaptureWindowRow,
} from "@/lib/types/capture-query";
import {
  at,
  codeChange,
  commit,
  coverage,
  humanAction,
  OBSERVATION_RUN,
  observation,
  observationId,
  session,
  SESSION_ID,
  span,
  toCaptureView,
  stepValue,
  turn,
  windowValue,
} from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_OBSERVATIONS: CaptureWindowInclude = { observations: false };

const WITH_OBSERVATIONS: CaptureWindowInclude = { observations: true };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A time range between two fixture offsets, in seconds. */
function range(from: number, to: number): CaptureTimeRange {
  return { kind: CaptureWindowRangeKind.Time, from: at(from), to: at(to) };
}

/** Each window row as `<kind>:<id>@<depth>`, in the order returned; a not-watched row shows its reason. */
function summarize(rows: readonly CaptureWindowRow[]): string[] {
  return rows.map((windowRow) =>
    windowRow.kind === CaptureWindowRowKind.NotWatched
      ? `${windowRow.kind}:${windowRow.row.reason}`
      : `${windowRow.kind}:${windowRow.row.id}@${windowRow.depth}`,
  );
}

/** A watched session: an observed stretch, an unreadable one, a gap, then a sliver after it. */
async function toWatchedView(): Promise<CaptureView> {
  return toCaptureView(
    {
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "t1", start: 10, end: 30 })],
      spans: [span({ id: "s1", start: 25, end: 26, turnId: "t1" })],
    },
    {
      annotationRuns: [OBSERVATION_RUN],
      annotations: [
        observation({
          id: observationId(1),
          start: 0,
          end: 60,
          value: windowValue(RecordingObservationWindowOutcome.Observed),
        }),
        observation({
          id: observationId(2),
          start: 20,
          end: 24,
          value: stepValue("reads the limiter"),
          subjectKey: "E:t1",
        }),
        observation({
          id: observationId(3),
          start: 60,
          end: 100,
          value: windowValue(RecordingObservationWindowOutcome.Unreadable),
        }),
        observation({
          id: observationId(4),
          start: 150,
          end: 195,
          value: windowValue(RecordingObservationWindowOutcome.Observed),
        }),
        observation({
          id: observationId(5),
          start: 160,
          end: 161,
          value: { item: RecordingObservationItem.SaidAloud },
          quote: "this should be a token bucket",
        }),
      ],
    },
  );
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

    expect(
      summarize(
        getWindow({
          view,
          range: range(50, 60),
          include: NO_OBSERVATIONS,
          cursor: null,
        }),
      ),
    ).toEqual([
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

    const rows = getWindow({
      view,
      range: range(0, 60),
      include: NO_OBSERVATIONS,
      cursor: null,
    });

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

    expect(
      summarize(
        getWindow({
          view,
          range: range(0, 100),
          include: NO_OBSERVATIONS,
          cursor: null,
        }),
      ),
    ).toEqual([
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

    expect(
      getWindow({
        view,
        range: range(20, 30),
        include: NO_OBSERVATIONS,
        cursor: null,
      }),
    ).toEqual([]);
  });

  test("a turn range reads the same rows as the time range it spans", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      turns: [
        turn({ id: "t1", start: 10, end: 20 }),
        turn({ id: "t2", start: 30, end: 40 }),
        turn({ id: "t3", start: 50, end: 60 }),
      ],
      commits: [commit({ sha: "abc123", at: 35 })],
    });

    const byTurns = getWindow({
      view,
      range: {
        kind: CaptureWindowRangeKind.Turns,
        fromTurnKey: "E:t1",
        toTurnKey: "E:t2",
      },
      include: NO_OBSERVATIONS,
      cursor: null,
    });

    expect(byTurns).toEqual(
      getWindow({
        view,
        range: range(10, 40),
        include: NO_OBSERVATIONS,
        cursor: null,
      }),
    );
    expect(summarize(byTurns)).toEqual([
      "turn:t1@0",
      "turn:t2@0",
      "commit:commit-abc123@0",
    ]);
  });

  test("a turn range throws on an unknown key and on turns out of order", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      turns: [
        turn({ id: "t1", start: 10, end: 20 }),
        turn({ id: "t2", start: 30, end: 40 }),
      ],
    });
    const read = (fromTurnKey: string, toTurnKey: string | null) =>
      getWindow({
        view,
        range: { kind: CaptureWindowRangeKind.Turns, fromTurnKey, toTurnKey },
        include: NO_OBSERVATIONS,
        cursor: null,
      });

    expect(() => read("E:missing", null)).toThrow(CaptureQueryKeyNotFoundError);
    expect(() => read("D:t1", null)).toThrow(CaptureQueryKeyNotFoundError);
    expect(() => read("E:t2", "E:t1")).toThrow(CaptureQueryRangeInvalidError);
    expect(() =>
      getWindow({
        view,
        range: range(40, 10),
        include: NO_OBSERVATIONS,
        cursor: null,
      }),
    ).toThrow(CaptureQueryRangeInvalidError);
  });

  test("observations sit among the L1 rows by time, with a row per stretch not watched", async () => {
    const view = await toWatchedView();

    expect(
      summarize(
        getWindow({
          view,
          range: range(0, 200),
          include: WITH_OBSERVATIONS,
          cursor: null,
        }),
      ),
    ).toEqual([
      "turn:t1@0",
      `observation_step:${observationId(2)}@0`,
      "span:s1@1",
      `not_watched:${CaptureNotWatchedReason.WindowUnreadable}`,
      `not_watched:${CaptureNotWatchedReason.NotCovered}`,
      `observation_said_aloud:${observationId(5)}@0`,
    ]);
  });

  test("without observations the window holds only L1 rows", async () => {
    const view = await toWatchedView();

    expect(
      summarize(
        getWindow({
          view,
          range: range(0, 200),
          include: NO_OBSERVATIONS,
          cursor: null,
        }),
      ),
    ).toEqual(["turn:t1@0", "span:s1@1"]);
  });

  test("a view with no observation run is one not-watched row for the whole range", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "t1", start: 10, end: 12 })],
    });

    const rows = getWindow({
      view,
      range: range(0, 15),
      include: WITH_OBSERVATIONS,
      cursor: null,
    });

    expect(summarize(rows)).toEqual([
      `not_watched:${CaptureNotWatchedReason.NoObservationRun}`,
      "turn:t1@0",
    ]);
    expect(rows[0]?.endedAt).toEqual(at(15));
  });

  test("a cursor resumes at its row, even after an earlier row is added", async () => {
    const rows = {
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "t1", start: 10, end: 20 })],
      humanActions: [
        humanAction({ id: "h1", start: 30, end: 31 }),
        humanAction({ id: "h2", start: 40, end: 41 }),
      ],
    };
    const before = getWindow({
      view: await toCaptureView(rows),
      range: range(0, 60),
      include: NO_OBSERVATIONS,
      cursor: null,
    });
    const resumeAt = before[1];
    if (resumeAt === undefined) throw new Error("expected a second row");
    const cursor = toCaptureQueryCursor(toCaptureWindowRowPosition(resumeAt));

    const after = getWindow({
      view: await toCaptureView({
        ...rows,
        commits: [commit({ sha: "early", at: 5 })],
      }),
      range: range(0, 60),
      include: NO_OBSERVATIONS,
      cursor,
    });

    expect(summarize(after)).toEqual([
      "human_action:h1@0",
      "human_action:h2@0",
    ]);
  });
});
