import { and, count, desc, eq } from "drizzle-orm";
import { ReasoningSnapshotStatus } from "@/lib/enums/workbench";
import type { ReasoningGraphView } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { assessmentReasoningSnapshot } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadLatestReasoningSnapshotInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The latest completed row is the whole graph so far; older rows are the audit
// series, and a pending or failed row is a run in flight the reader never sees.
/** Read an assessment's latest completed reasoning snapshot as the timeline view, or null. */
export async function loadLatestReasoningSnapshot({
  assessmentId,
  database = dbRead,
}: LoadLatestReasoningSnapshotInput): Promise<ReasoningGraphView | null> {
  const completed = and(
    eq(assessmentReasoningSnapshot.assessmentId, assessmentId),
    eq(assessmentReasoningSnapshot.status, ReasoningSnapshotStatus.Completed),
  );

  const [rows, countRows] = await Promise.all([
    database
      .select({
        graph: assessmentReasoningSnapshot.graph,
        narrative: assessmentReasoningSnapshot.narrative,
        openThreads: assessmentReasoningSnapshot.openThreads,
        isFinal: assessmentReasoningSnapshot.isFinal,
        carriedOverRemainder: assessmentReasoningSnapshot.carriedOverRemainder,
        completedAt: assessmentReasoningSnapshot.completedAt,
        createdAt: assessmentReasoningSnapshot.createdAt,
      })
      .from(assessmentReasoningSnapshot)
      .where(completed)
      .orderBy(desc(assessmentReasoningSnapshot.sequence))
      .limit(1),
    database
      .select({ value: count() })
      .from(assessmentReasoningSnapshot)
      .where(completed),
  ]);

  const latest = rows[0];
  if (!latest) return null;

  return {
    nodes: latest.graph.nodes,
    edges: latest.graph.edges,
    narrative: latest.narrative,
    openThreads: latest.openThreads,
    asOf: (latest.completedAt ?? latest.createdAt).toISOString(),
    isFinal: latest.isFinal,
    carriedOverRemainder: latest.carriedOverRemainder,
    snapshotCount: countRows[0]?.value ?? 0,
  };
}
