import {
  CODE_REVIEW_EVENT_BATCH_MAX,
  CODE_REVIEW_EVENT_CLOSE_TIMEOUT_MS,
  CODE_REVIEW_EVENT_FLUSH_MS,
  CODE_REVIEW_EVENT_MAX_SEQ,
  CODE_REVIEW_EVENT_POST_TIMEOUT_MS,
  CODE_REVIEW_EVENT_QUEUE_MAX,
} from "@/lib/constants/code-review";
import type { EvalRunEventBatchItem, RunnerEvalRunEventPayload } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateProgressReporterInput = {
  /** The server's event ingest; unset leaves the reporter a no-op. */
  url: string | undefined;
  token: string | undefined;
  fetchEvents?: typeof fetch;
};

/** Fire-and-forget progress reporting from the review VM to the server. */
export type ProgressReporter = {
  report: (payload: RunnerEvalRunEventPayload) => void;
  /** Send what is queued, bounded in time; the reporter reports nothing after. */
  close: () => Promise<void>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_OP_REPORTER: ProgressReporter = {
  report: () => undefined,
  close: async () => undefined,
};

// The run's token no longer authenticates once the run has settled or been re-run.
const STOP_STATUSES = new Set([401, 403]);

// The server was briefly unable to take the batch, so it is kept for the next flush.
const RETRY_STATUSES = new Set([408, 429]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Progress is a courtesy to whoever watches the run: nothing here ever throws
// into the review, and what cannot be sent is dropped rather than retried forever.
/** A reporter that batches progress events to the server every few seconds. */
export function createProgressReporter({
  url,
  token,
  fetchEvents = fetch,
}: CreateProgressReporterInput): ProgressReporter {
  if (!url || !token) return NO_OP_REPORTER;
  const eventsUrl = url;
  const authorization = `Bearer ${token}`;

  let queue: EvalRunEventBatchItem[] = [];
  let nextSeq = 0;
  let lastOccurredMs = 0;
  let isStopped = false;
  let flushing: Promise<void> | null = null;

  /** Send the oldest batch; whether it left the queue, so another may follow. */
  async function sendBatch(): Promise<boolean> {
    const batch = queue.slice(0, CODE_REVIEW_EVENT_BATCH_MAX);
    if (batch.length === 0) return false;

    const status = await fetchEvents(eventsUrl, {
      method: "POST",
      headers: { Authorization: authorization, "Content-Type": "application/json" },
      body: JSON.stringify({ events: batch }),
      signal: AbortSignal.timeout(CODE_REVIEW_EVENT_POST_TIMEOUT_MS),
    }).then(
      (response) => response.status,
      () => null,
    );
    if (status !== null && STOP_STATUSES.has(status)) {
      isStopped = true;
      queue = [];
      return false;
    }
    if (status === null || status >= 500 || RETRY_STATUSES.has(status)) return false;

    // Sent, or refused as malformed or too large, which no resend would fix.
    const sentSeqs = new Set(batch.map((event) => event.seq));
    queue = queue.filter((event) => !sentSeqs.has(event.seq));
    return true;
  }

  function flush(): Promise<void> {
    flushing ??= (async () => {
      while (!isStopped) {
        if (!(await sendBatch())) return;
      }
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  const timer = setInterval(() => void flush(), CODE_REVIEW_EVENT_FLUSH_MS);

  return {
    // Stamps are strictly increasing, so two events in one millisecond keep their order.
    report: (payload) => {
      if (isStopped || nextSeq >= CODE_REVIEW_EVENT_MAX_SEQ) return;
      lastOccurredMs = Math.max(Date.now(), lastOccurredMs + 1);
      queue = [
        ...queue,
        { seq: nextSeq, occurredAt: new Date(lastOccurredMs).toISOString(), payload },
      ].slice(-CODE_REVIEW_EVENT_QUEUE_MAX);
      nextSeq += 1;
    },
    close: async () => {
      clearInterval(timer);
      const drained = (async () => {
        await flushing;
        await flush();
      })();
      await Promise.race([drained, Bun.sleep(CODE_REVIEW_EVENT_CLOSE_TIMEOUT_MS)]);
      isStopped = true;
    },
  };
}
