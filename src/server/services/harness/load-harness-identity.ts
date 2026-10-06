import { and, desc, eq, gte, inArray, max } from "drizzle-orm";
import {
  CAPTURE_AGENT_CODE_CHANGE_ORIGINS,
  CAPTURE_LANDED_CODE_CHANGE_STATUSES,
} from "@/lib/constants/capture";
import {
  HARNESS_RECENT_AGENT_WRITES_LIMIT,
  HARNESS_RECENT_AGENT_WRITES_WINDOW_MS,
} from "@/lib/constants/harness";
import { AgentTurnOutcome } from "@/lib/enums/capture";
import type { HarnessIdentity } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { agentTurn, codeChange } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadHarnessIdentityInput = {
  assessmentId: string;
  /** The attempt's capture scope, which stands in for the one worktree the extension tags. */
  scopeId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Both reads see L1 as of the scope's last projection, a debounce behind the
// hook; that lag only shifts the post-turn and save-race boundaries slightly.
/** Resolve the worktree and turn context the editor extension stamps its events with. */
export async function loadHarnessIdentity({
  assessmentId,
  scopeId,
  database = db,
}: LoadHarnessIdentityInput): Promise<HarnessIdentity> {
  const writesCutoff = new Date(
    Date.now() - HARNESS_RECENT_AGENT_WRITES_WINDOW_MS,
  );

  const [[turnRow], writeRows] = await Promise.all([
    database
      .select({ lastTurnCompletedAt: max(agentTurn.endedAt) })
      .from(agentTurn)
      .where(
        and(
          eq(agentTurn.scopeId, scopeId),
          eq(agentTurn.outcome, AgentTurnOutcome.Completed),
        ),
      ),
    database
      .select({ path: codeChange.path, resolvedAt: codeChange.resolvedAt })
      .from(codeChange)
      .where(
        and(
          eq(codeChange.scopeId, scopeId),
          inArray(codeChange.origin, [...CAPTURE_AGENT_CODE_CHANGE_ORIGINS]),
          inArray(codeChange.status, [...CAPTURE_LANDED_CODE_CHANGE_STATUSES]),
          gte(codeChange.resolvedAt, writesCutoff),
        ),
      )
      .orderBy(desc(codeChange.resolvedAt))
      .limit(HARNESS_RECENT_AGENT_WRITES_LIMIT),
  ]);

  const lastTurn = turnRow?.lastTurnCompletedAt ?? null;

  return {
    assessmentId,
    worktreeId: scopeId,
    lastTurnCompletedAt:
      lastTurn === null ? null : new Date(lastTurn).toISOString(),
    recentAgentFileWrites: writeRows.flatMap((row) =>
      row.resolvedAt === null
        ? []
        : [{ path: row.path, at: row.resolvedAt.toISOString() }],
    ),
  };
}
