import { describe, expect, test } from "vitest";
import { CodeChangeStatus } from "@/lib/enums/capture";
import { CaptureQueryResultKind } from "@/lib/enums/capture-query";
import { toCopilotCaptureOverview } from "@/lib/helpers/copilot/to-copilot-capture-overview";
import { toCopilotCaptureSessions } from "@/lib/helpers/copilot/to-copilot-capture-sessions";
import type { CaptureView } from "@/lib/types/capture-query";
import {
  codeChange,
  humanAction,
  INTENT_RUN,
  session,
  SESSION_ID,
  span,
  toCaptureView,
  turn,
} from "../capture-query/_capture-view-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A main session whose first turn launches a sub-agent, with landed and rejected changes. */
function toSubagentView(): Promise<CaptureView> {
  return toCaptureView(
    {
      sessions: [
        session({ id: SESSION_ID }),
        session({ id: "sub", parentSpanId: "launch" }),
      ],
      turns: [
        turn({ id: "t1", start: 0, end: 60 }),
        turn({ id: "t2", start: 70, end: 90 }),
        turn({ id: "t3", start: 20, end: 40, sessionId: "sub" }),
      ],
      spans: [span({ id: "launch", start: 10, end: 50, turnId: "t1" })],
      codeChanges: [
        codeChange({ id: "c1", proposedAt: 30, resolvedAt: 31 }),
        codeChange({
          id: "c2",
          proposedAt: 32,
          resolvedAt: 33,
          status: CodeChangeStatus.Rejected,
        }),
      ],
      humanActions: [humanAction({ id: "h1", start: 95, end: 96 })],
    },
    { annotationRuns: [INTENT_RUN] },
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCopilotCaptureOverview", () => {
  test("counts sub-agents apart from sessions and changes by whether they landed", async () => {
    const overview = toCopilotCaptureOverview(await toSubagentView());

    expect(overview).toMatchObject({
      kind: CaptureQueryResultKind.Available,
      counts: {
        sessions: 1,
        subagents: 1,
        turns: 3,
        changesLanded: 1,
        changesRejected: 1,
        humanActions: 1,
        commits: 0,
      },
      labels: { promptIntent: true, recordingObservation: false },
    });
  });
});

describe("toCopilotCaptureSessions", () => {
  test("names the turn that launched a sub-agent and counts each session's own turns", async () => {
    const sessions = toCopilotCaptureSessions(await toSubagentView());

    expect(sessions).toMatchObject([
      { key: `S:${SESSION_ID}`, parentTurnKey: null, turnCount: 2 },
      { key: "S:sub", parentTurnKey: "E:t1", turnCount: 1 },
    ]);
  });
});
