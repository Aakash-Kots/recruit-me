import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import { and, eq, gt, isNull } from "drizzle-orm";
import {
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_STATUS_LABELS,
} from "@/lib/constants/assessments";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import {
  CopilotActionDecision,
  CopilotActionKind,
  CopilotActionStatus,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import {
  AssessmentBriefStatus,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { LeadSource } from "@/lib/enums/leads";
import {
  AssessmentNotFoundError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import { AppError } from "@/lib/errors/common";
import {
  CopilotActionNotFoundError,
  CopilotActionStaleError,
  CopilotReadOnlyError,
} from "@/lib/errors/copilot";
import { LeadNotFoundError } from "@/lib/errors/leads";
import {
  RoleAssessmentNotFoundError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import { toAssessmentBriefStatus } from "@/lib/helpers/assessments/to-assessment-brief-status";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import { describeRoleAssessmentChanges } from "@/lib/helpers/copilot/describe-role-assessment-changes";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import { toRoleCategory } from "@/lib/helpers/roles/to-role-category";
import { toRoleStatus } from "@/lib/helpers/roles/to-role-status";
import type {
  CopilotActionInput,
  CopilotActionOutcome,
  CopilotActionPreview,
  CopilotActionView,
} from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentBrief,
  copilotAction,
  roleAssessment,
} from "@/server/db/schema";
import type {
  Assessment,
  AssessmentBrief,
  Role,
  RoleAssessment,
} from "@/server/db/types";
import { createBrief } from "@/server/services/assessment-briefs/create-brief";
import { findBriefForOrganization } from "@/server/services/assessment-briefs/helpers";
import { setBriefStatus } from "@/server/services/assessment-briefs/set-brief-status";
import { updateBrief } from "@/server/services/assessment-briefs/update-brief";
import { cancelAssessment } from "@/server/services/assessments/cancel-assessment";
import { completeAssessment } from "@/server/services/assessments/complete-assessment";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import {
  resolveCopilotThreadAccess,
  toCopilotActionView,
} from "@/server/services/copilot/helpers";
import { addLeadNote } from "@/server/services/leads/add-lead-note";
import { createLead } from "@/server/services/leads/create-lead";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { setLeadStatus } from "@/server/services/leads/set-lead-status";
import { addRoleAssessment } from "@/server/services/roles/add-role-assessment";
import { createRole } from "@/server/services/roles/create-role";
import {
  findRoleForOrganization,
  toRoleAssessmentSummary,
} from "@/server/services/roles/helpers";
import { removeRoleAssessment } from "@/server/services/roles/remove-role-assessment";
import { updateRole } from "@/server/services/roles/update-role";
import { updateRoleAssessment } from "@/server/services/roles/update-role-assessment";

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

type AssertLeadUnchangedInput = {
  organizationId: string;
  leadId: string;
  preview: CopilotActionPreview;
  database: DbOrTransaction;
};

type AssertRoleUnchangedInput = {
  organizationId: string;
  roleId: string;
  preview: CopilotActionPreview;
  database: DbOrTransaction;
};

type AssertBriefUnchangedInput = {
  organizationId: string;
  briefId: string;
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

// The service would happily apply a status from wherever the lead now stands, which
// is not the change the recruiter was shown, so the card's snapshot is checked first.
/** Refuse a status change whose lead no longer matches the card. */
async function assertLeadUnchanged({
  organizationId,
  leadId,
  preview,
  database,
}: AssertLeadUnchangedInput): Promise<void> {
  const row = await findLeadForOrganization({ organizationId, leadId, database });
  if (row === null) throw new LeadNotFoundError();
  if (
    preview.kind === CopilotActionKind.SetLeadStatus &&
    toLeadStatus(row.status) !== preview.fromStatus
  ) {
    throw new CopilotActionStaleError(
      `${preview.candidateName} is now ${LEAD_STATUS_LABELS[toLeadStatus(row.status)].toLowerCase()}`,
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
  const row = await findRoleForOrganization({ organizationId, roleId, database });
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
// in the brief editor meanwhile to anything else is kept.
/** Refuse a brief edit or status change whose brief no longer matches the card, returning the row. */
async function assertBriefUnchanged({
  organizationId,
  briefId,
  preview,
  database,
}: AssertBriefUnchangedInput): Promise<AssessmentBrief> {
  const row = await findBriefForOrganization({ organizationId, briefId, database });
  if (row === null) throw new BriefNotFoundError();
  if (preview.kind === CopilotActionKind.UpdateBrief) {
    const isStale =
      (preview.title !== null && row.title !== preview.title.from) ||
      (preview.body !== null && row.body !== preview.body.from) ||
      (preview.stackTags !== null &&
        row.stackTags.join("\n") !== preview.stackTags.from.join("\n")) ||
      (preview.templateRepository !== null &&
        row.templateRepositoryFullName !== preview.templateRepository.from);
    if (isStale) {
      throw new CopilotActionStaleError(
        `${preview.briefTitle} has been edited since this was proposed`,
      );
    }
  }
  if (preview.kind === CopilotActionKind.SetBriefStatus) {
    const status = toAssessmentBriefStatus(row.status);
    if (status !== preview.from) {
      throw new CopilotActionStaleError(
        `${preview.briefTitle} is now ${ASSESSMENT_BRIEF_STATUS_LABELS[status].toLowerCase()}`,
      );
    }
  }
  return row;
}

// The input carries the whole next settings, so any change since the card was
// drawn would be overwritten, and every setting is checked rather than the changed ones.
/** Refuse a role assessment edit whose settings no longer match the card, returning the row. */
async function assertRoleAssessmentUnchanged({
  organizationId,
  roleAssessmentId,
  preview,
  database,
}: AssertRoleAssessmentUnchangedInput): Promise<RoleAssessment> {
  const [found] = await database
    .select({ row: roleAssessment, brief: assessmentBrief })
    .from(roleAssessment)
    .innerJoin(assessmentBrief, eq(assessmentBrief.id, roleAssessment.briefId))
    .where(
      and(
        eq(roleAssessment.id, roleAssessmentId),
        eq(roleAssessment.organizationId, organizationId),
        isNull(roleAssessment.archivedAt),
      ),
    )
    .limit(1);
  if (found === undefined) throw new RoleAssessmentNotFoundError();
  if (preview.kind === CopilotActionKind.UpdateRoleAssessment) {
    const current = toRoleAssessmentSummary(found).settings;
    const drift = describeRoleAssessmentChanges({
      from: preview.settings.from,
      to: current,
    });
    if (drift.length > 0) {
      throw new CopilotActionStaleError(
        `${preview.briefTitle} on ${preview.roleName} has been changed since this was proposed`,
      );
    }
  }
  return found.row;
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
    case CopilotActionKind.SetLeadStatus:
      await assertLeadUnchanged({
        organizationId,
        leadId: input.leadId,
        preview,
        database,
      });
      await setLeadStatus({
        organizationId,
        actorUserId,
        leadId: input.leadId,
        status: input.status,
        database,
      });
      return { kind: input.kind, leadId: input.leadId };
    case CopilotActionKind.AddLeadNote: {
      const note = await addLeadNote({
        organizationId,
        actorUserId,
        leadId: input.leadId,
        body: input.body,
        database,
      });
      return { kind: input.kind, leadId: input.leadId, noteId: note.id };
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
      const created = await createLead({
        organizationId,
        actorUserId,
        roleId: input.roleId,
        candidateProfileId: input.candidateProfileId,
        source: LeadSource.Copilot,
        database,
      });
      return { kind: input.kind, leadId: created.leadId };
    }
    case CopilotActionKind.IssueAssessment: {
      // Days count from the confirm in the decider's zone; the service rounds and
      // validates the instants exactly as it does for the issue dialog.
      const zonedNow = new TZDate(now, timeZone);
      const issued = await issueAssessment({
        organizationId,
        actorUserId,
        leadId: input.leadId,
        briefId: input.briefId,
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
        leadId: row.leadId,
      };
    }
    case CopilotActionKind.CreateBrief: {
      // The service starts every brief empty and titled, so the body lands in a
      // second write, and activating waits until the body is there.
      const created = await createBrief({
        organizationId,
        actorUserId,
        title: input.title,
        role: input.role ?? undefined,
        database,
      });
      await updateBrief({
        organizationId,
        actorUserId,
        briefId: created.id,
        title: input.title,
        body: input.body,
        stackTags: input.stackTags,
        templateRepositoryFullName: null,
        database,
      });
      const status = input.activate
        ? (
            await setBriefStatus({
              organizationId,
              actorUserId,
              briefId: created.id,
              status: AssessmentBriefStatus.Active,
              database,
            })
          ).status
        : AssessmentBriefStatus.Draft;
      return {
        kind: input.kind,
        briefId: created.id,
        status,
        roleId: input.role?.roleId ?? null,
      };
    }
    case CopilotActionKind.UpdateBrief: {
      const row = await assertBriefUnchanged({
        organizationId,
        briefId: input.briefId,
        preview,
        database,
      });
      const updated = await updateBrief({
        organizationId,
        actorUserId,
        briefId: row.id,
        title: input.title ?? row.title,
        body: input.body ?? row.body,
        stackTags: input.stackTags ?? row.stackTags,
        templateRepositoryFullName:
          input.templateRepositoryFullName === undefined
            ? row.templateRepositoryFullName
            : input.templateRepositoryFullName,
        database,
      });
      return {
        kind: input.kind,
        briefId: row.id,
        version: updated.brief.version,
      };
    }
    case CopilotActionKind.AddRoleAssessment:
      await addRoleAssessment({
        organizationId,
        actorUserId,
        roleId: input.roleId,
        briefId: input.briefId,
        settings: input.settings,
        database,
      });
      return { kind: input.kind, roleId: input.roleId, briefId: input.briefId };
    case CopilotActionKind.RemoveRoleAssessment: {
      const removed = await removeRoleAssessment({
        organizationId,
        actorUserId,
        roleId: input.roleId,
        briefId: input.briefId,
        database,
      });
      return {
        kind: input.kind,
        roleId: input.roleId,
        briefId: input.briefId,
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
      await updateRoleAssessment({
        organizationId,
        actorUserId,
        roleAssessmentId: row.id,
        settings: input.settings,
        database,
      });
      return { kind: input.kind, roleId: row.roleId, briefId: row.briefId };
    }
    case CopilotActionKind.SetBriefStatus: {
      const row = await assertBriefUnchanged({
        organizationId,
        briefId: input.briefId,
        preview,
        database,
      });
      const updated = await setBriefStatus({
        organizationId,
        actorUserId,
        briefId: row.id,
        status: input.status,
        database,
      });
      return { kind: input.kind, briefId: row.id, status: updated.status };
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
