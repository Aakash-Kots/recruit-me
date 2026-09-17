import { eq } from "drizzle-orm";
import { ASSESSMENT_LEGACY_TIME_ZONE } from "@/lib/constants/assessments";
import { INNGEST_EVENT_ASSESSMENT_PROVISION } from "@/lib/constants/inngest-events";
import {
  AssessmentClockState,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { resolveAcceptedDueAt } from "@/lib/helpers/assessments/resolve-accepted-due-at";
import { resolveAssessmentClock } from "@/lib/helpers/assessments/resolve-assessment-clock";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import {
  AssessmentDeadlinePassedError,
  AssessmentGithubNotLinkedError,
  AssessmentInvalidTransitionError,
  AssessmentInvitationExpiredError,
  AssessmentNotFoundError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAccount } from "@/server/db/schema";
import { findBriefForOrganization } from "@/server/services/assessment-briefs/helpers";
import {
  lockAssessmentForCandidate,
  readAssessmentClock,
} from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AcceptAssessmentInput = {
  userId: string;
  assessmentId: string;
  /** Server receipt time of the request; the decision is judged at it. */
  requestedAt: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The GitHub check is a gate, not a side effect: without a login to invite there
// is nobody to provision the repository for, so the assessment stays invited and
// the candidate is sent to link first. The deadline is fixed at acceptance from
// the brief's window unless the company pinned an absolute date at issue.
/** Accept an invitation, then enqueue repository provisioning. */
export async function acceptAssessment({
  userId,
  assessmentId,
  requestedAt,
  database = db,
}: AcceptAssessmentInput): Promise<void> {
  await database.transaction(async (transaction) => {
    const locked = await lockAssessmentForCandidate({
      userId,
      assessmentId,
      database: transaction,
    });
    if (!locked) throw new AssessmentNotFoundError();
    if (locked.status !== AssessmentStatus.Invited) {
      throw new AssessmentInvalidTransitionError();
    }

    const { clock, invitation } = await readAssessmentClock({
      row: locked,
      now: requestedAt,
      database: transaction,
    });
    if (clock === AssessmentClockState.InvitationExpired) {
      throw new AssessmentInvitationExpiredError();
    }

    const [linked] = await transaction
      .select({ id: githubAccount.id })
      .from(githubAccount)
      .where(eq(githubAccount.candidateProfileId, locked.candidateProfileId))
      .limit(1);
    if (!linked) throw new AssessmentGithubNotLinkedError();

    const brief = await findBriefForOrganization({
      organizationId: locked.organizationId,
      briefId: locked.briefId,
      database: transaction,
    });
    if (!brief) throw new BriefNotFoundError();

    const dueAt = resolveAcceptedDueAt({
      pinnedDueAt: locked.dueAt,
      acceptedAt: requestedAt,
      deadlineDays: brief.deadlineDays,
      timeZone: invitation?.timeZone ?? ASSESSMENT_LEGACY_TIME_ZONE,
    });

    // Only a legacy pinned date can already be past here: a new pinned date is
    // never earlier than the invitation expiry checked above.
    if (
      resolveAssessmentClock({
        assessment: { status: AssessmentStatus.Accepted, dueAt },
        invitation: null,
        now: requestedAt,
      }) === AssessmentClockState.DeadlinePassed
    ) {
      throw new AssessmentDeadlinePassedError();
    }

    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Accepted,
      expectedFrom: AssessmentStatus.Invited,
      dueAt,
      disclosureVersion: resolveEnvironmentDisclosureVersion(
        toAssessmentEnvironment(locked.environment),
      ),
      milestoneAt: requestedAt,
      database: transaction,
    });
  });

  // Sent after the row is committed so a replay of the run never races the write
  // it depends on. The id dedupes a double-accept into one provisioning run.
  await inngest.send({
    id: `assessment-provision-${assessmentId}`,
    name: INNGEST_EVENT_ASSESSMENT_PROVISION,
    data: { assessmentId },
  });
}
