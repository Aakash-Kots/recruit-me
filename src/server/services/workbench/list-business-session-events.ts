import { and, count, desc, eq } from "drizzle-orm";
import { WORKBENCH_SESSION_EVENT_PAGE_SIZE } from "@/lib/constants/workbench";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { toAssessmentEnvironment } from "@/lib/helpers/assessments/to-assessment-environment";
import { toAssessmentSessionEventKind } from "@/lib/helpers/workbench/to-assessment-session-event-kind";
import { toSessionEventSource } from "@/lib/helpers/workbench/to-session-event-source";
import type {
  BusinessSessionEventLog,
  SessionEventKindCount,
  SessionEventLogFilter,
  SessionEventView,
} from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentSessionEvent, assessmentWorktree } from "@/server/db/schema";
import { findAssessmentForOrganization } from "@/server/services/assessments/helpers";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListBusinessSessionEventsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  filter: SessionEventLogFilter;
  /** One-based; clamped into range rather than rejected. */
  page: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The split is counted over every event whatever the filter, and the matching
// total is summed from it, so paging costs no count query of its own.
/** One page of an assessment's raw session events, newest first, beside how they split. */
export async function listBusinessSessionEvents({
  organizationId,
  actorUserId,
  assessmentId,
  filter,
  page: requestedPage,
  database = dbRead,
}: ListBusinessSessionEventsInput): Promise<BusinessSessionEventLog> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  // A local assessment has no session to show, so it reads as missing.
  const row = await findAssessmentForOrganization({
    organizationId,
    assessmentId,
    database,
  });
  if (
    !row ||
    toAssessmentEnvironment(row.environment) !== AssessmentEnvironment.Workbench
  ) {
    throw new AssessmentNotFoundError();
  }

  const countRows = await database
    .select({
      source: assessmentSessionEvent.source,
      kind: assessmentSessionEvent.kind,
      count: count(),
    })
    .from(assessmentSessionEvent)
    .where(eq(assessmentSessionEvent.assessmentId, assessmentId))
    .groupBy(assessmentSessionEvent.source, assessmentSessionEvent.kind)
    .orderBy(desc(count()));

  const counts = countRows.flatMap((countRow): SessionEventKindCount[] => {
    const source = toSessionEventSource(countRow.source);
    const kind = toAssessmentSessionEventKind(countRow.kind);
    return source === null || kind === null
      ? []
      : [{ source, kind, count: countRow.count }];
  });

  const totalCount = counts.reduce((sum, entry) => sum + entry.count, 0);
  const matchingCount = counts
    .filter(
      (entry) =>
        (filter.source === null || entry.source === filter.source) &&
        (filter.kind === null || entry.kind === filter.kind),
    )
    .reduce((sum, entry) => sum + entry.count, 0);

  const pageCount = Math.max(
    1,
    Math.ceil(matchingCount / WORKBENCH_SESSION_EVENT_PAGE_SIZE),
  );
  const page = Math.min(Math.max(requestedPage, 1), pageCount);
  const offset = (page - 1) * WORKBENCH_SESSION_EVENT_PAGE_SIZE;

  // The id breaks ties between events stamped the same millisecond, so a row
  // never slips between two pages.
  const eventRows = await database
    .select({
      id: assessmentSessionEvent.id,
      kind: assessmentSessionEvent.kind,
      source: assessmentSessionEvent.source,
      occurredAt: assessmentSessionEvent.occurredAt,
      receivedAt: assessmentSessionEvent.receivedAt,
      payload: assessmentSessionEvent.payload,
      worktreeName: assessmentWorktree.name,
    })
    .from(assessmentSessionEvent)
    .leftJoin(
      assessmentWorktree,
      eq(assessmentWorktree.id, assessmentSessionEvent.worktreeId),
    )
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        filter.source === null
          ? undefined
          : eq(assessmentSessionEvent.source, filter.source),
        filter.kind === null
          ? undefined
          : eq(assessmentSessionEvent.kind, filter.kind),
      ),
    )
    .orderBy(
      desc(assessmentSessionEvent.occurredAt),
      desc(assessmentSessionEvent.receivedAt),
      desc(assessmentSessionEvent.id),
    )
    .limit(WORKBENCH_SESSION_EVENT_PAGE_SIZE)
    .offset(offset);

  const events = eventRows.flatMap((eventRow, index): SessionEventView[] => {
    const source = toSessionEventSource(eventRow.source);
    const kind = toAssessmentSessionEventKind(eventRow.kind);
    if (source === null || kind === null) return [];

    return [
      {
        id: eventRow.id,
        sequence: matchingCount - (offset + index),
        kind,
        source,
        occurredAt: eventRow.occurredAt,
        receivedAt: eventRow.receivedAt,
        worktreeName: eventRow.worktreeName,
        payload: eventRow.payload,
      },
    ];
  });

  return { events, counts, totalCount, matchingCount, page, pageCount };
}
