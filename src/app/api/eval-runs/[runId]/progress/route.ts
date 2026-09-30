import {
  EVAL_RUN_PROGRESS_POLL_MS,
  EVAL_RUN_PROGRESS_STREAM_MAX_MS,
} from "@/lib/constants/code-review";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { CodeReviewProgressStreamEvent } from "@/lib/enums/code-review";
import { toCodeReviewProgressView } from "@/lib/helpers/code-review/to-code-review-progress-view";
import type { CodeReviewProgressStreamMessage } from "@/lib/schemas";
import type { ManagedEvalRun } from "@/lib/types/assessment-evals";
import type { EventStreamMessage } from "@/lib/types/event-stream";
import { getUser } from "@/server/auth";
import { db } from "@/server/db/client";
import { findEvalRunForManager } from "@/server/services/assessment-evals/find-eval-run-for-manager";
import { loadEvalRunProgress } from "@/server/services/assessment-evals/load-eval-run-progress";
import { createEventStreamResponse } from "@/server/streaming/create-event-stream-response";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalRunProgressRouteContext = {
  params: Promise<{ runId: string }>;
};

type StreamCodeReviewProgressInput = {
  run: ManagedEvalRun;
  signal: AbortSignal;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const IN_FLIGHT_STATUSES: readonly AssessmentEvalRunStatus[] = [
  AssessmentEvalRunStatus.Pending,
  AssessmentEvalRunStatus.Running,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Polls Postgres rather than subscribing: a review writes a few events a second
// at most, and every message is a whole view, so a reopened stream needs no cursor.
/** Send a run's progress view each time it changes, until the run settles or is re-run. */
async function* streamCodeReviewProgress({
  run,
  signal,
}: StreamCodeReviewProgressInput): AsyncGenerator<CodeReviewProgressStreamMessage> {
  const deadline = Date.now() + EVAL_RUN_PROGRESS_STREAM_MAX_MS;
  let lastSentView: string | null = null;

  while (!signal.aborted && Date.now() < deadline) {
    const snapshot = await loadEvalRunProgress({
      runId: run.runId,
      database: db,
    });
    if (
      snapshot.attempt !== run.attempt ||
      !IN_FLIGHT_STATUSES.includes(snapshot.status)
    ) {
      yield { event: CodeReviewProgressStreamEvent.Settled };
      return;
    }

    const progress = toCodeReviewProgressView(snapshot);
    const serializedView = JSON.stringify(progress);
    if (serializedView !== lastSentView) {
      lastSentView = serializedView;
      yield { event: CodeReviewProgressStreamEvent.Progress, progress };
    }

    await new Promise((resolve) =>
      setTimeout(resolve, EVAL_RUN_PROGRESS_POLL_MS),
    );
  }
}

// The frame's event name is read off the message, so the two cannot drift apart.
async function* toStreamFrames(
  messages: AsyncGenerator<CodeReviewProgressStreamMessage>,
): AsyncGenerator<
  EventStreamMessage<
    CodeReviewProgressStreamEvent,
    CodeReviewProgressStreamMessage
  >
> {
  for await (const message of messages) {
    yield { event: message.event, data: message };
  }
}

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

export const dynamic = "force-dynamic";

// A missing run, another workspace's and a non-manager's are the same 404, so an
// id cannot be used to probe for runs.
/** Stream a code-quality run's live progress to a manager of its workspace. */
export async function GET(
  request: Request,
  { params }: EvalRunProgressRouteContext,
): Promise<Response> {
  const user = await getUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { runId } = await params;
  const run = await findEvalRunForManager({
    runId,
    userId: user.id,
    database: db,
  }).catch(() => null);
  if (run === null || run.eval !== AssessmentEval.CodeQuality) {
    return new Response("Not found", { status: 404 });
  }

  return createEventStreamResponse({
    messages: toStreamFrames(
      streamCodeReviewProgress({ run, signal: request.signal }),
    ),
    signal: request.signal,
  });
}
