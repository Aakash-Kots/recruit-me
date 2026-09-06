import { and, eq, inArray } from "drizzle-orm";
import { CallBookingSource, type CallKind, type CallStatus } from "@/lib/enums/calls";
import {
  CallLinkNotFoundError,
  CallParticipantNotMemberError,
  CallWriteError,
} from "@/lib/errors/calls";
import { toCallBookingSource } from "@/lib/helpers/calls/to-call-booking-source";
import { toCallKind } from "@/lib/helpers/calls/to-call-kind";
import { toCallStatus } from "@/lib/helpers/calls/to-call-status";
import type { CallParticipantSummary, CallView } from "@/lib/types/calls";
import type { DbOrTransaction } from "@/server/db/client";
import {
  call,
  callBookingInvite,
  callParticipant,
  member,
  organization,
  organizationCallLink,
  user,
} from "@/server/db/schema";
import type {
  Call,
  CallBookingInvite,
  OrganizationCallLink,
} from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindCallForOrganizationInput = {
  organizationId: string;
  callId: string;
  database: DbOrTransaction;
};

type AssertParticipantsAreMembersInput = {
  organizationId: string;
  userIds: string[];
  database: DbOrTransaction;
};

type ResolveMeetingUrlInput = {
  organizationId: string;
  callLinkId: string | null;
  meetingUrl: string | null;
  database: DbOrTransaction;
};

type LockOrganizationForCallLinksInput = {
  organizationId: string;
  database: DbOrTransaction;
};

type ReadCallParticipantsInput = {
  callIds: string[];
  database: DbOrTransaction;
};

type CallRow = {
  callId: string;
  leadId: string;
  kind: string;
  status: string;
  scheduledAt: Date;
  durationMinutes: number;
  meetingUrl: string;
  summary: string | null;
  bookingSource: string | null;
  scheduledByName: string | null;
};

type AttachCallParticipantsInput = {
  rows: CallRow[];
  database: DbOrTransaction;
};

type ReadLeadCallViewsInput = {
  leadId: string;
  database: DbOrTransaction;
};

type FindBookingInviteByTokenInput = {
  organizationId: string;
  token: string;
  database: DbOrTransaction;
};

type FindCallLinkByVerificationTokenInput = {
  organizationId: string;
  token: string;
  database: DbOrTransaction;
};

type FindCallByExternalBookingUidInput = {
  organizationId: string;
  externalBookingUid: string;
  database: DbOrTransaction;
};

