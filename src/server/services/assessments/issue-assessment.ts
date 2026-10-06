import { eq } from "drizzle-orm";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  AssessmentFormat,
  AssessmentInvitationResolution,
  AssessmentKind,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import {
  ASSESSMENT_KIND_POLICIES,
  SIMULATION_KIND_ENABLED,
} from "@/lib/constants/assessment-kinds";
import { RoleStatus } from "@/lib/enums/roles";
import { RoleCandidateNotFoundError } from "@/lib/errors/role-candidates";
import {
  AssessmentAlreadyOpenError,
  AssessmentKindMismatchError,
  AssessmentRecipientNotFoundError,
  RoleAssessmentNotActiveError,
  RoleAssessmentNotOnRoleError,
  SimulationUnavailableError,
} from "@/lib/errors/assessments";
import {
  RoleAssessmentNotFoundError,
  RoleClosedError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { assertTimedBriefIssuable } from "@/lib/helpers/assessments/assert-timed-brief-issuable";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { normalizeEmailAddress } from "@/lib/helpers/auth/normalize-email-address";
import { resolveInvitationDeadlines } from "@/lib/helpers/assessments/resolve-invitation-deadlines";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import { toAssessmentKindFields } from "@/lib/helpers/assessments/to-assessment-kind-fields";
import { toCodeTaskType } from "@/lib/helpers/assessments/to-code-task-type";
import { toPinnedCodeTaskReference } from "@/lib/helpers/assessments/to-pinned-code-task-reference";
import { toPinnedFollowUp } from "@/lib/helpers/assessments/to-pinned-follow-up";
import { toPinnedSuccessCriteria } from "@/lib/helpers/assessments/to-pinned-success-criteria";
import { assertSimulationExercisesIssuable } from "@/lib/helpers/simulations/assert-simulation-exercises-issuable";
import type { AssessmentSummary } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentInvitation,
  candidateProfile,
  roleAssessment,
  user,
} from "@/server/db/schema";
import type { Assessment, RoleAssessment } from "@/server/db/types";
import { readAssessmentSummaries } from "@/server/services/assessments/helpers";
import { findRoleCandidateForOrganization } from "@/server/services/role-candidates/helpers";
import { assertOrganizationRole } from "@/server/services/organizations/assert-organization-role";
import { isUniqueViolation } from "@/server/services/organizations/helpers";
import {
  findRoleForOrganization,
  lockRoleAssessmentForOrganization,
  toRoleAssessmentFollowUp,
} from "@/server/services/roles/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IssueAssessmentInput = {
  organizationId: string;
  actorUserId: string;
  roleCandidateId: string;
  roleAssessmentId: string;
  /** An absolute deadline chosen at issue; null lets acceptance derive it. */
  dueAt: Date | null;
  /** When the invitation stops being acceptable, before rounding to the hour. */
  invitationExpiresAt: Date;
  /** The sender's IANA zone, which every deadline is rounded in. */
  timeZone: string;
  database?: DbOrTransaction;
};

/** What pinning an attempt's kind-dependent columns reads. */
type PinAttemptColumnsInput = {
  hosted: RoleAssessment;
  /** Whether the sender pinned an absolute due date. */
  hasDueAt: boolean;
};

/** The columns an attempt pins from its role assessment that differ by kind. */
type PinnedAttemptColumns = Pick<
  Assessment,
  | "kind"
  | "environment"
  | "format"
  | "screenRecordingRequired"
  | "evals"
  | "aiKeyProviders"
  | "aiBudgetUsd"
  | "exercises"
  | "followUpQuestions"
  | "followUpWindowHours"
  | "successCriteria"
  | "codeTaskType"
  | "codeTaskReference"
