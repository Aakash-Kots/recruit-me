import { describe, expect, test } from "vitest";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  CaptureEvidenceResolutionKind,
  CaptureViewSourceKind,
} from "@/lib/enums/capture-query";
import { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import { parseCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import { findCaptureKeyRows } from "@/lib/helpers/capture-query/find-capture-key-rows";
import { resolveCaptureKeys } from "@/lib/helpers/capture-query/resolve-capture-keys";
import type {
  CaptureEvidenceResolution,
  CaptureView,
} from "@/lib/types/capture-query";
import {
  at,
  codeChange,
  coverage,
  humanAction,
  OBSERVATION_RUN,
  observation,
  observationId,
  session,
  SESSION_ID,
  span,
  stepValue,
  toCaptureView,
  turn,
  windowValue,
} from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BODIES: ReadonlyMap<string, string> = new Map([
  ["prompt-t1", "add the limiter"],
  ["reply-t1", "Added it."],
  ["prompt-t2", "write the tests"],
  ["reply-t2", "Tests written."],
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A main session whose turn launches a sub-agent, with one row of every keyed kind. */
async function toResolvableView(): Promise<CaptureView> {
  return toCaptureView(
    {
      sessions: [
        session({ id: SESSION_ID }),
        session({ id: "sub", parentSpanId: "launch" }),
      ],
      turns: [
        turn({ id: "t1", start: 0, end: 60 }),
        turn({ id: "t2", start: 20, end: 40, sessionId: "sub" }),
      ],
      spans: [
        span({ id: "launch", start: 10, end: 50, turnId: "t1" }),
        span({
          id: "edit",
          start: 30,
          end: 31,
          turnId: "t2",
          sessionId: "sub",
          toolName: "Edit",
          targetPaths: ["src/limiter.ts"],
        }),
      ],
      codeChanges: [
        codeChange({ id: "c1", proposedAt: 30, resolvedAt: 31, turnId: "t2" }),
      ],
      humanActions: [humanAction({ id: "h1", start: 70, end: 72 })],
      mediaCoverage: [coverage({ id: "m1", start: 0, end: 120 })],
    },
    {
      annotations: [
        observation({
          id: observationId(1),
          start: 0,
          end: 120,
          value: windowValue(RecordingObservationWindowOutcome.Observed),
        }),
        observation({
          id: observationId(2),
          start: 80,
          end: 90,
          value: stepValue("reads the limiter"),
        }),
      ],
      annotationRuns: [OBSERVATION_RUN],
    },
  );
}

/** Resolve keys the way the service does: find the rows, then read them with the fixture bodies. */
function resolve(
  view: CaptureView,
  keys: readonly string[],
): CaptureEvidenceResolution[] {
  const refs = keys.flatMap((key) => {
    const ref = parseCaptureKey(key);
    return ref === null ? [] : [ref];
  });
  const rows = findCaptureKeyRows({ view, refs });
  return resolveCaptureKeys({ view, refs, rows, bodies: BODIES });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveCaptureKeys", () => {
  test("a sub-agent's session names the turn that launched it", async () => {
    const [resolution] = resolve(await toResolvableView(), ["S:sub"]);

    expect(resolution).toMatchObject({
      kind: CaptureEvidenceResolutionKind.Session,
      key: "S:sub",
      foundIn: CaptureViewSourceKind.Record,
      parentTurnKey: "E:t1",
      turnCount: 1,
    });
  });

  test("a turn reads as its window lines on one line", async () => {
    const [resolution] = resolve(await toResolvableView(), ["E:t1"]);

    expect(resolution).toEqual({
      kind: CaptureEvidenceResolutionKind.Turn,
      key: "E:t1",
      foundIn: CaptureViewSourceKind.Record,
      startedAt: at(0),
      endedAt: at(60),
      line: 'prompt "add the limiter" · reply "Added it."',
    });
  });

  test("every keyed kind resolves to its own resolution kind", async () => {
    const resolutions = resolve(await toResolvableView(), [
      "E:edit",
      "E:h1",
      "D:c1",
      "R:m1",
      `O:${observationId(2)}`,
    ]);

    expect(resolutions.map(({ kind }) => kind)).toEqual([
      CaptureEvidenceResolutionKind.Span,
      CaptureEvidenceResolutionKind.HumanAction,
      CaptureEvidenceResolutionKind.CodeChange,
      CaptureEvidenceResolutionKind.Media,
      CaptureEvidenceResolutionKind.Observation,
    ]);
    expect(resolutions[2]).toMatchObject({ turnKey: "E:t2" });
    expect(resolutions[4]).toMatchObject({
      item: RecordingObservationItem.Step,
      watchAt: at(80),
    });
  });

  test("a watched window's key resolves though it is no window row", async () => {
    const [resolution] = resolve(await toResolvableView(), [
      `O:${observationId(1)}`,
    ]);

    expect(resolution).toMatchObject({
      kind: CaptureEvidenceResolutionKind.Observation,
      item: RecordingObservationItem.Window,
      line: "screen window observed",
      watchAt: at(0),
    });
  });

  test("an `E:` id shared by a turn and a span resolves to the turn", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "same", start: 0, end: 10 })],
      spans: [span({ id: "same", start: 2, end: 3, turnId: "same" })],
      humanActions: [humanAction({ id: "same", start: 4, end: 5 })],
    });

    expect(resolve(view, ["E:same"])[0]?.kind).toBe(
      CaptureEvidenceResolutionKind.Turn,
    );
  });

  test("a well-formed key the view holds no row for is missing", async () => {
    const resolutions = resolve(await toResolvableView(), [
      "S:nobody",
      "E:nothing",
      `O:${observationId(9)}`,
    ]);

    expect(resolutions).toEqual([
      { kind: CaptureEvidenceResolutionKind.Missing, key: "S:nobody" },
      { kind: CaptureEvidenceResolutionKind.Missing, key: "E:nothing" },
      {
        kind: CaptureEvidenceResolutionKind.Missing,
        key: `O:${observationId(9)}`,
      },
    ]);
  });
});
