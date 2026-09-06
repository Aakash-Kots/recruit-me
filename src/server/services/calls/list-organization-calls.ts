import { asc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { WorkspaceCallRow } from "@/lib/types/calls";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  call,
  candidateProfile,
  lead,
  pipeline,
  user,
} from "@/server/db/schema";
import { attachCallParticipants } from "@/server/services/calls/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListOrganizationCallsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Read off the call's own organizationId rather than through the pipeline, so
// the list spans every pipeline the workspace runs in one predicate.
/** Every call the workspace has on the books, oldest first. */
export async function listOrganizationCalls({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListOrganizationCallsInput): Promise<WorkspaceCallRow[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const candidateUser = alias(user, "candidate_user");
  const schedulerUser = alias(user, "scheduler_user");

  const rows = await database
    .select({
      callId: call.id,
      leadId: call.leadId,
      kind: call.kind,
      status: call.status,
      scheduledAt: call.scheduledAt,
      durationMinutes: call.durationMinutes,
      meetingUrl: call.meetingUrl,
      summary: call.summary,
      bookingSource: call.bookingSource,
      scheduledByName: schedulerUser.name,
      candidateName: candidateUser.name,
      pipelineName: pipeline.name,
    })
    .from(call)
    .innerJoin(lead, eq(lead.id, call.leadId))
    .innerJoin(pipeline, eq(pipeline.id, lead.pipelineId))
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, lead.candidateProfileId),
    )
    .innerJoin(candidateUser, eq(candidateUser.id, candidateProfile.userId))
    .leftJoin(schedulerUser, eq(schedulerUser.id, call.createdByUserId))
    .where(eq(call.organizationId, organizationId))
    .orderBy(asc(call.scheduledAt));

  const views = await attachCallParticipants({
    rows: rows.map((row) => ({
      callId: row.callId,
      leadId: row.leadId,
      kind: row.kind,
      status: row.status,
      scheduledAt: row.scheduledAt,
      durationMinutes: row.durationMinutes,
      meetingUrl: row.meetingUrl,
      summary: row.summary,
      bookingSource: row.bookingSource,
      scheduledByName: row.scheduledByName,
    })),
    database,
  });

  const labels = new Map(rows.map((row) => [row.callId, row]));

  return views.flatMap((view) => {
    const row = labels.get(view.callId);
    return row === undefined
      ? []
      : [
          {
            call: view,
            candidateName: row.candidateName,
            pipelineName: row.pipelineName,
          },
        ];
  });
}
