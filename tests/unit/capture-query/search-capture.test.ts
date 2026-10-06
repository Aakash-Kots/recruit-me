import { describe, expect, test } from "vitest";
import { CAPTURE_QUERY_SNIPPET_CHARS } from "@/lib/constants/capture";
import { RecordingObservationItem } from "@/lib/enums/capture";
import { CaptureSearchField } from "@/lib/enums/capture-query";
import { searchCapture } from "@/lib/helpers/capture-query/search-capture";
import type { CaptureView } from "@/lib/types/capture-query";
import {
  commit,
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
} from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LIMIT = 50;

const BODIES: ReadonlyMap<string, string> = new Map([
  ["prompt-t1", "Build a rate LIMITER"],
  ["plan-t1", "plan the limiter"],
  ["reply-t1", "Limiter done"],
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** "limiter" said once in every searchable field, and once in a Read tool's input. */
async function toSearchableView(): Promise<CaptureView> {
  return toCaptureView(
    {
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "t1", start: 0, end: 60, planSha256: "plan-t1" })],
      spans: [
        span({
          id: "bash",
          start: 5,
          end: 6,
          turnId: "t1",
          toolName: "Bash",
          command: "bun test limiter",
        }),
        span({
          id: "read",
          start: 6,
          end: 7,
          turnId: "t1",
          command: "limiter",
        }),
      ],
      humanActions: [
        humanAction({
          id: "h1",
          start: 10,
          end: 11,
          command: "bun run limiter-bench",
        }),
      ],
      commits: [
        commit({ sha: "abc123", at: 20, message: "limiter: token  bucket" }),
      ],
    },
    {
      annotationRuns: [OBSERVATION_RUN],
      annotations: [
        observation({
          id: observationId(1),
          start: 30,
          end: 35,
          value: stepValue("edits the limiter config"),
        }),
        observation({
          id: observationId(2),
          start: 40,
          end: 41,
          value: {
            item: RecordingObservationItem.UnhookedAgent,
            tool: "ChatGPT",
            description: "asks about the limiter",
          },
        }),
        observation({
          id: observationId(3),
          start: 50,
          end: 52,
          value: { item: RecordingObservationItem.SaidAloud },
          quote: "The limiter is Too  Strict",
        }),
      ],
    },
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("searchCapture", () => {
  test("finds the query in every field, oldest first, but not in a non-shell tool's input", async () => {
    const results = searchCapture({
      view: await toSearchableView(),
      bodies: BODIES,
      query: "  Limiter ",
      limit: LIMIT,
    });

    expect(results.truncated).toBe(false);
    expect(results.hits.map(({ key, field }) => `${field}:${key}`)).toEqual([
      `${CaptureSearchField.Prompt}:E:t1`,
      `${CaptureSearchField.Plan}:E:t1`,
      `${CaptureSearchField.Reply}:E:t1`,
      `${CaptureSearchField.AgentCommand}:E:bash`,
      `${CaptureSearchField.TerminalCommand}:E:h1`,
      `${CaptureSearchField.CommitMessage}:C:abc123`,
      `${CaptureSearchField.ScreenStep}:O:${observationId(1)}`,
      `${CaptureSearchField.ScreenAi}:O:${observationId(2)}`,
      `${CaptureSearchField.SaidAloud}:O:${observationId(3)}`,
    ]);
  });

  test("a phrase matches across collapsed whitespace and any case", async () => {
    const view = await toSearchableView();

    expect(
      searchCapture({ view, bodies: BODIES, query: "too strict", limit: LIMIT })
        .hits,
    ).toEqual([
      expect.objectContaining({
        key: `O:${observationId(3)}`,
        field: CaptureSearchField.SaidAloud,
        snippet: "The limiter is Too Strict",
      }),
    ]);
    expect(
      searchCapture({
        view,
        bodies: BODIES,
        query: "TOKEN bucket",
        limit: LIMIT,
      }).hits.map(({ key }) => key),
    ).toEqual(["C:abc123"]);
  });

  test("a body that wasn't loaded is skipped", async () => {
    const { hits } = searchCapture({
      view: await toSearchableView(),
      bodies: new Map(),
      query: "limiter",
      limit: LIMIT,
    });

    expect(hits.map(({ field }) => field)).not.toContain(
      CaptureSearchField.Prompt,
    );
    expect(hits).toHaveLength(6);
  });

  test("hits past the limit are cut and reported", async () => {
    const results = searchCapture({
      view: await toSearchableView(),
      bodies: BODIES,
      query: "limiter",
      limit: 3,
    });

    expect(results.hits).toHaveLength(3);
    expect(results.truncated).toBe(true);
  });

  test("a snippet is centred on the match and marked where it was cut", async () => {
    const view = await toCaptureView({
      sessions: [session({ id: SESSION_ID })],
      turns: [turn({ id: "t1", start: 0, end: 5, finalReplySha256: null })],
    });
    const prompt = `${"a".repeat(300)} needle <b> ${"c".repeat(300)}`;

    const [hit] = searchCapture({
      view,
      bodies: new Map([["prompt-t1", prompt]]),
      query: "needle",
      limit: LIMIT,
    }).hits;
    const snippet = hit?.snippet ?? "";

    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
    expect(snippet).not.toContain("<b>");
    const matchAt = snippet.indexOf("needle");
    expect(
      Math.abs(matchAt - (CAPTURE_QUERY_SNIPPET_CHARS - "needle".length) / 2),
    ).toBeLessThanOrEqual(2);
  });

  test("a blank query finds nothing", async () => {
    expect(
      searchCapture({
        view: await toSearchableView(),
        bodies: BODIES,
        query: "   ",
        limit: LIMIT,
      }),
    ).toEqual({ hits: [], truncated: false });
  });
});
