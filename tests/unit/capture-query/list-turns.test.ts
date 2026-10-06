import { describe, expect, test } from "vitest";
import {
  AgentSpanOutcome,
  AgentTurnOutcome,
  CodeChangeStatus,
  PromptIntent,
  VerificationCategory,
} from "@/lib/enums/capture";
import {
  CaptureQueryResultKind,
  CaptureQueryUnavailableReason,
  CaptureTurnVerification,
} from "@/lib/enums/capture-query";
import { ClaudePermissionMode } from "@/lib/enums/harness";
import { CaptureQueryKeyNotFoundError } from "@/lib/errors/capture";
import { listTurns } from "@/lib/helpers/capture-query/list-turns";
import type {
  CaptureQueryResult,
  CaptureTurnFilter,
  CaptureTurnListItem,
  CaptureTurnPage,
  CaptureView,
} from "@/lib/types/capture-query";
import type { CaptureRowSet } from "@/lib/types/capture";
import {
  at,
  codeChange,
  humanAction,
  INTENT_RUN,
  intentLabel,
  session,
  SESSION_ID,
  span,
  toCaptureView,
  turn,
} from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_FILTER: CaptureTurnFilter = {
  agentSessionKey: null,
  from: null,
  to: null,
  outcomes: null,
  intents: null,
  pathTouched: null,
  planMode: null,
  verification: null,
  failedVerificationAfter: null,
};

const LIMIT = 50;

