import { and, eq, inArray } from "drizzle-orm";
import type { StoredEvalIncident } from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentEvalIncident } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListEvalIncidentsInput = {
  runId: string;
  attempt: number;
  /** Only these keys; every incident of the attempt when omitted. */
  keys?: readonly string[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Sorted by the key's number, not as text, so `X10` comes after `X9`.
/** One attempt's stored incidents in key order. */
export async function listEvalIncidents({
  runId,
  attempt,
  keys,
  database = db,
}: ListEvalIncidentsInput): Promise<StoredEvalIncident[]> {
  const rows = await database
    .select({
      key: assessmentEvalIncident.key,
      startedAt: assessmentEvalIncident.startedAt,
      endedAt: assessmentEvalIncident.endedAt,
      evidence: assessmentEvalIncident.evidence,
      recording: assessmentEvalIncident.recording,
      answers: assessmentEvalIncident.answers,
    })
    .from(assessmentEvalIncident)
    .where(
      and(
        eq(assessmentEvalIncident.runId, runId),
        eq(assessmentEvalIncident.attempt, attempt),
        keys === undefined
          ? undefined
          : inArray(assessmentEvalIncident.key, [...keys]),
      ),
    );
  return rows.toSorted(
    (left, right) => Number(left.key.slice(1)) - Number(right.key.slice(1)),
  );
}
