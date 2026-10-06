import { and, eq, min, sum } from "drizzle-orm";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { toCaptureConfigChange } from "@/lib/helpers/harness/to-capture-config-change";
import type { HarnessActivity } from "@/lib/types/harness";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentRepository,
  captureScope,
  captureStream,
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
        eventCount: sum(captureStream.eventCount).mapWith(Number),
        firstActivityAt: min(captureStream.firstEventAt),
      })
      .from(captureStream)
      .innerJoin(captureScope, eq(captureScope.id, captureStream.scopeId))
      .where(
        and(
          eq(captureScope.assessmentId, assessmentId),
          eq(captureScope.kind, CaptureScopeKind.Assessment),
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
