import { and, count, eq, sql } from "drizzle-orm";
import { HARNESS_MAX_SESSIONS_PER_ASSESSMENT } from "@/lib/constants/harness";
import { WORKBENCH_DEFAULT_SESSION_TITLE } from "@/lib/constants/workbench";
import { AgentSessionStatus } from "@/lib/enums/workbench";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import type { HarnessSessionInput } from "@/lib/schemas";
import { type DbOrTransaction } from "@/server/db/client";
import { assessmentAgentSession } from "@/server/db/schema";
import type { AssessmentAgentSession } from "@/server/db/types";
import { ensureDefaultWorktree } from "@/server/services/workbench/ensure-default-worktree";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnsureHarnessAgentSessionInput = {
  assessmentId: string;
  session: HarnessSessionInput;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The advisory lock is per (assessment, provider session) so two first hooks for
// one unknown session serialize instead of both missing the reselect and both
// inserting; it must run inside the caller's transaction to be held for the write.
/** Upsert the agent session a pushed batch names, or null when the assessment is at its cap. */
export async function ensureHarnessAgentSession({
  assessmentId,
  session,
  database,
}: EnsureHarnessAgentSessionInput): Promise<AssessmentAgentSession | null> {
  await database.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`${assessmentId}:${session.providerSessionId}`}))`,
  );

  const [existing] = await database
    .select()
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        eq(assessmentAgentSession.providerSessionId, session.providerSessionId),
      ),
    )
    .limit(1);

  // A resumed session was closed; record-agent-transcript skips status and title
  // rollups for closed sessions, so it must be reopened before its rows land.
  if (existing) {
    if (toAgentSessionStatus(existing.status) !== AgentSessionStatus.Closed) {
      return existing;
    }
    const [reopened] = await database
      .update(assessmentAgentSession)
      .set({ status: AgentSessionStatus.Idle, closedAt: null })
      .where(eq(assessmentAgentSession.id, existing.id))
      .returning();
    return reopened ?? existing;
  }

  // The cap stops a runaway hook from minting sessions without bound; a batch
  // over it is still accepted, just without this session's rows.
  const [sessionCount] = await database
    .select({ value: count() })
    .from(assessmentAgentSession)
    .where(eq(assessmentAgentSession.assessmentId, assessmentId));
  if ((sessionCount?.value ?? 0) >= HARNESS_MAX_SESSIONS_PER_ASSESSMENT) {
    return null;
  }

  const worktree = await ensureDefaultWorktree({
    assessmentId,
    path: session.worktreePath,
    database,
  });

  const [inserted] = await database
    .insert(assessmentAgentSession)
    .values({
      assessmentId,
      worktreeId: worktree.id,
      provider: session.provider,
      providerSessionId: session.providerSessionId,
      status: AgentSessionStatus.Idle,
      title: WORKBENCH_DEFAULT_SESSION_TITLE,
    })
    .onConflictDoNothing({
      target: [
        assessmentAgentSession.assessmentId,
        assessmentAgentSession.providerSessionId,
      ],
      // The arbiter is the partial unique index, so its predicate is required.
      where: sql`${assessmentAgentSession.providerSessionId} is not null`,
    })
    .returning();

  if (inserted) return inserted;

  // The lock makes a conflict here unreachable in practice; reselect keeps the
  // return honest rather than trusting that.
  const [row] = await database
    .select()
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        eq(assessmentAgentSession.providerSessionId, session.providerSessionId),
      ),
    )
    .limit(1);

  return row ?? null;
}
