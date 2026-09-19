import { count, eq } from "drizzle-orm";
import { toSessionEventSource } from "@/lib/helpers/workbench/to-session-event-source";
import type { SessionEventSourceCount } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentSessionEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CountAssessmentEventsBySourceInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The rollup reads this to know which sources reported, so a field a source never
// sent nulls out instead of reading as a self-reported zero; the connect card
// reads the harness bucket as its "events received" count.
/** Count an assessment's stored session events grouped by source, straight from the table. */
export async function countAssessmentEventsBySource({
  assessmentId,
  database = dbRead,
}: CountAssessmentEventsBySourceInput): Promise<SessionEventSourceCount[]> {
  const countRows = await database
    .select({ source: assessmentSessionEvent.source, count: count() })
    .from(assessmentSessionEvent)
    .where(eq(assessmentSessionEvent.assessmentId, assessmentId))
    .groupBy(assessmentSessionEvent.source);

  return countRows.flatMap((countRow): SessionEventSourceCount[] => {
    const source = toSessionEventSource(countRow.source);
    return source === null ? [] : [{ source, count: countRow.count }];
  });
}
