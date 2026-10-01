import { ASSESSMENT_COLLECTED_STATUSES } from "@/lib/constants/assessments";
import {
  AssessmentCollectionReason,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { SimulationCallEndReason } from "@/lib/enums/simulations";
import {
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import { toAssessmentCollectionReason } from "@/lib/helpers/assessments/to-assessment-collection-reason";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { SubmittedAssessment } from "@/lib/types/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import type { Assessment } from "@/server/db/types";
import {
  buildRecordingFinalizeEvent,
  findAssessmentById,
} from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { endSimulationConversations } from "@/server/services/simulations/end-simulation-conversations";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CollectSimulationAssessmentInput = {
  assessmentId: string;
  found: Assessment;
  reason: AssessmentCollectionReason;
  database: DbOrTransaction;
};

type SettleLostSimulationCollectionInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The re-send covers a winner whose own send never landed, such as a deadline
// job retrying after its update committed.
/** Resolve a collect that found the simulation already moved, returning the winner's result. */
async function settleLostSimulationCollection({
  assessmentId,
  database,
}: SettleLostSimulationCollectionInput): Promise<SubmittedAssessment> {
  const current = await findAssessmentById({ assessmentId, database });
  if (!current) throw new AssessmentNotFoundError();
  if (
    !ASSESSMENT_COLLECTED_STATUSES.includes(
      toAssessmentStatus(current.status),
    ) ||
    current.submittedAt === null
  ) {
    throw new AssessmentInvalidTransitionError();
  }

  if (current.screenRecordingRequired) {
    await inngest.send(
      buildRecordingFinalizeEvent({
        assessmentId,
        submittedAt: current.submittedAt,
      }),
    );
  }

  return {
    submittedAt: current.submittedAt,
    submissionHeadSha: null,
    collectionReason: toAssessmentCollectionReason(current.collectionReason),
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A simulation has no repository to read a head from, so collecting it is the
// guarded move, ending any call still live, and the recording's finalize. A
// submit racing the deadline job settles on whoever moved first.
/** Collect an in-progress job simulation: move it to submitted with the reason it ended. */
export async function collectSimulationAssessment({
  assessmentId,
  found,
  reason,
  database,
}: CollectSimulationAssessmentInput): Promise<SubmittedAssessment> {
  const submittedAt = new Date();
  try {
    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Submitted,
      expectedFrom: AssessmentStatus.InProgress,
      collectionReason: reason,
      milestoneAt: submittedAt,
      database,
    });
  } catch (error) {
    if (!(error instanceof AssessmentInvalidTransitionError)) throw error;
    return settleLostSimulationCollection({ assessmentId, database });
  }

  // The relay ends its own row before it collects, so a call still live here
  // was cut off by the deadline or abandoned by a candidate who finished anyway.
  await endSimulationConversations({
    assessmentId,
    reason:
      reason === AssessmentCollectionReason.TimeExpired
        ? SimulationCallEndReason.TimeExpired
        : SimulationCallEndReason.ConnectionLost,
    endedAt: submittedAt,
    database,
  });

  if (found.screenRecordingRequired) {
    await inngest.send(
      buildRecordingFinalizeEvent({ assessmentId, submittedAt }),
    );
  }

  return { submittedAt, submissionHeadSha: null, collectionReason: reason };
}
