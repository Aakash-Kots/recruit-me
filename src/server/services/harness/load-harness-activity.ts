import { and, count, eq, min } from "drizzle-orm";
import { SessionEventSource } from "@/lib/enums/workbench";
import type { HarnessActivity } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentSessionEvent } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadHarnessActivityInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Count an assessment's pushed harness events and find when the first one landed. */
export async function loadHarnessActivity({
  assessmentId,
  database = db,
}: LoadHarnessActivityInput): Promise<HarnessActivity> {
  const [row] = await database
    .select({
      eventCount: count(),
      firstActivityAt: min(assessmentSessionEvent.occurredAt),
    })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        eq(assessmentSessionEvent.source, SessionEventSource.Harness),
      ),
    );

  return {
    eventCount: row?.eventCount ?? 0,
    firstActivityAt: row?.firstActivityAt ?? null,
  };
}
