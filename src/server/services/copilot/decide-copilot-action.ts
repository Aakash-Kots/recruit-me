import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import { and, eq, gt } from "drizzle-orm";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import {
  CopilotActionDecision,
  CopilotActionKind,
  CopilotActionStatus,
  CopilotThreadAccess,
} from "@/lib/enums/copilot";
import { LeadSource } from "@/lib/enums/leads";
import { AppError } from "@/lib/errors/common";
import {
  CopilotActionNotFoundError,
  CopilotActionStaleError,
  CopilotReadOnlyError,
} from "@/lib/errors/copilot";
import { LeadNotFoundError } from "@/lib/errors/leads";
import { toLeadStatus } from "@/lib/helpers/leads/to-lead-status";
import type {
  CopilotActionInput,
  CopilotActionOutcome,
  CopilotActionPreview,
  CopilotActionView,
} from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { copilotAction } from "@/server/db/schema";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import {
  resolveCopilotThreadAccess,
  toCopilotActionView,
} from "@/server/services/copilot/helpers";
import { addLeadNote } from "@/server/services/leads/add-lead-note";
import { createLead } from "@/server/services/leads/create-lead";
import { findLeadForOrganization } from "@/server/services/leads/helpers";
import { moveLead } from "@/server/services/leads/move-lead";
import { setLeadStatus } from "@/server/services/leads/set-lead-status";
import { createRole } from "@/server/services/roles/create-role";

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

// The services would happily apply a move from wherever the lead now stands, which
// is not the change the recruiter was shown, so the card's snapshot is checked first.
/** Refuse a move or status change whose lead no longer matches the card. */
async function assertLeadUnchanged({
  organizationId,
  leadId,
  preview,
  database,
}: AssertLeadUnchangedInput): Promise<void> {
  const row = await findLeadForOrganization({ organizationId, leadId, database });
  if (row === null) throw new LeadNotFoundError();
  if (
    preview.kind === CopilotActionKind.MoveLeadStage &&
    row.currentStageId !== preview.fromStage.id
  ) {
    throw new CopilotActionStaleError(
      `${preview.candidateName} has moved since this was proposed`,
    );
  }
  if (
    preview.kind === CopilotActionKind.SetLeadStatus &&
    toLeadStatus(row.status) !== preview.fromStatus
  ) {
    throw new CopilotActionStaleError(
      `${preview.candidateName} is now ${LEAD_STATUS_LABELS[toLeadStatus(row.status)].toLowerCase()}`,
    );
  }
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
    case CopilotActionKind.MoveLeadStage:
      await assertLeadUnchanged({
        organizationId,
        leadId: input.leadId,
        preview,
        database,
      });
      await moveLead({
        organizationId,
        actorUserId,
        leadId: input.leadId,
        toStageId: input.toStageId,
        database,
      });
      return { kind: input.kind, leadId: input.leadId };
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
