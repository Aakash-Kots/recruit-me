import { ASSESSMENT_ACTIVITY_COALESCE_MS } from "@/lib/constants/assessment-activity";
import {
  type AssessmentActivitySignalSource,
  AssessmentActivityStreamEvent,
} from "@/lib/enums/assessment-activity";
import { createSignalCoalescer } from "@/lib/helpers/assessment-activity/create-signal-coalescer";
import type { AssessmentActivityStreamMessage } from "@/lib/schemas";
import type { EventStreamMessage } from "@/lib/types/event-stream";
import { subscribeAssessmentActivity } from "@/server/assessment-activity-bus";
import type { StreamAssessmentActivityInput } from "../../types/assessment-activity";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The SSE helper only checks for an abort after a yield, and this generator may
// wait forever for a signal, so the abort wakes it and the finally unsubscribes.
/** Yield `ready`, then one coalesced `changed` frame per burst, until the request aborts. */
export async function* streamAssessmentActivity({
  assessmentId,
  signal,
}: StreamAssessmentActivityInput): AsyncGenerator<
  EventStreamMessage<
    AssessmentActivityStreamEvent,
    AssessmentActivityStreamMessage
  >
> {
  let pendingSources: ReadonlySet<AssessmentActivitySignalSource> = new Set();
  let wake: (() => void) | null = null;

  const wakeUp = () => {
    const resolve = wake;
    wake = null;
    resolve?.();
  };

  const coalescer = createSignalCoalescer({
    windowMs: ASSESSMENT_ACTIVITY_COALESCE_MS,
    onFlush: (sources) => {
      pendingSources = new Set([...pendingSources, ...sources]);
      wakeUp();
    },
    setTimer: (callback, delayMs) => setTimeout(callback, delayMs),
    clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  });
  const unsubscribe = subscribeAssessmentActivity({
    assessmentId,
    onSignal: (source) => coalescer.push(source),
  });
  signal.addEventListener("abort", wakeUp, { once: true });

  try {
    // Sent once the subscription is live, so a client refreshing on it also
    // covers anything written between its render and the stream opening.
    yield {
      event: AssessmentActivityStreamEvent.Ready,
      data: { event: AssessmentActivityStreamEvent.Ready },
    };

    while (!signal.aborted) {
      if (pendingSources.size === 0) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        continue;
      }
      const sources = [...pendingSources];
      pendingSources = new Set();
      yield {
        event: AssessmentActivityStreamEvent.Changed,
        data: { event: AssessmentActivityStreamEvent.Changed, sources },
      };
    }
  } finally {
    signal.removeEventListener("abort", wakeUp);
    unsubscribe();
    coalescer.dispose();
  }
}