>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A simulation is always timed and never screen recorded, and has no repository
// for a follow-up or an AI key to act on, so it pins its exercises instead.
// Each exercise gets a fresh id per attempt, as follow-up questions do.
function pinAttemptColumns({
  hosted,
  hasDueAt,
}: PinAttemptColumnsInput): PinnedAttemptColumns {
  const kindFields = toAssessmentKindFields(hosted);
  const format = toAssessmentFormat(hosted.format);
  assertTimedBriefIssuable({ format, hasDueAt });
  const kindEvals = ASSESSMENT_KIND_POLICIES[kindFields.kind].evals;

  switch (kindFields.kind) {
    case AssessmentKind.Code: {
      return {
        ...kindFields,
        format,
        // Only a timed assessment is ever recorded.
        screenRecordingRequired: format === AssessmentFormat.Timed,
        evals: toAssessmentEvals(hosted.enabledEvals).filter((evalKey) =>
          kindEvals.includes(evalKey),
        ),
        aiKeyProviders: hosted.aiKeyProviders,
        aiBudgetUsd: hosted.aiBudgetUsd,
        exercises: null,
        ...toPinnedFollowUp(toRoleAssessmentFollowUp(hosted)),
        successCriteria: toPinnedSuccessCriteria(hosted.successCriteria),
        // Resolved, so the reviewer never has to guess what a null meant.
        codeTaskType: resolveCodeTaskType(toCodeTaskType(hosted.codeTaskType)),
        codeTaskReference: toPinnedCodeTaskReference(hosted.codeTaskReference),
      };
    }
    case AssessmentKind.Simulation: {
      if (!SIMULATION_KIND_ENABLED) throw new SimulationUnavailableError();
      if (hosted.exercises === null || hosted.timeLimitMinutes === null) {
        throw new AssessmentKindMismatchError(
          "A job simulation must carry its exercises and a time limit",
        );
      }
      assertSimulationExercisesIssuable({
        exercises: hosted.exercises,
        timeLimitMinutes: hosted.timeLimitMinutes,
      });
      // Every simulation records its screen and camera from Start, so a reviewer
      // sees what the candidate saw and who was speaking; no model watches it.
      return {
        ...kindFields,
        format,
        screenRecordingRequired: true,
        evals: toAssessmentEvals(hosted.enabledEvals).filter((evalKey) =>
          kindEvals.includes(evalKey),
        ),
        aiKeyProviders: [],
        aiBudgetUsd: null,
        exercises: hosted.exercises.map((exercise) => ({
          ...exercise,
          id: crypto.randomUUID(),
        })),
        followUpQuestions: null,
        followUpWindowHours: null,
        successCriteria: null,
        codeTaskType: null,
        codeTaskReference: null,
      };
    }
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The role assessment's version and settings are pinned here, so the attempt
// records what this candidate was asked to build and how. Stamping its
// firstIssuedAt on the first issue makes later content edits bump the version.
/** Send one of the role candidate's role's assessments to the role candidate, creating an invited attempt. */
export async function issueAssessment({
  organizationId,
  actorUserId,
  roleCandidateId,
  roleAssessmentId,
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
  // out here. Only the open-attempt index can raise one: the invitation row is new.
  try {
    return await database.transaction(async (transaction) => {
      const roleCandidateRow = await findRoleCandidateForOrganization({
        organizationId,
        roleCandidateId,
        database: transaction,
      });
      if (!roleCandidateRow) throw new RoleCandidateNotFoundError();

      const roleRow = await findRoleForOrganization({
        organizationId,
        roleId: roleCandidateRow.roleId,
        database: transaction,
      });
      if (!roleRow) throw new RoleNotFoundError();
      if (roleRow.status !== RoleStatus.Open) {
        throw new RoleClosedError();
      }

      // Locked, so a content save, a settings save or a removal waits for this
      // send to land rather than changing what it pins halfway through.
      const hosted = await lockRoleAssessmentForOrganization({
        organizationId,
        roleAssessmentId,
        database: transaction,
      });
      if (!hosted) throw new RoleAssessmentNotFoundError();
      if (hosted.roleId !== roleRow.id)
        throw new RoleAssessmentNotOnRoleError();
      if (hosted.status !== RoleAssessmentStatus.Active) {
        throw new RoleAssessmentNotActiveError(
          "Only an active assessment can be sent",
        );
      }

      const pinned = pinAttemptColumns({
        hosted,
        hasDueAt: deadlines.dueAt !== null,
      });

      if (hosted.firstIssuedAt === null) {
        await transaction
          .update(roleAssessment)
          .set({ firstIssuedAt: new Date() })
          .where(eq(roleAssessment.id, roleAssessmentId));
      }

      const [recipient] = await transaction
        .select({ email: user.email })
        .from(candidateProfile)
        .innerJoin(user, eq(user.id, candidateProfile.userId))
        .where(eq(candidateProfile.id, roleCandidateRow.candidateProfileId))
        .limit(1);
      if (!recipient) throw new AssessmentRecipientNotFoundError();

      const [created] = await transaction
        .insert(assessment)
        .values({
          organizationId,
          roleCandidateId,
          candidateProfileId: roleCandidateRow.candidateProfileId,
          roleAssessmentId: hosted.id,
          roleAssessmentVersion: hosted.version,
          ...pinned,
          timeLimitMinutes: hosted.timeLimitMinutes,
          startWindowHours: hosted.startWindowHours,
          dueAt: deadlines.dueAt,
          issuedByUserId: actorUserId,
        })
        .returning();
      if (!created) throw new RoleAssessmentNotFoundError();

      await transaction.insert(assessmentInvitation).values({
        assessmentId: created.id,
        organizationId,
        recipientEmail: normalizeEmailAddress(recipient.email),
        resolution: AssessmentInvitationResolution.RoleCandidate,
        timeZone,
        expiresAt: deadlines.expiresAt,
      });

      const [summary] = await readAssessmentSummaries({
        rows: [created],
        database: transaction,
      });
      if (!summary) throw new RoleAssessmentNotFoundError();
      return summary;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new AssessmentAlreadyOpenError();
    throw error;
  }
}
