import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import { dequal } from "dequal";
import { and, eq, gt } from "drizzle-orm";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ASSESSMENT_STATUS_LABELS,
} from "@/lib/constants/assessments";
import { ROLE_CANDIDATE_STATUS_LABELS } from "@/lib/constants/role-candidates";
import {
  CopilotActionDecision,
  CopilotActionKind,
  CopilotActionStatus,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import {
  RoleAssessmentCreateIntent,
  RoleAssessmentStatus,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { RoleCandidateSource } from "@/lib/enums/role-candidates";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { AppError } from "@/lib/errors/common";
import {
  CopilotActionNotFoundError,
  CopilotActionStaleError,
  CopilotReadOnlyError,
} from "@/lib/errors/copilot";
import { RoleCandidateNotFoundError } from "@/lib/errors/role-candidates";
import {
  RoleAssessmentNotFoundError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import { toRoleAssessmentStatus } from "@/lib/helpers/assessments/to-role-assessment-status";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { describeRoleAssessmentChanges } from "@/lib/helpers/copilot/describe-role-assessment-changes";
import { toRoleCandidateStatus } from "@/lib/helpers/role-candidates/to-role-candidate-status";
import { toRoleCategory } from "@/lib/helpers/roles/to-role-category";
import { toRoleStatus } from "@/lib/helpers/roles/to-role-status";
import type {
  CopilotActionInput,
  CopilotActionOutcome,
  CopilotActionPreview,
  CopilotActionView,
} from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { copilotAction } from "@/server/db/schema";
import type { Assessment, Role, RoleAssessment } from "@/server/db/types";
import { cancelAssessment } from "@/server/services/assessments/cancel-assessment";
import { completeAssessment } from "@/server/services/assessments/complete-assessment";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import {
  resolveCopilotThreadAccess,
  toCopilotActionView,
} from "@/server/services/copilot/helpers";
import { addRoleCandidateNote } from "@/server/services/role-candidates/add-role-candidate-note";
import { createRoleCandidate } from "@/server/services/role-candidates/create-role-candidate";
import { findRoleCandidateForOrganization } from "@/server/services/role-candidates/helpers";
import { setRoleCandidateStatus } from "@/server/services/role-candidates/set-role-candidate-status";
import { addRoleAssessment } from "@/server/services/roles/add-role-assessment";
import { createRole } from "@/server/services/roles/create-role";
import {
  findRoleAssessmentForOrganization,
  findRoleForOrganization,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";
import { removeRoleAssessment } from "@/server/services/roles/remove-role-assessment";
import { setRoleAssessmentStatus } from "@/server/services/roles/set-role-assessment-status";
import { updateRole } from "@/server/services/roles/update-role";
import { updateRoleAssessment } from "@/server/services/roles/update-role-assessment";
import { updateRoleAssessmentContent } from "@/server/services/roles/update-role-assessment-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DecideCopilotActionInput = {
  organizationId: string;
  threadId: string;
  actorUserId: string;
  actionId: string;
  decision: CopilotActionDecision;
  /** The decider's IANA zone, which an assessment's deadlines are resolved in. */
  timeZone: string;
  database?: DbOrTransaction;
};

type ExecuteCopilotActionInput = {
  organizationId: string;
  actorUserId: string;
  input: CopilotActionInput;
  preview: CopilotActionPreview;
  timeZone: string;
  now: Date;
  database: DbOrTransaction;
};

type ReadCopilotActionInput = {
  organizationId: string;
  threadId: string;
  actionId: string;
  database: DbOrTransaction;
};

type AssertRoleCandidateUnchangedInput = {
  organizationId: string;
  roleCandidateId: string;
  preview: CopilotActionPreview;
  database: DbOrTransaction;
};

type AssertRoleUnchangedInput = {
  organizationId: string;
  roleId: string;
  preview: CopilotActionPreview;
  database: DbOrTransaction;
};

type AssertRoleAssessmentUnchangedInput = {
  organizationId: string;
  roleAssessmentId: string;
  preview: CopilotActionPreview;
  database: DbOrTransaction;
};

type AssertAssessmentUnchangedInput = {
  organizationId: string;
  assessmentId: string;
  preview: CopilotActionPreview;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One action on a thread as a view, or a not-found error. */
async function readCopilotAction({
  organizationId,
  threadId,
  actionId,
  database,
}: ReadCopilotActionInput): Promise<CopilotActionView> {
  const [row] = await database
    .select()
    .from(copilotAction)
    .where(
      and(
        eq(copilotAction.id, actionId),
        eq(copilotAction.threadId, threadId),
        eq(copilotAction.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (row === undefined) throw new CopilotActionNotFoundError();
  return toCopilotActionView(row);
}

// The service would happily apply a status from wherever the role candidate now stands, which
// is not the change the recruiter was shown, so the card's snapshot is checked first.
/** Refuse a status change whose role candidate no longer matches the card. */
async function assertRoleCandidateUnchanged({
  organizationId,
  roleCandidateId,
  preview,
  database,
}: AssertRoleCandidateUnchangedInput): Promise<void> {
  const row = await findRoleCandidateForOrganization({
    organizationId,
    roleCandidateId,
    database,
  });
  if (row === null) throw new RoleCandidateNotFoundError();
  if (
    preview.kind === CopilotActionKind.SetRoleCandidateStatus &&
    toRoleCandidateStatus(row.status) !== preview.fromStatus
  ) {
    throw new CopilotActionStaleError(
      `${preview.candidateName} is now ${ROLE_CANDIDATE_STATUS_LABELS[toRoleCandidateStatus(row.status)].toLowerCase()}`,
    );
  }
}

// A role edit names only the fields it changes, so only those are checked: an edit
// to another field since the proposal is kept, not reverted to the card's view.
/** Refuse a role edit whose role no longer matches the card, returning the row. */
async function assertRoleUnchanged({
  organizationId,
  roleId,
  preview,
  database,
}: AssertRoleUnchangedInput): Promise<Role> {
  const row = await findRoleForOrganization({
    organizationId,
    roleId,
    database,
  });
  if (row === null) throw new RoleNotFoundError();
  if (preview.kind === CopilotActionKind.UpdateRole) {
    const isStale =
      (preview.name !== null && row.name !== preview.name.from) ||
      (preview.description !== null &&
        row.description !== preview.description.from) ||
      (preview.category !== null &&
        toRoleCategory(row.category) !== preview.category.from) ||
      (preview.status !== null &&
        toRoleStatus(row.status) !== preview.status.from);
    if (isStale) {
      throw new CopilotActionStaleError(
        `${preview.roleName} has been edited since this was proposed`,
      );
    }
  }
  return row;
}

// Like a role edit, only the fields the card changes are checked, so an edit made
// in the editor meanwhile to anything else is kept; settings are written whole.
/** Refuse a role assessment edit or status change whose row no longer matches the card, returning the row. */
async function assertRoleAssessmentUnchanged({
  organizationId,
  roleAssessmentId,
  preview,
  database,
}: AssertRoleAssessmentUnchangedInput): Promise<RoleAssessment> {
  const row = await findRoleAssessmentForOrganization({
    organizationId,
    roleAssessmentId,
    database,
  });
  if (row === null) throw new RoleAssessmentNotFoundError();
  const status = toRoleAssessmentStatus(row.status);
  if (preview.kind === CopilotActionKind.UpdateRoleAssessment) {
    const isSettingsStale =
      preview.settings !== null &&
      describeRoleAssessmentChanges({
        from: preview.settings.from,
        to: toRoleAssessmentSummary(row).settings,
      }).length > 0;
    const isStale =
      status === RoleAssessmentStatus.Archived ||
      (preview.title !== null && row.title !== preview.title.from) ||
      (preview.body !== null && row.body !== preview.body.from) ||
      (preview.stackTags !== null &&
        row.stackTags.join("\n") !== preview.stackTags.from.join("\n")) ||
      (preview.templateRepository !== null &&
        row.templateRepositoryFullName !== preview.templateRepository.from) ||
      (preview.successCriteria !== null &&
        !dequal(row.successCriteria, preview.successCriteria.from)) ||
      (preview.codeTaskReference !== null &&
        !dequal(row.codeTaskReference, preview.codeTaskReference.from)) ||
      isSettingsStale;
    if (isStale) {
      throw new CopilotActionStaleError(
        `${preview.assessmentTitle} on ${preview.roleName} has been changed since this was proposed`,
      );
    }
  }
  if (
    preview.kind === CopilotActionKind.SetRoleAssessmentStatus &&
    status !== preview.from
  ) {
    throw new CopilotActionStaleError(
      `${preview.assessmentTitle} is now ${ROLE_ASSESSMENT_STATUS_LABELS[status].toLowerCase()}`,
    );
  }
  return row;
}

/** Refuse a cancel or completion whose assessment no longer matches the card, returning the row. */
async function assertAssessmentUnchanged({
  organizationId,
  assessmentId,
  preview,
  database,
}: AssertAssessmentUnchangedInput): Promise<Assessment> {
  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (row === null) throw new AssessmentNotFoundError();
  const status = toAssessmentStatus(row.status);
  if (
    preview.kind === CopilotActionKind.CancelAssessment &&
    status !== preview.fromStatus
  ) {
    throw new CopilotActionStaleError(
      `${preview.candidateName}'s assessment is now ${ASSESSMENT_STATUS_LABELS[status].toLowerCase()}`,
    );
  }
  if (
    preview.kind === CopilotActionKind.CompleteAssessment &&
    status !== AssessmentStatus.Submitted
  ) {
    throw new CopilotActionStaleError(
      `${preview.candidateName}'s assessment is now ${ASSESSMENT_STATUS_LABELS[status].toLowerCase()}`,
    );
  }
  return row;
}

// Each branch runs the same domain service the app's own buttons call, as the
// decider, so every permission and state check runs again at confirm time.
/** Apply a claimed action and describe what it created or changed. */
async function executeCopilotAction({
  organizationId,
  actorUserId,
  input,
  preview,
  timeZone,
  now,
  database,
}: ExecuteCopilotActionInput): Promise<CopilotActionOutcome> {
  switch (input.kind) {
    case CopilotActionKind.SetRoleCandidateStatus:
      await assertRoleCandidateUnchanged({
        organizationId,
        roleCandidateId: input.roleCandidateId,
        preview,
        database,
      });
      await setRoleCandidateStatus({
        organizationId,
        actorUserId,
        roleCandidateId: input.roleCandidateId,
        status: input.status,
        database,
      });
      return { kind: input.kind, roleCandidateId: input.roleCandidateId };
    case CopilotActionKind.AddRoleCandidateNote: {
      const note = await addRoleCandidateNote({
        organizationId,
        actorUserId,
        roleCandidateId: input.roleCandidateId,
        body: input.body,
        database,
      });
      return {
        kind: input.kind,
        roleCandidateId: input.roleCandidateId,
        noteId: note.id,
      };
    }
    case CopilotActionKind.CreateRole: {
      const created = await createRole({
        organizationId,
        actorUserId,
        name: input.name,
        description: input.description,
        category: input.category,
        database,
      });
      return { kind: input.kind, roleId: created.id };
    }
    case CopilotActionKind.ShortlistCandidate: {
      const created = await createRoleCandidate({
        organizationId,
        actorUserId,
        roleId: input.roleId,
        candidateProfileId: input.candidateProfileId,
        source: RoleCandidateSource.Copilot,
        database,
      });
      return { kind: input.kind, roleCandidateId: created.roleCandidateId };
    }
    case CopilotActionKind.IssueAssessment: {
      // Days count from the confirm in the decider's zone; the service rounds and
      // validates the instants exactly as it does for the issue dialog.
      const zonedNow = new TZDate(now, timeZone);
      const issued = await issueAssessment({
        organizationId,
        actorUserId,
        roleCandidateId: input.roleCandidateId,
        roleAssessmentId: input.roleAssessmentId,
        invitationExpiresAt: addDays(zonedNow, input.expiresInDays),
        dueAt:
          input.dueInDays === null ? null : addDays(zonedNow, input.dueInDays),
        timeZone,
        database,
      });
      return {
        kind: input.kind,
        assessmentId: issued.id,
        // A zoned date serializes with its offset, which the outcome's `Z`-only
        // datetime schema rejects, so the fallback is made a plain Date first.
        invitationExpiresAt: new Date(
          issued.invitationExpiresAt ?? addDays(zonedNow, input.expiresInDays),
        ).toISOString(),
        dueAt: issued.dueAt?.toISOString() ?? null,
        timeZone,
      };
    }
    case CopilotActionKind.UpdateRole: {
      const row = await assertRoleUnchanged({
        organizationId,
        roleId: input.roleId,
        preview,
        database,
      });
      await updateRole({
        organizationId,
        actorUserId,
        roleId: row.id,
        name: input.name ?? row.name,
        description:
          input.description === undefined ? row.description : input.description,
        category: input.category ?? toRoleCategory(row.category),
        status: input.status ?? toRoleStatus(row.status),
        database,
      });
      return { kind: input.kind, roleId: row.id };
    }
    case CopilotActionKind.CancelAssessment:
      await assertAssessmentUnchanged({
        organizationId,
        assessmentId: input.assessmentId,
        preview,
        database,
      });
      // Its freeze event goes out before this transaction commits; only the outcome
      // write follows, so a freeze whose cancel then rolls back is a narrow window.
      await cancelAssessment({
        organizationId,
        actorUserId,
        assessmentId: input.assessmentId,
        database,
      });
      return { kind: input.kind, assessmentId: input.assessmentId };
    case CopilotActionKind.CompleteAssessment: {
      const row = await assertAssessmentUnchanged({
        organizationId,
        assessmentId: input.assessmentId,
        preview,
        database,
      });
      await completeAssessment({
        organizationId,
        actorUserId,
        assessmentId: input.assessmentId,
        database,
      });
      return {
        kind: input.kind,
        assessmentId: input.assessmentId,
        roleCandidateId: row.roleCandidateId,
      };
    }
    case CopilotActionKind.AddRoleAssessment: {
      const added = await addRoleAssessment({
        organizationId,
        actorUserId,
        roleId: input.roleId,
        title: input.title,
        settings: input.settings,
        exercises: null,
        successCriteria: input.successCriteria,
        body: input.body,
        stackTags: input.stackTags,
        templateRepositoryFullName: input.templateRepositoryFullName,
        codeTaskReference: input.codeTaskReference,
        intent: input.activate
          ? RoleAssessmentCreateIntent.Publish
          : RoleAssessmentCreateIntent.SaveDraft,
        database,
      });
      return {
        kind: input.kind,
        roleId: input.roleId,
        roleAssessmentId: added.id,
        status: added.status,
      };
    }
    case CopilotActionKind.RemoveRoleAssessment: {
      const row = await assertRoleAssessmentUnchanged({
        organizationId,
        roleAssessmentId: input.roleAssessmentId,
        preview,
        database,
      });
      const removed = await removeRoleAssessment({
        organizationId,
        actorUserId,
        roleAssessmentId: row.id,
        database,
      });
      return {
        kind: input.kind,
        roleId: row.roleId,
        roleAssessmentId: row.id,
        isArchived: removed.isArchived,
      };
    }
    case CopilotActionKind.UpdateRoleAssessment: {
      const row = await assertRoleAssessmentUnchanged({
        organizationId,
        roleAssessmentId: input.roleAssessmentId,
        preview,
        database,
      });
      const changesContent =
        input.title !== undefined ||
        input.body !== undefined ||
        input.stackTags !== undefined ||
        input.templateRepositoryFullName !== undefined ||
        input.successCriteria !== undefined ||
        input.codeTaskReference !== undefined;
      // New follow-up questions ride along with a content save, so the two
      // version once; the settings write after it then finds them already saved.
      const saved = changesContent
        ? await updateRoleAssessmentContent({
            organizationId,
            actorUserId,
            roleAssessmentId: row.id,
            title: input.title ?? row.title,
            body: input.body ?? row.body,
            stackTags: input.stackTags ?? row.stackTags,
            templateRepositoryFullName:
              input.templateRepositoryFullName === undefined
                ? row.templateRepositoryFullName
                : input.templateRepositoryFullName,
            followUpQuestions: input.settings?.followUp.questions,
            successCriteria: input.successCriteria,
            codeTaskReference: input.codeTaskReference,
            database,
          })
        : null;
      const updated =
        input.settings === undefined
          ? null
          : await updateRoleAssessment({
              organizationId,
              actorUserId,
              roleAssessmentId: row.id,
              settings: input.settings,
              database,
            });
      return {
        kind: input.kind,
        roleId: row.roleId,
        roleAssessmentId: row.id,
        version:
          updated?.version ?? saved?.roleAssessment.version ?? row.version,
      };
    }
    case CopilotActionKind.SetRoleAssessmentStatus: {
      const row = await assertRoleAssessmentUnchanged({
        organizationId,
        roleAssessmentId: input.roleAssessmentId,
        preview,
        database,
      });
      const updated = await setRoleAssessmentStatus({
        organizationId,
        actorUserId,
        roleAssessmentId: row.id,
        status: input.status,
        database,
      });
      return {
        kind: input.kind,
        roleId: row.roleId,
        roleAssessmentId: row.id,
        status: updated.status,
      };
    }
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The claim is one conditional update, so a double click, two tabs or a race with
// expiry settle on exactly one decision; a loser gets the action's current state.
// A domain refusal rolls the whole change back, then marks the action failed.
/** Confirm or dismiss a pending copilot action and return its new state. */
export async function decideCopilotAction({
  organizationId,
  threadId,
  actorUserId,
  actionId,
  decision,
  timeZone,
  database = db,
}: DecideCopilotActionInput): Promise<CopilotActionView> {
  const access = await resolveCopilotThreadAccess({
    organizationId,
    userId: actorUserId,
    threadId,
    database,
  });
  if (access !== CopilotThreadAccess.Author) throw new CopilotReadOnlyError();

  const isOpen = and(
    eq(copilotAction.id, actionId),
    eq(copilotAction.threadId, threadId),
    eq(copilotAction.organizationId, organizationId),
    eq(copilotAction.status, CopilotActionStatus.Pending),
  );

  try {
    return await database.transaction(async (transaction) => {
      const now = new Date();
      const [claimed] = await transaction
        .update(copilotAction)
        .set({
          status:
            decision === CopilotActionDecision.Confirm
              ? CopilotActionStatus.Confirmed
              : CopilotActionStatus.Dismissed,
          decidedByUserId: actorUserId,
          decidedAt: now,
        })
        .where(and(isOpen, gt(copilotAction.expiresAt, now)))
        .returning();
      if (claimed === undefined) {
        return readCopilotAction({
          organizationId,
          threadId,
          actionId,
          database: transaction,
        });
      }
      if (decision === CopilotActionDecision.Dismiss) {
        return toCopilotActionView(claimed);
      }

      const outcome = await executeCopilotAction({
        organizationId,
        actorUserId,
        input: claimed.input,
        preview: claimed.preview,
        timeZone,
        now,
        database: transaction,
      });
      const [settled] = await transaction
        .update(copilotAction)
        .set({ outcome })
        .where(eq(copilotAction.id, actionId))
        .returning();
      return toCopilotActionView(settled ?? { ...claimed, outcome });
    });
  } catch (error: unknown) {
    if (!(error instanceof AppError)) throw error;
    if (error instanceof CopilotActionNotFoundError) throw error;
    const [failed] = await database
      .update(copilotAction)
      .set({
        status: CopilotActionStatus.Failed,
        errorCode: error.code,
        errorMessage: error.message,
        decidedByUserId: actorUserId,
        decidedAt: new Date(),
      })
      .where(isOpen)
      .returning();
    return failed === undefined
      ? readCopilotAction({ organizationId, threadId, actionId, database })
      : toCopilotActionView(failed);
  }
}
