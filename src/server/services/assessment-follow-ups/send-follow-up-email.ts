import { eq } from "drizzle-orm";
import { env } from "@/env";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import {
  AssessmentFollowUpEmailOutcome,
  AssessmentFollowUpStatus,
} from "@/lib/enums/assessment-follow-ups";
import { AssessmentFollowUpNotFoundError } from "@/lib/errors/assessment-follow-ups";
import { AssessmentRecipientNotFoundError } from "@/lib/errors/assessments";
import { sumFollowUpSuggestedMinutes } from "@/lib/helpers/assessment-follow-ups/summarize-pinned-follow-up";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { buildCandidateAssessmentRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import type { FollowUpEmailTemplateKind } from "@/lib/types/email";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentInvitation,
  candidateProfile,
  organization,
  roleAssessment,
  user,
} from "@/server/db/schema";
import { findFollowUpByAssessmentId } from "@/server/services/assessment-follow-ups/helpers";
import { findAssessmentById } from "@/server/services/assessments/helpers";
import { sendEmail } from "@/server/services/email/send-email";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SendFollowUpEmailInput = {
  assessmentId: string;
  kind: FollowUpEmailTemplateKind;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Sent only while the follow-up is pending: a candidate who began, or whose
// follow-up the workspace closed, has nothing left to be nudged towards.
/** Email a candidate that their follow-up is open, or remind them it still is. */
export async function sendFollowUpEmail({
  assessmentId,
  kind,
  database = db,
}: SendFollowUpEmailInput): Promise<AssessmentFollowUpEmailOutcome> {
  const found = await findAssessmentById({ assessmentId, database });
  const followUp = await findFollowUpByAssessmentId({ assessmentId, database });
  if (!found || !followUp) throw new AssessmentFollowUpNotFoundError();
  if (
    toAssessmentFollowUpStatus(followUp.status) !==
    AssessmentFollowUpStatus.Pending
  ) {
    return AssessmentFollowUpEmailOutcome.NotPending;
  }

  const [recipient] = await database
    .select({ email: user.email })
    .from(candidateProfile)
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .where(eq(candidateProfile.id, found.candidateProfileId))
    .limit(1);
  if (!recipient) throw new AssessmentRecipientNotFoundError();

  const [workspace] = await database
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, found.organizationId))
    .limit(1);

  const [hosted] = await database
    .select({ title: roleAssessment.title })
    .from(roleAssessment)
    .where(eq(roleAssessment.id, found.roleAssessmentId))
    .limit(1);

  const [invitation] = await database
    .select({ timeZone: assessmentInvitation.timeZone })
    .from(assessmentInvitation)
    .where(eq(assessmentInvitation.assessmentId, assessmentId))
    .limit(1);

  const questions = found.followUpQuestions ?? [];
  await sendEmail({
    to: recipient.email,
    template: {
      kind,
      props: {
        workspaceName: workspace?.name ?? "",
        briefTitle: hosted?.title ?? "",
        questionCount: questions.length,
        totalSuggestedMinutes: sumFollowUpSuggestedMinutes(questions),
        dueAtLabel: formatDateTime({
          value: followUp.dueAt,
          timeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
        }),
        followUpUrl: `${env.FRONTEND_URL}${buildCandidateAssessmentRoute({ assessmentId })}`,
      },
    },
  });
  return AssessmentFollowUpEmailOutcome.Sent;
}
