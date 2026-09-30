import { describe, expect, test } from "bun:test";
import {
  CODE_REVIEW_EVENT_BATCH_MAX,
  CODE_REVIEW_EVENT_CLOSE_TIMEOUT_MS,
  CODE_REVIEW_EVENT_FLUSH_MS,
  CODE_REVIEW_EVENT_QUEUE_MAX,
} from "@/lib/constants/code-review";
import { EvalRunEventKind } from "@/lib/enums/assessment-evals";
import type { EvalRunEventBatch, RunnerEvalRunEventPayload } from "@/lib/schemas";
import { createProgressReporter } from "../create-progress-reporter.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StubFetch = {
  fetchEvents: typeof fetch;
  batches: EvalRunEventBatch[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const URL = "https://kismet.test/api/evals/runs/events";
const TOKEN = "run-token";
const RETRY: RunnerEvalRunEventPayload = { kind: EvalRunEventKind.ModelRetry, attempt: 1 };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Answers each POST with the next status, the last one repeating once they run out.
function stubFetch(statuses: number[]): StubFetch {
  const batches: EvalRunEventBatch[] = [];
  const fetchEvents = (async (_url: string, init: RequestInit) => {
    batches.push(JSON.parse(String(init.body)));
    const status = statuses[Math.min(batches.length - 1, statuses.length - 1)] ?? 204;
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  return { fetchEvents, batches };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createProgressReporter", () => {
  test("sends everything queued on close, in batches of at most the cap", async () => {
    const { fetchEvents, batches } = stubFetch([204]);
    const reporter = createProgressReporter({ url: URL, token: TOKEN, fetchEvents });
    Array.from({ length: 120 }).forEach(() => reporter.report(RETRY));
    await reporter.close();

    expect(batches.map((batch) => batch.events.length)).toEqual([CODE_REVIEW_EVENT_BATCH_MAX, CODE_REVIEW_EVENT_BATCH_MAX, 20]);
    expect(batches.flatMap((batch) => batch.events.map((event) => event.seq))).toEqual(
      Array.from({ length: 120 }, (_, seq) => seq),
    );
  });

  test("stamps events in strictly increasing order", async () => {
    const { fetchEvents, batches } = stubFetch([204]);
    const reporter = createProgressReporter({ url: URL, token: TOKEN, fetchEvents });
    Array.from({ length: 5 }).forEach(() => reporter.report(RETRY));
    await reporter.close();

    const stamps = batches.flatMap((batch) => batch.events.map((event) => Date.parse(event.occurredAt)));
    stamps.slice(1).forEach((stamp, index) => expect(stamp).toBeGreaterThan(stamps[index] ?? Infinity));
  });

  test("keeps a batch the server failed to take for the next flush", async () => {
    const { fetchEvents, batches } = stubFetch([503, 204]);
    const reporter = createProgressReporter({ url: URL, token: TOKEN, fetchEvents });
    reporter.report(RETRY);
    await Bun.sleep(CODE_REVIEW_EVENT_FLUSH_MS + 200);
    await reporter.close();

    expect(batches.map((batch) => batch.events.map((event) => event.seq))).toEqual([[0], [0]]);
  }, 10_000);

  test("stops for good once the run's token is refused", async () => {
    const { fetchEvents, batches } = stubFetch([401]);
    const reporter = createProgressReporter({ url: URL, token: TOKEN, fetchEvents });
    Array.from({ length: 60 }).forEach(() => reporter.report(RETRY));
    await reporter.close();
    reporter.report(RETRY);
    await reporter.close();

    expect(batches).toHaveLength(1);
  });

  test("drops the oldest events once the queue is full", async () => {
    const { fetchEvents, batches } = stubFetch([204]);
    const reporter = createProgressReporter({ url: URL, token: TOKEN, fetchEvents });
    Array.from({ length: CODE_REVIEW_EVENT_QUEUE_MAX + 100 }).forEach(() => reporter.report(RETRY));
    await reporter.close();

    const seqs = batches.flatMap((batch) => batch.events.map((event) => event.seq));
    expect(seqs).toHaveLength(CODE_REVIEW_EVENT_QUEUE_MAX);
    expect(seqs[0]).toBe(100);
  });

  test("gives up on a hung server within the close bound", async () => {
    const fetchEvents = (() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;
    const reporter = createProgressReporter({ url: URL, token: TOKEN, fetchEvents });
    reporter.report(RETRY);
    const startedAt = Date.now();
    await reporter.close();

    expect(Date.now() - startedAt).toBeLessThan(CODE_REVIEW_EVENT_CLOSE_TIMEOUT_MS + 500);
  }, 10_000);

  test("does nothing without an events URL", async () => {
    const { fetchEvents, batches } = stubFetch([204]);
    const reporter = createProgressReporter({ url: undefined, token: TOKEN, fetchEvents });
    reporter.report(RETRY);
    await reporter.close();

    expect(batches).toEqual([]);
  });
});
