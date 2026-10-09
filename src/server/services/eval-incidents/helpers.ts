import { toIncidentWindow, toStoredIncidentWindow } from "@/lib/helpers/eval-incidents/incident-clips";
import type {
  IncidentWindowPlan,
  StoredIncidentWindowEntry,
  ToStoredIncidentWindowsInput,
} from "@/lib/types/eval-incidents";
import type { DbOrTransaction } from "@/server/db/client";
import { loadRecordMetrics } from "@/server/services/capture-query/load-record-metrics";
import { listEvalIncidents } from "@/server/services/eval-incidents/list-eval-incidents";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadIncidentWindowsInput = {
  runId: string;
  attempt: number;
  sessionRecordId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every step reloads from keys: the record is frozen, so each one cuts the same
// windows the step before it did.
/** An attempt's incidents and their windows, from its frozen session record. */
export async function loadIncidentWindows({
  runId,
  attempt,
  sessionRecordId,
  database,
}: LoadIncidentWindowsInput): Promise<IncidentWindowPlan> {
  const [incidents, { record }, metrics] = await Promise.all([
    listEvalIncidents({ runId, attempt, database }),
    loadSessionRecord({ sessionRecordId, database }),
    loadRecordMetrics({ sessionRecordId }),
  ]);
  return {
    incidents,
    record,
    metrics,
    windows: incidents.map((incident) => toIncidentWindow({ incident, record })),
  };
}

/** The stored window of each named incident in a plan, in key order. */
export function toStoredIncidentWindows({
  plan,
  keys,
}: ToStoredIncidentWindowsInput): StoredIncidentWindowEntry[] {
  return plan.windows
    .filter((window) => keys.includes(window.incidentKey))
    .map((window) => ({
      key: window.incidentKey,
      window: toStoredIncidentWindow({
        window,
        mediaCoverage: plan.record.mediaCoverage,
        metrics: plan.metrics,
      }),
    }));
}