// A plan, a "done" turn that launched a sub-agent and was followed by a failing
// `bun test`, an interrupted turn on a sibling path, and an open last prompt.
const ROWS: Partial<CaptureRowSet> = {
  sessions: [
    session({ id: SESSION_ID }),
    session({ id: "sub", parentSpanId: "launch" }),
  ],
  turns: [
    turn({
      id: "t1",
      start: 0,
      end: 10,
      permissionMode: ClaudePermissionMode.Plan,
    }),
    turn({ id: "t2", start: 20, end: 40 }),
    turn({ id: "c1", sessionId: "sub", start: 26, end: 34 }),
    turn({
      id: "t3",
      start: 60,
      end: 70,
      outcome: AgentTurnOutcome.Interrupted,
    }),
    turn({ id: "t4", start: 80 }),
  ],
  spans: [
    span({
      id: "s1",
      start: 21,
      end: 22,
      turnId: "t2",
      toolName: "Edit",
      targetPaths: ["src/parser/parse.ts"],
    }),
    span({ id: "launch", start: 25, end: 35, turnId: "t2", toolName: "Task" }),
    span({
      id: "c-test",
      sessionId: "sub",
      start: 30,
      end: 31,
      turnId: "c1",
      toolName: "Bash",
      verificationCategory: VerificationCategory.Test,
    }),
    span({
      id: "s3",
      start: 62,
      end: 63,
      turnId: "t3",
      toolName: "Edit",
      targetPaths: ["src/parser-utils.ts"],
    }),
    span({
      id: "s3-test",
      start: 65,
      end: 66,
      turnId: "t3",
      toolName: "Bash",
      verificationCategory: VerificationCategory.Test,
      outcome: AgentSpanOutcome.Failed,
    }),
  ],
  codeChanges: [
    codeChange({
      id: "d1",
      proposedAt: 22,
      resolvedAt: 23,
      turnId: "t2",
      path: "src/parser/parse.ts",
    }),
    codeChange({
      id: "d2",
      proposedAt: 63,
      resolvedAt: 64,
      turnId: "t3",
      path: "src/parser-utils.ts",
      status: CodeChangeStatus.Rejected,
    }),
  ],
  humanActions: [
    humanAction({
      id: "h1",
      start: 45,
      end: 46,
      exitCode: 1,
      verificationCategory: VerificationCategory.Test,
    }),
    humanAction({
      id: "h2",
      start: 85,
      end: 86,
      exitCode: 1,
      verificationCategory: VerificationCategory.Test,
    }),
  ],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The scenario's view, its turns labelled plan, implement and fix. */
async function toLabelledView(): Promise<CaptureView> {
  return toCaptureView(ROWS, {
    annotationRuns: [INTENT_RUN],
    annotations: [
      intentLabel({ turnId: "t1", intent: PromptIntent.Plan }),
      intentLabel({ turnId: "t2", intent: PromptIntent.Implement }),
      intentLabel({ turnId: "t3", intent: PromptIntent.Fix }),
    ],
  });
}

/** The page of an available result; fails the test on an unavailable one. */
function toPage(result: CaptureQueryResult<CaptureTurnPage>): CaptureTurnPage {
  if (result.kind !== CaptureQueryResultKind.Available) {
    throw new Error(`unavailable: ${result.reason}`);
  }
  return result.value;
}

/** The keys of the turns one filter keeps, in order. */
function keysMatching(
  view: CaptureView,
  filter: Partial<CaptureTurnFilter>,
): string[] {
  return toPage(
    listTurns({
      view,
      filter: { ...NO_FILTER, ...filter },
      cursor: null,
      limit: LIMIT,
    }),
  ).items.map(({ key }) => key);
}

/** The one listed turn with a key. */
function itemKeyed(
  items: readonly CaptureTurnListItem[],
  key: string,
): CaptureTurnListItem {
  const item = items.find((candidate) => candidate.key === key);
  if (item === undefined) throw new Error(`no turn ${key}`);
  return item;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listTurns", () => {
  test("lists every turn oldest first, sub-agent turns included", async () => {
    const view = await toLabelledView();

    const page = toPage(
      listTurns({ view, filter: NO_FILTER, cursor: null, limit: LIMIT }),
    );

    expect(page.items.map(({ key }) => key)).toEqual([
      "E:t1",
      "E:t2",
      "E:c1",
      "E:t3",
      "E:t4",
    ]);
    expect(page.totalCount).toBe(5);
    expect(page.nextCursor).toBeNull();
  });

  test("a sub-agent's turn carries the turn that launched it, and its counts", async () => {
    const { items } = toPage(
      listTurns({
        view: await toLabelledView(),
        filter: NO_FILTER,
        cursor: null,
        limit: LIMIT,
      }),
    );

    expect(itemKeyed(items, "E:c1")).toMatchObject({
      sessionKey: "S:sub",
      parentTurnKey: "E:t2",
      intent: null,
    });
    expect(itemKeyed(items, "E:t2")).toMatchObject({
      sessionKey: `S:${SESSION_ID}`,
      parentTurnKey: null,
      intent: { intent: PromptIntent.Implement },
      counts: {
        spans: 2,
        changesLanded: 1,
        changesRejected: 0,
        checks: 0,
        checksFailed: 0,
      },
    });
    expect(itemKeyed(items, "E:t3").counts).toEqual({
      spans: 2,
      changesLanded: 0,
      changesRejected: 1,
      checks: 1,
      checksFailed: 1,
    });
    expect(itemKeyed(items, "E:t1").planMode).toBe(true);
  });

  test("each filter keeps only its turns", async () => {
    const view = await toLabelledView();

    expect(keysMatching(view, { agentSessionKey: "S:sub" })).toEqual(["E:c1"]);
    expect(keysMatching(view, { from: at(30), to: at(65) })).toEqual([
      "E:t2",
      "E:c1",
      "E:t3",
    ]);
    expect(
      keysMatching(view, { outcomes: [AgentTurnOutcome.Interrupted] }),
    ).toEqual(["E:t3"]);
    expect(
      keysMatching(view, { intents: [PromptIntent.Plan, PromptIntent.Fix] }),
    ).toEqual(["E:t1", "E:t3"]);
    expect(keysMatching(view, { planMode: true })).toEqual(["E:t1"]);
    expect(keysMatching(view, { planMode: false })).toEqual([
      "E:t2",
      "E:c1",
      "E:t3",
      "E:t4",
    ]);
    expect(
      keysMatching(view, { verification: CaptureTurnVerification.None }),
    ).toEqual(["E:t1", "E:t2", "E:t4"]);
    expect(
      keysMatching(view, { verification: CaptureTurnVerification.Passed }),
    ).toEqual(["E:c1"]);
    expect(
      keysMatching(view, { verification: CaptureTurnVerification.Failed }),
    ).toEqual(["E:t3"]);
  });

  test("a path matches its directory's files but not a sibling sharing its prefix", async () => {
    const view = await toLabelledView();

    expect(keysMatching(view, { pathTouched: "src/parser" })).toEqual(["E:t2"]);
    expect(keysMatching(view, { pathTouched: "src/parser/" })).toEqual([
      "E:t2",
    ]);
    expect(keysMatching(view, { pathTouched: "src/parser-utils.ts" })).toEqual([
      "E:t3",
    ]);
  });

  test("a failed check after a turn matches it, unless its session's next prompt came first", async () => {
    const view = await toLabelledView();

    expect(keysMatching(view, { failedVerificationAfter: true })).toEqual([
      "E:t2",
      "E:c1",
    ]);
    expect(
      keysMatching(view, {
        failedVerificationAfter: true,
        agentSessionKey: `S:${SESSION_ID}`,
      }),
    ).toEqual(["E:t2"]);
  });

  test("intents without a labelling run are unavailable; a run that labelled nothing is empty", async () => {
    const unlabelled = listTurns({
      view: await toCaptureView(ROWS),
      filter: { ...NO_FILTER, intents: [PromptIntent.Verify] },
      cursor: null,
      limit: LIMIT,
    });
    const emptyRun = listTurns({
      view: await toCaptureView(ROWS, { annotationRuns: [INTENT_RUN] }),
      filter: { ...NO_FILTER, intents: [PromptIntent.Verify] },
      cursor: null,
      limit: LIMIT,
    });

    expect(unlabelled).toMatchObject({
      kind: CaptureQueryResultKind.Unavailable,
      reason: CaptureQueryUnavailableReason.NoIntentLabels,
    });
    expect(toPage(emptyRun)).toEqual({
      items: [],
      nextCursor: null,
      totalCount: 0,
    });
  });

  test("a session key the view doesn't hold throws", async () => {
    const view = await toLabelledView();

    expect(() => keysMatching(view, { agentSessionKey: "S:missing" })).toThrow(
      CaptureQueryKeyNotFoundError,
    );
    expect(() => keysMatching(view, { agentSessionKey: "E:t1" })).toThrow(
      CaptureQueryKeyNotFoundError,
    );
  });

  test("paging returns every match once, in order", async () => {
    const view = await toLabelledView();
    const pages = Array.from({ length: 3 }).reduce<CaptureTurnPage[]>(
      (done) => {
        const cursor = done.at(-1)?.nextCursor ?? null;
        if (done.length > 0 && cursor === null) return done;
        return [
          ...done,
          toPage(listTurns({ view, filter: NO_FILTER, cursor, limit: 2 })),
        ];
      },
      [],
    );

    expect(pages.map(({ items }) => items.map(({ key }) => key))).toEqual([
      ["E:t1", "E:t2"],
      ["E:c1", "E:t3"],
      ["E:t4"],
    ]);
    expect(pages.every(({ totalCount }) => totalCount === 5)).toBe(true);
    expect(pages.at(-1)?.nextCursor).toBeNull();
    expect(pages[0]?.nextCursor).toBe(pages[1]?.items[0]?.cursor);
  });
});
