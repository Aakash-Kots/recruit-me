import { addMinutes, isBefore, min } from "date-fns";
import { asc, eq } from "drizzle-orm";
import {
  FOLLOW_UP_DIFF_MAX_RENDERED_LINES,
  FOLLOW_UP_EDITS_CAPTURE_GRACE_MINUTES,
  OPEN_FOLLOW_UP_STATUSES,
} from "@/lib/constants/assessment-follow-ups";
import { FollowUpEditsState } from "@/lib/enums/assessment-follow-ups";
import { AssessmentFollowUpNotFoundError } from "@/lib/errors/assessment-follow-ups";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { StorageObjectNotFoundError } from "@/lib/errors/storage";
import { buildFollowUpChapters } from "@/lib/helpers/assessment-follow-ups/build-follow-up-chapters";
import { parseFollowUpPatch } from "@/lib/helpers/assessment-follow-ups/parse-follow-up-patch";
import { resolveFollowUpClosedAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-closed-at";
import { sumFollowUpSuggestedMinutes } from "@/lib/helpers/assessment-follow-ups/summarize-pinned-follow-up";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import type {
  FollowUpEditsView,
  FollowUpReview,
} from "@/lib/types/assessment-follow-ups";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUpAnswer } from "@/server/db/schema";
import type { AssessmentFollowUp } from "@/server/db/types";
import { findFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";
import { downloadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadFollowUpReviewInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  now: Date;
  database?: DbOrTransaction;
};

type ReadFollowUpEditsInput = {
  followUp: AssessmentFollowUp;
  closedAt: Date;
  now: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The close workflow saves the edits after the follow-up closes, so a missing key
// reads as on its way until the grace passes, and as lost after.
async function readFollowUpEdits({
  followUp,
  closedAt,
  now,
}: ReadFollowUpEditsInput): Promise<FollowUpEditsView> {
  if (followUp.finalDiffStorageKey === null) {
    const isOpen = OPEN_FOLLOW_UP_STATUSES.includes(
      toAssessmentFollowUpStatus(followUp.status),
    );
    const isStillSaving =
      isOpen ||
      isBefore(now, addMinutes(closedAt, FOLLOW_UP_EDITS_CAPTURE_GRACE_MINUTES));
    return {
      state: isStillSaving
        ? FollowUpEditsState.Pending
        : FollowUpEditsState.Missing,
    };
  }

  try {
    const bytes = await downloadObject(followUp.finalDiffStorageKey);
    return {
      state: FollowUpEditsState.Captured,
      ...parseFollowUpPatch({
        patch: new TextDecoder().decode(bytes),
        maxRenderedLines: FOLLOW_UP_DIFF_MAX_RENDERED_LINES,
      }),
    };
  } catch (error) {
    if (error instanceof StorageObjectNotFoundError) {
      return { state: FollowUpEditsState.Missing };
    }
    throw error;
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Unlike the candidate workbench, every prompt is read, reached or not: the
// company wrote them, and an unreached one is part of the answer.
/** A follow-up's question chapters and saved edits, as a workspace member reviews them. */
export async function loadFollowUpReview({
  organizationId,
  actorUserId,
  assessmentId,
  now,
  database = dbRead,
}: LoadFollowUpReviewInput): Promise<FollowUpReview> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const followUp = await findFollowUpByAssessmentId({ assessmentId, database });
  if (!followUp) throw new AssessmentFollowUpNotFoundError();

  const markers = await database
    .select({
      questionId: assessmentFollowUpAnswer.questionId,
      startedAt: assessmentFollowUpAnswer.startedAt,
      endedAt: assessmentFollowUpAnswer.endedAt,
    })
    .from(assessmentFollowUpAnswer)
    .where(eq(assessmentFollowUpAnswer.followUpId, followUp.id))
    .orderBy(asc(assessmentFollowUpAnswer.startedAt));

  const questions = row.followUpQuestions ?? [];
  const closedAt = resolveFollowUpClosedAt({
    dueAt: followUp.dueAt,
    startedAt: followUp.startedAt,
    completedAt: followUp.completedAt,
    totalSuggestedMinutes: sumFollowUpSuggestedMinutes(questions),
  });

  return {
    chapters: buildFollowUpChapters({
      questions,
      markers,
      closedAt: min([closedAt, now]),
    }),
    edits: await readFollowUpEdits({ followUp, closedAt, now }),
  };
}
