import { and, eq, isNull } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AssessmentBriefStatus,
  AssessmentInvitationResolution,
} from "@/lib/enums/assessments";
import { RoleStatus } from "@/lib/enums/roles";
import { LeadNotFoundError } from "@/lib/errors/leads";
import {
  AssessmentAlreadyOpenError,
  AssessmentRecipientNotFoundError,
  BriefNotActiveError,
  BriefNotFoundError,
  BriefNotOnRoleError,
} from "@/lib/errors/assessments";
import {
  RoleClosedError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import { assertTimedBriefIssuable } from "@/lib/helpers/assessments/assert-timed-brief-issuable";
import { normalizeEmailAddress } from "@/lib/helpers/auth/normalize-email-address";
import { resolveInvitationDeadlines } from "@/lib/helpers/assessments/resolve-invitation-deadlines";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentBrief,
  assessmentInvitation,
  candidateProfile,
  roleAssessment,
  user,
} from "@/server/db/schema";
import { lockBriefForOrganization } from "@/server/services/assessment-briefs/helpers";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { isUniqueViolation } from "@/server/services/organizations/helpers";
import { findRoleForOrganization } from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IssueAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  leadId: string;
  briefId: string;
  /** An absolute deadline chosen at issue; null lets acceptance derive it. */
  dueAt: Date | null;
  /** When the invitation stops being acceptable, before rounding to the hour. */
  invitationExpiresAt: Date;
  /** The sender's IANA zone, which every deadline is rounded in. */
  timeZone: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The brief version and the role assessment's settings are pinned here, so the
// attempt records what this candidate was asked to build and how. Stamping the
// brief's firstIssuedAt on the first issue makes later edits bump the version.
/** Send one of the lead's role's assessments to the lead, creating an invited attempt. */
export async function issueAssessment({
  organizationId,
  actorUserId,
  leadId,
  briefId,
  dueAt,
  invitationExpiresAt,
  timeZone,
  database = db,
}: IssueAssessmentInput): Promise<AssessmentSummary> {
  await assertOrganizationRole({
    organizationId,
    userId: actorUserId,
    allowedRoles: ORGANIZATION_MANAGER_ROLES,
    database,
  });

  const now = new Date();
  const deadlines = resolveInvitationDeadlines({
    requestedExpiresAt: invitationExpiresAt,
    requestedDueAt: dueAt,
    timeZone,
    now,
  });

  // Postgres aborts the transaction on a unique violation, so it is translated
  // out here. Only the open-brief index can raise one: the invitation row is new.
  try {
    return await database.transaction(async (transaction) => {
      const leadRow = await findLeadForOrganization({
        organizationId,
        leadId,
        database: transaction,
      });
      if (!leadRow) throw new LeadNotFoundError();

      const roleRow = await findRoleForOrganization({
        organizationId,
        roleId: leadRow.roleId,
        database: transaction,
      });
      if (!roleRow) throw new RoleNotFoundError();
      if (roleRow.status !== RoleStatus.Open) {
        throw new RoleClosedError();
      }

      // Shared, so a settings save or a removal waits for this send to land
      // rather than changing what it pins halfway through.
      const [hosted] = await transaction
        .select()
        .from(roleAssessment)
        .where(
          and(
            eq(roleAssessment.roleId, roleRow.id),
            eq(roleAssessment.briefId, briefId),
            isNull(roleAssessment.archivedAt),
          ),
        )
        .limit(1)
        .for("share");
      if (!hosted) throw new BriefNotOnRoleError();

      const brief = await lockBriefForOrganization({
        organizationId,
        briefId,
        database: transaction,
      });
      if (!brief) throw new BriefNotFoundError();
      if (brief.status !== AssessmentBriefStatus.Active) {
        throw new BriefNotActiveError("Only an active brief can be issued");
      }

      const format = toAssessmentFormat(hosted.format);
      assertTimedBriefIssuable({ format, hasDueAt: deadlines.dueAt !== null });

      if (brief.firstIssuedAt === null) {
        await transaction
          .update(assessmentBrief)
          .set({ firstIssuedAt: new Date() })
          .where(eq(assessmentBrief.id, briefId));
      }

      const [recipient] = await transaction
        .select({ email: user.email })
        .from(candidateProfile)
        .innerJoin(user, eq(user.id, candidateProfile.userId))
        .where(eq(candidateProfile.id, leadRow.candidateProfileId))
        .limit(1);
      if (!recipient) throw new AssessmentRecipientNotFoundError();

      const [created] = await transaction
        .insert(assessment)
        .values({
          organizationId,
          leadId,
          candidateProfileId: leadRow.candidateProfileId,
          briefId,
          briefVersion: brief.version,
          roleAssessmentId: hosted.id,
          environment: hosted.environment,
          format,
          timeLimitMinutes: hosted.timeLimitMinutes,
          startWindowHours: hosted.startWindowHours,
          evals: hosted.enabledEvals,
          dueAt: deadlines.dueAt,
          issuedByUserId: actorUserId,
        })
        .returning();
      if (!created) throw new BriefNotFoundError();

      await transaction.insert(assessmentInvitation).values({
        assessmentId: created.id,
        organizationId,
        recipientEmail: normalizeEmailAddress(recipient.email),
        resolution: AssessmentInvitationResolution.Lead,
        timeZone,
        expiresAt: deadlines.expiresAt,
      });

      const [summary] = await readAssessmentSummaries({
        rows: [created],
        database: transaction,
      });
      if (!summary) throw new BriefNotFoundError();
      return summary;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AssessmentAlreadyOpenError();
    throw error;
  }
}