type InsertBookingCallInput = {
  organizationId: string;
  leadId: string;
  kind: CallKind;
  status: CallStatus;
  scheduledAt: Date;
  durationMinutes: number;
  meetingUrl: string;
  /** Null when a member attached a booking that carried no token. */
  bookingInviteId: string | null;
  externalBookingUid: string;
  bookedAt: Date;
  cancelledAt: Date | null;
  rescheduledFromCallId: string | null;
  lastSyncedAt: Date;
  /** Whoever sent the link, put on the call the way a booker is. */
  hostUserId: string | null;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Filtered on the call's own denormalized organizationId rather than through
// its lead, so every workspace-scoped read is one predicate on one table.
/** One call of a workspace, or null when the workspace has no such row. */
export async function findCallForOrganization({
  organizationId,
  callId,
  database,
}: FindCallForOrganizationInput): Promise<Call | null> {
  const [row] = await database
    .select()
    .from(call)
    .where(and(eq(call.id, callId), eq(call.organizationId, organizationId)))
    .limit(1);

  return row ?? null;
}

// One read for the whole list rather than one per person: the answer is either
// "all of them are members" or a refusal naming none of them.
/** A typed error unless everyone named is in the workspace. */
export async function assertParticipantsAreMembers({
  organizationId,
  userIds,
  database,
}: AssertParticipantsAreMembersInput): Promise<void> {
  if (userIds.length === 0) return;

  const rows = await database
    .select({ userId: member.userId })
    .from(member)
    .where(
      and(
        eq(member.organizationId, organizationId),
        inArray(member.userId, userIds),
      ),
    );

  const found = new Set(rows.map((row) => row.userId));
  if (userIds.some((userId) => !found.has(userId))) {
    throw new CallParticipantNotMemberError();
  }
}

// Read once here and copied onto the call, never joined back: the candidate is
// sent this exact URL, and a later edit to the saved link must not move them.
/** The URL a call is booked at, from a saved link or a pasted one-off. */
export async function resolveMeetingUrl({
  organizationId,
  callLinkId,
  meetingUrl,
  database,
}: ResolveMeetingUrlInput): Promise<string> {
  if (callLinkId === null) {
    if (meetingUrl === null) throw new CallLinkNotFoundError();
    return meetingUrl;
  }

  const [row] = await database
    .select({ url: organizationCallLink.url })
    .from(organizationCallLink)
    .where(
      and(
        eq(organizationCallLink.id, callLinkId),
        eq(organizationCallLink.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (!row) throw new CallLinkNotFoundError();

  return row.url;
}

// Every writer of the one-default rule queues on the same single row, so two
// admins in Settings cannot invert a lock order and deadlock each other.
/** Serialize a workspace's link writes; call it first inside the transaction. */
export async function lockOrganizationForCallLinks({
  organizationId,
  database,
}: LockOrganizationForCallLinksInput): Promise<void> {
  await database
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1)
    .for("update");
}

/** Who was on each call, keyed by call id. */
export async function readCallParticipants({
  callIds,
  database,
}: ReadCallParticipantsInput): Promise<Map<string, CallParticipantSummary[]>> {
  if (callIds.length === 0) return new Map();

  const rows = await database
    .select({
      callId: callParticipant.callId,
      userId: user.id,
      name: user.name,
    })
    .from(callParticipant)
    .innerJoin(user, eq(user.id, callParticipant.userId))
    .where(inArray(callParticipant.callId, callIds));

  return rows.reduce((participants, row) => {
    const existing = participants.get(row.callId) ?? [];
    return participants.set(row.callId, [
      ...existing,
      { userId: row.userId, name: row.name },
    ]);
  }, new Map<string, CallParticipantSummary[]>());
}

/** Turn selected call rows into the view every workspace surface renders. */
export async function attachCallParticipants({
  rows,
  database,
}: AttachCallParticipantsInput): Promise<CallView[]> {
  const participants = await readCallParticipants({
    callIds: rows.map((row) => row.callId),
    database,
  });

  return rows.map((row) => ({
    ...row,
    kind: toCallKind(row.kind),
    status: toCallStatus(row.status),
    bookingSource: toCallBookingSource(row.bookingSource),
    participants: participants.get(row.callId) ?? [],
  }));
}

// Left-joined to the scheduler because a teammate can leave the workspace long
// after the call they booked, and the timeline is kept rather than rewritten.
/** Every call on one lead, oldest first, with its crew resolved. */
export async function readLeadCallViews({
  leadId,
  database,
}: ReadLeadCallViewsInput): Promise<CallView[]> {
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
      scheduledByName: user.name,
    })
    .from(call)
    .leftJoin(user, eq(user.id, call.createdByUserId))
    .where(eq(call.leadId, leadId));

  return attachCallParticipants({ rows, database });
}

// The token is unique across every workspace, but the organization is still in
// the predicate: a token from another workspace must read as unknown, not leak.
/** The invite one attribution token names, or null when nothing matches. */
export async function findBookingInviteByToken({
  organizationId,
  token,
  database,
}: FindBookingInviteByTokenInput): Promise<CallBookingInvite | null> {
  const [row] = await database
    .select()
    .from(callBookingInvite)
    .where(
      and(
        eq(callBookingInvite.token, token),
        eq(callBookingInvite.organizationId, organizationId),
      ),
    )
    .limit(1);

  return row ?? null;
}

// A verification booking carries a link-scoped token rather than a lead's, so
// it proves the round trip without an invite and produces no call at all.
/** The saved link one verification token belongs to, or null. */
export async function findCallLinkByVerificationToken({
  organizationId,
  token,
  database,
}: FindCallLinkByVerificationTokenInput): Promise<OrganizationCallLink | null> {
  const [row] = await database
    .select()
    .from(organizationCallLink)
    .where(
      and(
        eq(organizationCallLink.bookingFieldVerificationToken, token),
        eq(organizationCallLink.organizationId, organizationId),
      ),
    )
    .limit(1);

  return row ?? null;
}

/** The call one provider booking already produced, or null. */
export async function findCallByExternalBookingUid({
  organizationId,
  externalBookingUid,
  database,
}: FindCallByExternalBookingUidInput): Promise<Call | null> {
  const [row] = await database
    .select()
    .from(call)
    .where(
      and(
        eq(call.organizationId, organizationId),
        eq(call.externalBookingUid, externalBookingUid),
      ),
    )
    .limit(1);

  return row ?? null;
}

// The one place a provider booking becomes a call, shared by the webhook and by
// a member attaching an unmatched booking by hand, so the two cannot drift.
/** Write a call for one external booking and put its host on it. */
export async function insertBookingCall({
  organizationId,
  leadId,
  kind,
  status,
  scheduledAt,
  durationMinutes,
  meetingUrl,
  bookingInviteId,
  externalBookingUid,
  bookedAt,
  cancelledAt,
  rescheduledFromCallId,
  lastSyncedAt,
  hostUserId,
  database,
}: InsertBookingCallInput): Promise<string> {
  const [created] = await database
    .insert(call)
    .values({
      organizationId,
      leadId,
      kind,
      status,
      scheduledAt,
      durationMinutes,
      meetingUrl,
      bookingSource: CallBookingSource.CalCom,
      bookingInviteId,
      externalBookingUid,
      bookedAt,
      cancelledAt,
      rescheduledFromCallId,
      lastSyncedAt,
      createdByUserId: hostUserId,
    })
    .returning({ id: call.id });
  if (!created) throw new CallWriteError();

  // Whoever sent the booking link is the host, exactly as whoever books a call
  // by hand is on it. A booking nobody minted a link for has no host to add.
  if (hostUserId !== null) {
    await database
      .insert(callParticipant)
      .values({ callId: created.id, userId: hostUserId });
  }

  return created.id;
}
