import { eq } from "drizzle-orm";
import { INNGEST_EVENT_ASSESSMENT_PROVISION } from "@/lib/constants/inngest-events";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import {
  AssessmentGithubNotLinkedError,
  AssessmentInvalidTransitionError,
  AssessmentNotFoundError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { githubAccount } from "@/server/db/schema";
import { findBriefForOrganization } from "@/server/services/assessment-briefs/helpers";
import { lockAssessmentForCandidate } from "@/server/services/assessments/helpers";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import { inngest } from "@/server/inngest";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AcceptAssessmentInput = {
  userId: string;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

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

    const dueAt =
      locked.dueAt ??
      new Date(Date.now() + brief.deadlineDays * MILLISECONDS_PER_DAY);

    await transitionAssessment({
      assessmentId,
      to: AssessmentStatus.Accepted,
      expectedFrom: AssessmentStatus.Invited,
      dueAt,
      disclosureVersion: resolveEnvironmentDisclosureVersion(
        toAssessmentEnvironment(locked.environment),
      ),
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
