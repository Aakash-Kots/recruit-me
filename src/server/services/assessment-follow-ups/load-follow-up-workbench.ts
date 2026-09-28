import { asc, eq } from "drizzle-orm";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { FollowUpQuestionState } from "@/lib/enums/assessment-follow-ups";
import { AssessmentFollowUpNotFoundError } from "@/lib/errors/assessment-follow-ups";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type {
  FollowUpQuestionView,
  FollowUpWorkbenchView,
} from "@/lib/types/assessment-follow-ups";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentFollowUpAnswer,
  assessmentInvitation,
  organization,
  roleAssessment,
} from "@/server/db/schema";
import {
  findFollowUpByAssessmentId,
  toAssessmentFollowUpSummary,
} from "@/server/services/assessment-follow-ups/helpers";
import { findAssessmentForCandidate } from "@/server/services/assessments/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadFollowUpWorkbenchInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A prompt leaves the server only once its answer marker exists, so none is
// readable before the take starts and none ahead of the question being answered.
/** What the candidate follow-up workbench renders, with only reached prompts. */
export async function loadFollowUpWorkbench({
  userId,
  assessmentId,
  database = dbRead,
}: LoadFollowUpWorkbenchInput): Promise<FollowUpWorkbenchView> {
  const row = await findAssessmentForCandidate({
    userId,
    assessmentId,
    database,
  });
  if (!row) throw new AssessmentNotFoundError();

  const followUp = await findFollowUpByAssessmentId({ assessmentId, database });
  if (!followUp) throw new AssessmentFollowUpNotFoundError();

  const [brief] = await database
    .select({ title: roleAssessment.title })
    .from(roleAssessment)
    .where(eq(roleAssessment.id, row.roleAssessmentId))
    .limit(1);

  const [workspace] = await database
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, row.organizationId))
    .limit(1);

  const [invitation] = await database
    .select({ timeZone: assessmentInvitation.timeZone })
    .from(assessmentInvitation)
    .where(eq(assessmentInvitation.assessmentId, assessmentId))
    .limit(1);

  const markers = await database
    .select()
    .from(assessmentFollowUpAnswer)
    .where(eq(assessmentFollowUpAnswer.followUpId, followUp.id))
    .orderBy(asc(assessmentFollowUpAnswer.startedAt));
  const markersByQuestionId = new Map(
    markers.map((marker) => [marker.questionId, marker]),
  );

  const snapshot = row.followUpQuestions ?? [];
  const questions = snapshot.map((question): FollowUpQuestionView => {
    const marker = markersByQuestionId.get(question.id);
    return marker === undefined
      ? {
          state: FollowUpQuestionState.Upcoming,
          id: question.id,
          suggestedMinutes: question.suggestedMinutes,
        }
      : {
          state: FollowUpQuestionState.Reached,
          id: question.id,
          prompt: question.prompt,
          suggestedMinutes: question.suggestedMinutes,
          startedAt: marker.startedAt,
          endedAt: marker.endedAt,
        };
  });

  return {
    assessmentId,
    workspaceName: workspace?.name ?? "",
    briefTitle: brief?.title ?? "",
    displayTimeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
    followUp: toAssessmentFollowUpSummary({ followUp, questions: snapshot }),
    questions,
    currentQuestionId:
      markers.find((marker) => marker.endedAt === null)?.questionId ?? null,
    serverNow: new Date(),
  };
}
