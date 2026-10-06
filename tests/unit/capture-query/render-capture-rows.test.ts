import { describe, expect, test } from "vitest";
import { CAPTURE_QUERY_PREVIEW_CHARS } from "@/lib/constants/capture";
import {
  CodeChangeStatus,
  PromptIntent,
  RecordingObservationItem,
  VerificationCategory,
} from "@/lib/enums/capture";
import { CaptureWindowRangeKind } from "@/lib/enums/capture-query";
import { RecordingObservationWindowOutcome } from "@/lib/enums/recording-observations";
import {
  toCaptureQueryCursor,
  toCaptureWindowRowPosition,
} from "@/lib/helpers/capture-query/capture-query-cursor";
import { getWindow } from "@/lib/helpers/capture-query/get-window";
import { listTurnIntents } from "@/lib/helpers/capture-query/list-turn-intents";
import { renderCaptureRows } from "@/lib/helpers/capture-query/render-capture-rows";
import type {
  CaptureRenderInclude,
  CaptureView,
  CaptureWindowRow,
} from "@/lib/types/capture-query";
import {
  at,
  codeChange,
  commit,
  humanAction,
  INTENT_RUN,
  intentLabel,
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

const LARGE_BUDGET = 100_000;

const PLAIN: CaptureRenderInclude = { patches: false, checkOutput: false };

const BODIES: ReadonlyMap<string, string> = new Map([
  ["prompt-t1", "make the\ntests pass"],
  ["reply-t1", "Done: the parser now handles empty input."],
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Every fixture row kind in one window, in time order. */
async function toWindowRows(): Promise<CaptureWindowRow[]> {
  const view = await toCaptureView({
    sessions: [session({ id: SESSION_ID })],
    turns: [turn({ id: "t1", start: 0, end: 50 })],
    spans: [
      span({
        id: "s1",
        start: 5,
        end: 6,
        turnId: "t1",
        toolName: "Edit",
        targetPaths: ["src/parse.ts"],
      }),
    ],
    codeChanges: [
      codeChange({ id: "d1", proposedAt: 6, resolvedAt: 7, turnId: "t1" }),
    ],
    humanActions: [humanAction({ id: "h1", start: 55, end: 58 })],
    commits: [commit({ sha: "abc123", at: 60 })],
  });
  return getWindow({
    view,
    range: { kind: CaptureWindowRangeKind.Time, from: at(0), to: at(60) },
    include: { observations: false },
    cursor: null,
  });
}

/** Every row of a view between two fixture offsets, observations on. */
function toObservedRows(
  view: CaptureView,
  from: number,
  to: number,
): CaptureWindowRow[] {
  return getWindow({
    view,
    range: { kind: CaptureWindowRangeKind.Time, from: at(from), to: at(to) },
    include: { observations: true },
    cursor: null,
  });
}

/** A time label counting seconds from the fixture epoch. */
function toSecondsLabel(instant: Date): string {
  return `+${(instant.getTime() - at(0).getTime()) / 1_000}s`;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderCaptureRows", () => {
  test("keys every row, indents it under its turn and uses the caller's time label", async () => {
    const rendered = renderCaptureRows({
      rows: await toWindowRows(),
      bodies: BODIES,
      budgetChars: LARGE_BUDGET,
      toTimeLabel: toSecondsLabel,
      include: PLAIN,
      intents: null,
    });

    expect(rendered.truncated).toBe(false);
    expect(rendered.nextCursor).toBeNull();
    expect(rendered.text.split("\n")).toEqual([
      '+0s  E:t1  prompt "make the tests pass"',
      '    reply "Done: the parser now handles empty input."',
      "+5s    E:s1  agent used Edit src/parse.ts → succeeded",
      "+6s    D:d1  change src/app.ts +3 -1 (agent_tool, applied)",
      '+55s  E:h1  candidate ran "bun test" (exit 0)',
      '+60s  C:abc123  commit "fix the parser"',
    ]);
  });

  test("caps previews and marks a body that wasn't loaded", async () => {
    const rendered = renderCaptureRows({
      rows: await toWindowRows(),
      bodies: new Map([
        ["prompt-t1", "x".repeat(CAPTURE_QUERY_PREVIEW_CHARS + 50)],
      ]),
      budgetChars: LARGE_BUDGET,
      toTimeLabel: toSecondsLabel,
      include: PLAIN,
      intents: null,
    });

    const [promptLine, replyLine] = rendered.text.split("\n");
    expect(promptLine).toBe(
      `+0s  E:t1  prompt "${"x".repeat(CAPTURE_QUERY_PREVIEW_CHARS)}…"`,
    );
    expect(replyLine).toBe("    reply (text unavailable)");
  });

  test("drops whole rows at the budget and reports truncation", async () => {
    const rows = await toWindowRows();
    const full = renderCaptureRows({
      rows,
      bodies: BODIES,
      budgetChars: LARGE_BUDGET,
      toTimeLabel: toSecondsLabel,
      include: PLAIN,
      intents: null,
    });
    const budgetChars =
      full.text.split("\n").slice(0, 2).join("\n").length + 30;

    const rendered = renderCaptureRows({
      rows,
      bodies: BODIES,
      budgetChars,
      toTimeLabel: toSecondsLabel,
      include: PLAIN,
      intents: null,
    });

    const firstDropped = rows[1];
    if (firstDropped === undefined) throw new Error("expected a second row");
    expect(rendered.truncated).toBe(true);
    expect(rendered.keptRowCount).toBe(1);
    expect(rendered.nextCursor).toBe(
      toCaptureQueryCursor(toCaptureWindowRowPosition(firstDropped)),
    );
    expect(rendered.text.length).toBeLessThanOrEqual(budgetChars);
    expect(rendered.text.split("\n")).toEqual([
      '+0s  E:t1  prompt "make the tests pass"',
      '    reply "Done: the parser now handles empty input."',
      "(4 later rows omitted)",
    ]);
  });

  test("observation rows carry their keys, and a not-watched row carries none", async () => {
    const view = await toCaptureView(
      {},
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
            start: 5,
            end: 9,
            value: stepValue("reads the parser"),
            subjectKey: "E:t1",
          }),
          observation({
            id: observationId(3),
            start: 10,
            end: 12,
            value: {
              item: RecordingObservationItem.UnhookedAgent,
              tool: "ChatGPT",
              description: "asks how to parse dates",
            },
          }),
          observation({
            id: observationId(4),
            start: 20,
            end: 21,
            value: { item: RecordingObservationItem.SaidAloud },
            quote: "this regex is wrong",
          }),
        ],
      },
    );

    const rendered = renderCaptureRows({
      rows: toObservedRows(view, 0, 240),
      bodies: BODIES,
      budgetChars: LARGE_BUDGET,
      toTimeLabel: toSecondsLabel,
      include: PLAIN,
      intents: null,
    });

    expect(rendered.text.split("\n")).toEqual([
      `+5s  O:${observationId(2)}  screen step editor · exploring_code "reads the parser" (re E:t1)`,
      `+10s  O:${observationId(3)}  screen AI outside the harness: ChatGPT "asks how to parse dates"`,
      `+20s  O:${observationId(4)}  said aloud "this regex is wrong"`,
      "+60s  not watched for 3 min (no watched recording window covers this stretch)",
    ]);
  });

  test("a labelled turn shows its intent, and a check span its output when asked", async () => {
    const view = await toCaptureView(
      {
        sessions: [session({ id: SESSION_ID })],
        turns: [turn({ id: "t1", start: 0, end: 50 })],
        spans: [
          span({
            id: "s1",
            start: 5,
            end: 6,
            turnId: "t1",
            toolName: "Bash",
            verificationCategory: VerificationCategory.Test,
            outputTail: "3 passed\n1 failed",
          }),
        ],
      },
      {
        annotationRuns: [INTENT_RUN],
        annotations: [intentLabel({ turnId: "t1", intent: PromptIntent.Fix })],
      },
    );
    const rows = getWindow({
      view,
      range: { kind: CaptureWindowRangeKind.Time, from: at(0), to: at(60) },
      include: { observations: false },
      cursor: null,
    });

    const rendered = renderCaptureRows({
      rows,
      bodies: BODIES,
      budgetChars: LARGE_BUDGET,
      toTimeLabel: toSecondsLabel,
      include: { patches: false, checkOutput: true },
      intents: listTurnIntents(view),
    });

    expect(rendered.text.split("\n")).toEqual([
      '+0s  E:t1  prompt "make the tests pass" [intent: fix]',
      '    reply "Done: the parser now handles empty input."',
      "+5s    E:s1  agent used Bash [test] → succeeded",
      '      output "3 passed 1 failed"',
    ]);
  });

  test("a patch is clipped to what's left of the budget and marked, the rows kept whole", async () => {
    const view = await toCaptureView({
      codeChanges: [
        codeChange({ id: "d1", proposedAt: 6, resolvedAt: 7 }),
        codeChange({
          id: "d2",
          proposedAt: 8,
          resolvedAt: 9,
          status: CodeChangeStatus.Modified,
          patchTruncated: true,
        }),
      ],
    });
    const rows = getWindow({
      view,
      range: { kind: CaptureWindowRangeKind.Time, from: at(0), to: at(60) },
      include: { observations: false },
      cursor: null,
    });
    const patch = Array.from({ length: 40 }, (_, line) => `+line ${line}`).join(
      "\n",
    );
    const bodies = new Map([
      ["patch-d1", patch],
      ["patch-d2", "+short"],
    ]);
    const plain = renderCaptureRows({
      rows,
      bodies,
      budgetChars: LARGE_BUDGET,
      toTimeLabel: toSecondsLabel,
      include: PLAIN,
      intents: null,
    });
    const budgetChars = plain.text.length + 120;

    const rendered = renderCaptureRows({
      rows,
      bodies,
      budgetChars,
      toTimeLabel: toSecondsLabel,
      include: { patches: true, checkOutput: false },
      intents: null,
    });
    const lines = rendered.text.split("\n");

    expect(rendered.truncated).toBe(false);
    expect(rendered.text.length).toBeLessThanOrEqual(budgetChars);
    expect(lines[0]).toBe(
      "+6s  D:d1  change src/app.ts +3 -1 (agent_tool, applied)",
    );
    expect(lines[1]).toBe("    +line 0");
    expect(lines).toContain("    (patch clipped)");
    expect(lines).not.toContain("    +line 39");
    expect(lines.at(-1)).toBe(
      "+8s  D:d2  change src/app.ts +3 -1 (agent_tool, modified)",
    );
  });

  test("a whole patch marks truncation at capture, and a block of quotes is budgeted escaped", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "t1", start: 0, end: 5, finalReplySha256: null })],
      codeChanges: [
        codeChange({
          id: "d1",
          proposedAt: 6,
          resolvedAt: 7,
          patchTruncated: true,
        }),
      ],
    });
    const rows = getWindow({
      view,
      range: { kind: CaptureWindowRangeKind.Time, from: at(0), to: at(60) },
      include: { observations: false },
      cursor: null,
    });
    const bodies = new Map([
      ["prompt-t1", '"'.repeat(60)],
      ["patch-d1", "+short"],
    ]);

    const whole = renderCaptureRows({
      rows,
      bodies,
      budgetChars: LARGE_BUDGET,
      toTimeLabel: toSecondsLabel,
      include: { patches: true, checkOutput: false },
      intents: null,
    });
    expect(whole.text.split("\n").slice(-2)).toEqual([
      "    +short",
      "    (patch truncated at capture)",
    ]);

    const promptLine = whole.text.split("\n")[0] ?? "";
    const squeezed = renderCaptureRows({
      rows,
      bodies,
      budgetChars: promptLine.length + 40,
      toTimeLabel: toSecondsLabel,
      include: PLAIN,
      intents: null,
    });
    expect(squeezed.keptRowCount).toBe(0);
    expect(squeezed.text).toBe("(2 later rows omitted)");
  });
});
