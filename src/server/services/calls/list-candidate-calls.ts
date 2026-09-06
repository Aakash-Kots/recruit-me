import { and, asc, eq, inArray } from "drizzle-orm";
import { CANDIDATE_VISIBLE_CALL_STATUSES } from "@/lib/constants/calls";
import { toCallKind } from "@/lib/helpers/calls/to-call-kind";
import type { CandidateCallView } from "@/lib/types/calls";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  call,
  candidateProfile,
  lead,
  organization,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListCandidateCallsInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The only read in the app that hands workspace rows to the person being
// evaluated, so the columns are listed one by one rather than selected as a
// row: no summary, no participants, no lead, nothing about where they stand.
// The join through candidateProfile.userId is the authorization — there is no
// organizationId to assert membership in, because the viewer is not a member.
/** Every call a candidate has been booked into, and nothing else about it. */
export async function listCandidateCalls({
  userId,
  database = dbRead,
}: ListCandidateCallsInput): Promise<CandidateCallView[]> {
  const rows = await database
    .select({
      callId: call.id,
      organizationName: organization.name,
      kind: call.kind,
      scheduledAt: call.scheduledAt,
      durationMinutes: call.durationMinutes,
      meetingUrl: call.meetingUrl,
    })
    .from(call)
    .innerJoin(lead, eq(lead.id, call.leadId))
    .innerJoin(
      candidateProfile,
      eq(candidateProfile.id, lead.candidateProfileId),
    )
    .innerJoin(organization, eq(organization.id, call.organizationId))
    .where(
      and(
        eq(candidateProfile.userId, userId),
        inArray(call.status, [...CANDIDATE_VISIBLE_CALL_STATUSES]),
      ),
    )
    .orderBy(asc(call.scheduledAt));

  return rows.map((row) => ({ ...row, kind: toCallKind(row.kind) }));
}
