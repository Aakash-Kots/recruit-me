import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { toCalUnmatchedReason } from "@/lib/helpers/cal/to-cal-unmatched-reason";
import type {
  UnmatchedBookingLeadSuggestion,
  UnmatchedBookingRow,
} from "@/lib/types/integrations";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  calUnmatchedBooking,
  candidateProfile,
  lead,
  pipeline,
  user,
} from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListUnmatchedBookingsInput = {
  organizationId: string;
  actorUserId: string;
  database?: DbOrTransaction;
};

type ReadLeadSuggestionsInput = {
  organizationId: string;
  emails: string[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Email suggests and never selects: nothing in this app verifies an address,
// and linked accounts are allowed to carry different ones. A member confirms.
/** The open lead each attendee email might belong to, keyed by lowercased email. */
async function readLeadSuggestions({
  organizationId,
  emails,
  database,
}: ReadLeadSuggestionsInput): Promise<
  Map<string, UnmatchedBookingLeadSuggestion>
> {
  if (emails.length === 0) return new Map();

  const rows = await database
    .select({
      email: user.email,
      leadId: lead.id,
      candidateName: user.name,
      pipelineName: pipeline.name,
      createdAt: lead.createdAt,
    })
    .from(lead)
    .innerJoin(candidateProfile, eq(candidateProfile.id, lead.candidateProfileId))
    .innerJoin(user, eq(user.id, candidateProfile.userId))
    .innerJoin(pipeline, eq(pipeline.id, lead.pipelineId))
    .where(and(eq(lead.organizationId, organizationId), inArray(user.email, emails)))
    .orderBy(asc(lead.createdAt));

  // Oldest lead wins where a candidate sits in two pipelines, so the suggestion
  // is stable across reloads rather than whichever row the planner returned.
  return rows.reduce((suggestions, row) => {
    const key = row.email.toLowerCase();
    if (suggestions.has(key)) return suggestions;

    return suggestions.set(key, {
      leadId: row.leadId,
      candidateName: row.candidateName,
      pipelineName: row.pipelineName,
    });
  }, new Map<string, UnmatchedBookingLeadSuggestion>());
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Bookings that arrived verified but named no lead, newest first. */
export async function listUnmatchedBookings({
  organizationId,
  actorUserId,
  database = dbRead,
}: ListUnmatchedBookingsInput): Promise<UnmatchedBookingRow[]> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const rows = await database
    .select()
    .from(calUnmatchedBooking)
    .where(
      and(
        eq(calUnmatchedBooking.organizationId, organizationId),
        isNull(calUnmatchedBooking.dismissedAt),
        isNull(calUnmatchedBooking.resolvedCallId),
      ),
    )
    .orderBy(desc(calUnmatchedBooking.receivedAt));

  const suggestions = await readLeadSuggestions({
    organizationId,
    emails: rows.flatMap((row) => (row.attendeeEmail ? [row.attendeeEmail] : [])),
    database,
  });

  return rows.map((row) => ({
    unmatchedBookingId: row.id,
    externalBookingUid: row.externalBookingUid,
    unmatchedReason: toCalUnmatchedReason(row.unmatchedReason),
    attendeeName: row.attendeeName,
    attendeeEmail: row.attendeeEmail,
    startsAt: row.startsAt,
    durationMinutes: row.durationMinutes,
    meetingUrl: row.meetingUrl,
    receivedAt: row.receivedAt,
    suggestedLead:
      suggestions.get(row.attendeeEmail?.toLowerCase() ?? "") ?? null,
  }));
}
