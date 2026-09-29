import {
  ASSESSMENT_PROVISIONING_POLL_MS,
  ASSESSMENT_PROVISIONING_STATUS_CHECK_MS,
  ASSESSMENT_PROVISIONING_STREAM_MAX_MS,
} from "@/lib/constants/assessments";
import {
  AssessmentProvisioningOutcome,
  AssessmentProvisioningStreamEvent,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import type { AssessmentProvisioningStreamMessage } from "@/lib/schemas";
import type { EventStreamMessage } from "@/lib/types/event-stream";
import { getUser } from "@/server/auth";
import { readAssessmentProvisioningProgress } from "@/server/cache/assessment-provisioning-progress";
import { db } from "@/server/db/client";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { createEventStreamResponse } from "@/server/streaming/create-event-stream-response";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProvisioningRouteContext = {
  params: Promise<{ assessmentId: string }>;
};

type StreamProvisioningProgressInput = {
  userId: string;
  assessmentId: string;
  signal: AbortSignal;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Polls Redis rather than subscribing: the workflow writes a handful of times
// per run, and a poll needs no dedicated connection per open tab.
/** Report each step of a provisioning run as it starts, until the assessment leaves setup. */
async function* streamProvisioningProgress({
  userId,
  assessmentId,
  signal,
}: StreamProvisioningProgressInput): AsyncGenerator<AssessmentProvisioningStreamMessage> {
  const deadline = Date.now() + ASSESSMENT_PROVISIONING_STREAM_MAX_MS;
  let lastSentProgress: string | null = null;
  let nextStatusCheckAt = 0;

  while (!signal.aborted && Date.now() < deadline) {
    const progress = await readAssessmentProvisioningProgress(assessmentId);
    const serializedProgress = JSON.stringify(progress);
    if (progress !== null && serializedProgress !== lastSentProgress) {
      lastSentProgress = serializedProgress;
      yield { event: AssessmentProvisioningStreamEvent.Progress, progress };
      if (progress.outcome !== AssessmentProvisioningOutcome.Running) {
        yield { event: AssessmentProvisioningStreamEvent.Settled };
        return;
      }
    }

    // The row is the truth; Redis progress is best-effort and may never arrive.
    if (Date.now() >= nextStatusCheckAt) {
      nextStatusCheckAt = Date.now() + ASSESSMENT_PROVISIONING_STATUS_CHECK_MS;
      const row = await findAssessmentForCandidate({
        userId,
        assessmentId,
        database: db,
      });
      if (
        row === null ||
        row.status !== AssessmentStatus.Accepted ||
        row.provisioningError !== null
      ) {
        yield { event: AssessmentProvisioningStreamEvent.Settled };
        return;
      }
    }

    await new Promise((resolve) =>
      setTimeout(resolve, ASSESSMENT_PROVISIONING_POLL_MS),
    );
  }
}

// The frame's event name is read off the message, so the two cannot drift apart.
async function* toStreamFrames(
  messages: AsyncGenerator<AssessmentProvisioningStreamMessage>,
): AsyncGenerator<
  EventStreamMessage<
    AssessmentProvisioningStreamEvent,
    AssessmentProvisioningStreamMessage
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

// Another candidate's assessment and a missing one are the same 404, so an id
// cannot be used to probe for other people's work.
/** Stream an accepted assessment's repository setup, step by step, to its candidate. */
export async function GET(
  request: Request,
  { params }: ProvisioningRouteContext,
): Promise<Response> {
  const user = await getUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { assessmentId } = await params;
  const row = await findAssessmentForCandidate({
    userId: user.id,
    assessmentId,
    database: db,
  });
  if (!row) {
    return new Response("Not found", { status: 404 });
  }

  return createEventStreamResponse({
    messages: toStreamFrames(
      streamProvisioningProgress({
        userId: user.id,
        assessmentId,
        signal: request.signal,
      }),
    ),
    signal: request.signal,
  });
}
