import { describe, expect, test } from "vitest";
import { CAPTURE_QUERY_PREVIEW_CHARS } from "@/lib/constants/capture";
import { CaptureWindowRangeKind } from "@/lib/enums/capture-query";
import { getWindow } from "@/lib/helpers/capture-query/get-window";
import { renderCaptureRows } from "@/lib/helpers/capture-query/render-capture-rows";
import type { CaptureWindowRow } from "@/lib/types/capture-query";
import {
  at,
  codeChange,
  commit,
  humanAction,
  session,
  SESSION_ID,
  span,
  toCaptureView,
  turn,
} from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LARGE_BUDGET = 100_000;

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
    });

    expect(rendered.truncated).toBe(false);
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
    });
    const budgetChars =
      full.text.split("\n").slice(0, 2).join("\n").length + 30;

    const rendered = renderCaptureRows({
      rows,
      bodies: BODIES,
      budgetChars,
      toTimeLabel: toSecondsLabel,
    });

    expect(rendered.truncated).toBe(true);
    expect(rendered.keptRowCount).toBe(1);
    expect(rendered.text.length).toBeLessThanOrEqual(budgetChars);
    expect(rendered.text.split("\n")).toEqual([
      '+0s  E:t1  prompt "make the tests pass"',
      '    reply "Done: the parser now handles empty input."',
      "(4 later rows omitted)",
    ]);
  });
});
