import type { KeyedIncident } from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalIncident } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InsertEvalIncidentsInput = {
  runId: string;
  attempt: number;
  incidents: readonly KeyedIncident[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The record is frozen and the keys come from a total sort, so a replayed build
// produces the same keys and inserts nothing new.
/** Store one attempt's keyed incidents, skipping any key it already holds. */
export async function insertEvalIncidents({
  runId,
  attempt,
  incidents,
  database = db,
}: InsertEvalIncidentsInput): Promise<void> {
  if (incidents.length === 0) return;
  await database
    .insert(assessmentEvalIncident)
    .values(
      incidents.map((incident) => ({
        runId,
        attempt,
        key: incident.key,
        kind: incident.kind,
        startedAt: incident.startedAt,
        endedAt: incident.endedAt,
        sessionId: incident.sessionId,
        codeChangeIds: incident.codeChangeIds,
        codeIssueId: incident.codeIssueId,
        evidence: incident.evidence,
      })),
    )
    .onConflictDoNothing({
      target: [
        assessmentEvalIncident.runId,
        assessmentEvalIncident.attempt,
        assessmentEvalIncident.key,
      ],
    });
}
