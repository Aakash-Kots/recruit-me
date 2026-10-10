import { eq, sql } from "drizzle-orm";
import { toAssessmentFormat } from "@/lib/helpers/assessments/to-assessment-format";
import {
  toIncidentWindow,
  toStoredIncidentWindow,
} from "@/lib/helpers/eval-incidents/incident-clips";
import type {
  IncidentWindowPlan,
  SteeringAttemptTiming,
  StoredIncidentWindowEntry,
  ToStoredIncidentWindowsInput,
} from "@/lib/types/eval-incidents";
import type { DbOrTransaction } from "@/server/db/client";
import { sessionRecord } from "@/server/db/schema";
import { loadRecordMetrics } from "@/server/services/capture-query/load-record-metrics";
import { listEvalIncidents } from "@/server/services/eval-incidents/list-eval-incidents";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadSteeringAttemptTimingInput = {
  sessionRecordId: string;
  database: DbOrTransaction;
};

type LoadIncidentWindowsInput = {
  runId: string;
  attempt: number;
  sessionRecordId: string;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Reads three fields out of the record's meta, so a report never loads the
// whole frozen record to place incidents against the deadline.
/** When a session record's attempt ran, or null when the record isn't built. */
export async function loadSteeringAttemptTiming({
  sessionRecordId,
  database,
}: LoadSteeringAttemptTimingInput): Promise<SteeringAttemptTiming | null> {
  const [row] = await database
    .select({
      format: sql<string | null>`${sessionRecord.record}->'meta'->>'format'`,
      startedAt: sql<
        string | null
      >`${sessionRecord.record}->'meta'->>'startedAt'`,
      dueAt: sql<string | null>`${sessionRecord.record}->'meta'->>'dueAt'`,
    })
    .from(sessionRecord)
    .where(eq(sessionRecord.id, sessionRecordId))
    .limit(1);
  if (row === undefined || row.format === null || row.startedAt === null) {
    return null;
  }
  return {
    format: toAssessmentFormat(row.format),
    startedAt: new Date(row.startedAt),
    dueAt: row.dueAt === null ? null : new Date(row.dueAt),
  };
}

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
    windows: incidents.map((incident) =>
      toIncidentWindow({ incident, record }),
    ),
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
