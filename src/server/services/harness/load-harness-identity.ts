import { and, desc, eq, gte, max } from "drizzle-orm";
import {
  HARNESS_RECENT_AGENT_WRITES_LIMIT,
  HARNESS_RECENT_AGENT_WRITES_WINDOW_MS,
} from "@/lib/constants/harness";
import {
  AssessmentSessionEventKind,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import type { HarnessIdentity } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessmentSessionEvent } from "@/server/db/schema";
import { ensureDefaultWorktree } from "@/server/services/workbench/ensure-default-worktree";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadHarnessIdentityInput = {
  assessmentId: string;
  /** The extension's workspace folder, stamped as the worktree path when first seen. */
  cwd?: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Only an agent's own edits and writes race a manual save; a read or search never
// lands on disk, so those tool kinds can never be a save the extension suppresses.
const AGENT_WRITE_TOOL_KINDS: readonly WorkbenchToolKind[] = [
  WorkbenchToolKind.FileEdit,
  WorkbenchToolKind.FileWrite,
];

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The editor extension has no agent session and does not know the server's
// worktree ids, so it reads the one worktree here (created if this is an
// extension-only assessment) and the turn context it anchors diff review on.
/** Resolve the worktree and turn context the editor extension stamps its events with. */
export async function loadHarnessIdentity({
  assessmentId,
  cwd,
  database = db,
}: LoadHarnessIdentityInput): Promise<HarnessIdentity> {
  const writesCutoff = new Date(
    Date.now() - HARNESS_RECENT_AGENT_WRITES_WINDOW_MS,
  );

  const [worktree, [turnRow], toolRows] = await Promise.all([
    ensureDefaultWorktree({ assessmentId, path: cwd, database }),
    database
      .select({ lastTurnCompletedAt: max(assessmentSessionEvent.occurredAt) })
      .from(assessmentSessionEvent)
      .where(
        and(
          eq(assessmentSessionEvent.assessmentId, assessmentId),
          eq(
            assessmentSessionEvent.kind,
            AssessmentSessionEventKind.AgentTurnCompleted,
          ),
        ),
      ),
    database
      .select({
        payload: assessmentSessionEvent.payload,
        occurredAt: assessmentSessionEvent.occurredAt,
      })
      .from(assessmentSessionEvent)
      .where(
        and(
          eq(assessmentSessionEvent.assessmentId, assessmentId),
          eq(
            assessmentSessionEvent.kind,
            AssessmentSessionEventKind.AgentToolUsed,
          ),
          gte(assessmentSessionEvent.occurredAt, writesCutoff),
        ),
      )
      .orderBy(desc(assessmentSessionEvent.occurredAt))
      .limit(HARNESS_RECENT_AGENT_WRITES_LIMIT * 5),
  ]);

  const recentAgentFileWrites = toolRows
    .flatMap((row) => {
      const { payload } = row;
      return "toolKind" in payload &&
        "path" in payload &&
        AGENT_WRITE_TOOL_KINDS.includes(payload.toolKind) &&
        payload.path !== null
        ? [{ path: payload.path, at: row.occurredAt.toISOString() }]
        : [];
    })
    .slice(0, HARNESS_RECENT_AGENT_WRITES_LIMIT);

  const lastTurn = turnRow?.lastTurnCompletedAt ?? null;

  return {
    assessmentId,
    worktreeId: worktree.id,
    lastTurnCompletedAt: lastTurn === null ? null : new Date(lastTurn).toISOString(),
    recentAgentFileWrites,
  };
}
