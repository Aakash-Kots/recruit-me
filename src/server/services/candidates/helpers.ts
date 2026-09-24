import { and, asc, eq, gt, inArray } from "drizzle-orm";
import { CallStatus } from "@/lib/enums/calls";
import { toCallKind } from "@/lib/helpers/calls/to-call-kind";
import type { WorkspaceCandidateCall } from "@/lib/types/candidates";
import type { DbOrTransaction } from "@/server/db/client";
import { call, lead, roleStage } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadStageOrderByRoleInput = {
  roleIds: string[];
  database: DbOrTransaction;
};

type ReadNextScheduledCallsInput = {
  organizationId: string;
  candidateProfileIds: string[];
  now: Date;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Ids rather than positions: `position` is gapped, so a stage's ordinal is its
// index in this list, never the column.
/** Each role's stage ids in board order, keyed by role id. */
export async function readStageOrderByRole({
  roleIds,
  database,
}: ReadStageOrderByRoleInput): Promise<Map<string, string[]>> {
  if (roleIds.length === 0) return new Map();

  const rows = await database
    .select({ id: roleStage.id, roleId: roleStage.roleId })
    .from(roleStage)
    .where(inArray(roleStage.roleId, roleIds))
    .orderBy(asc(roleStage.position));

  return new Map(
    [...Map.groupBy(rows, (row) => row.roleId)].map(
      ([roleId, stages]) => [roleId, stages.map((stage) => stage.id)] as const,
    ),
  );
}

/** Each candidate's next booked call in this workspace, across all of their leads, keyed by profile id. */
export async function readNextScheduledCalls({
  organizationId,
  candidateProfileIds,
  now,
  database,
}: ReadNextScheduledCallsInput): Promise<Map<string, WorkspaceCandidateCall>> {
  if (candidateProfileIds.length === 0) return new Map();

  const rows = await database
    .selectDistinctOn([lead.candidateProfileId], {
      callId: call.id,
      leadId: call.leadId,
      candidateProfileId: lead.candidateProfileId,
      kind: call.kind,
      scheduledAt: call.scheduledAt,
    })
    .from(call)
    .innerJoin(lead, eq(lead.id, call.leadId))
    .where(
      and(
        eq(call.organizationId, organizationId),
        inArray(lead.candidateProfileId, candidateProfileIds),
        eq(call.status, CallStatus.Scheduled),
        gt(call.scheduledAt, now),
      ),
    )
    .orderBy(lead.candidateProfileId, asc(call.scheduledAt));

  return new Map(
    rows.map((row) => {
      const nextCall: WorkspaceCandidateCall = {
        callId: row.callId,
        leadId: row.leadId,
        kind: toCallKind(row.kind),
        scheduledAt: row.scheduledAt,
      };
      return [row.candidateProfileId, nextCall] as const;
    }),
  );
}
