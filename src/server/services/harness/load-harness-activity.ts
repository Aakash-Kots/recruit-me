import { and, count, eq, min } from "drizzle-orm";
import { SessionEventSource } from "@/lib/enums/workbench";
import { toCaptureConfigChange } from "@/lib/helpers/harness/to-capture-config-change";
import type { HarnessActivity } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentRepository,
  assessmentSessionEvent,
} from "@/server/db/schema";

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

/** Count an assessment's pushed harness events and read its committed capture state. */
export async function loadHarnessActivity({
  assessmentId,
  database = db,
}: LoadHarnessActivityInput): Promise<HarnessActivity> {
  const [[row], [repository]] = await Promise.all([
    database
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
      ),
    database
      .select({
        captureSettingsSha: assessmentRepository.captureSettingsSha,
        captureConfigModifiedSha: assessmentRepository.captureConfigModifiedSha,
        captureConfigModifiedAt: assessmentRepository.captureConfigModifiedAt,
      })
      .from(assessmentRepository)
      .where(eq(assessmentRepository.assessmentId, assessmentId))
      .limit(1),
  ]);

  return {
    eventCount: row?.eventCount ?? 0,
    firstActivityAt: row?.firstActivityAt ?? null,
    captureSettingsSha: repository?.captureSettingsSha ?? null,
    captureConfigChange: repository ? toCaptureConfigChange(repository) : null,
  };
}
