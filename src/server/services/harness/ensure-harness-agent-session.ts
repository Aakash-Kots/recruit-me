import { and, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  HARNESS_MAX_SESSIONS_PER_ASSESSMENT,
  HARNESS_MAX_SUBAGENTS_PER_SESSION,
} from "@/lib/constants/harness";
import { WORKBENCH_DEFAULT_SESSION_TITLE } from "@/lib/constants/workbench";
import { AgentSessionStatus } from "@/lib/enums/workbench";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import type { HarnessSessionInput } from "@/lib/schemas";
import { type DbOrTransaction } from "@/server/db/client";
import {
  assessmentAgentSession,
  assessmentCodeEdit,
  assessmentSessionEvent,
} from "@/server/db/schema";
import type { AssessmentAgentSession } from "@/server/db/types";
import { ensureHarnessWorktree } from "@/server/services/harness/ensure-harness-worktree";
import { ensureDefaultWorktree } from "@/server/services/workbench/ensure-default-worktree";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EnsureHarnessAgentSessionInput = {
  assessmentId: string;
  session: HarnessSessionInput;
  database: DbOrTransaction;
};

type FindHarnessAgentSessionInput = {
  assessmentId: string;
  providerSessionId: string;
  agentId: string | null;
  database: DbOrTransaction;
};

type InsertHarnessAgentSessionInput = EnsureHarnessAgentSessionInput & {
  agentId: string | null;
};

type BindHarnessAgentSessionInput = {
  assessmentId: string;
  agentSession: AssessmentAgentSession;
  session: HarnessSessionInput;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function findHarnessAgentSession({
  assessmentId,
  providerSessionId,
  agentId,
  database,
}: FindHarnessAgentSessionInput): Promise<AssessmentAgentSession | null> {
  const [row] = await database
    .select()
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        eq(assessmentAgentSession.providerSessionId, providerSessionId),
        agentId === null
          ? isNull(assessmentAgentSession.agentId)
          : eq(assessmentAgentSession.agentId, agentId),
      ),
    )
    .limit(1);
  return row ?? null;
}

// Each cap stops a runaway hook minting rows without bound; a batch over it is
// still accepted, just without this session's rows.
async function insertHarnessAgentSession({
  assessmentId,
  session,
  agentId,
  database,
}: InsertHarnessAgentSessionInput): Promise<AssessmentAgentSession | null> {
  if (agentId !== null) {
    const parent = await ensureHarnessAgentSession({
      assessmentId,
      session: { ...session, agentId: undefined, agentType: undefined },
      database,
    });
    if (!parent) return null;

    const [childCount] = await database
      .select({ value: count() })
      .from(assessmentAgentSession)
      .where(eq(assessmentAgentSession.parentAgentSessionId, parent.id));
    if ((childCount?.value ?? 0) >= HARNESS_MAX_SUBAGENTS_PER_SESSION) {
      return null;
    }

    const [inserted] = await database
      .insert(assessmentAgentSession)
      .values({
        assessmentId,
        worktreeId: parent.worktreeId,
        provider: session.provider,
        providerSessionId: session.providerSessionId,
        agentId,
        agentType: session.agentType ?? null,
        parentAgentSessionId: parent.id,
        status: AgentSessionStatus.Idle,
        title: session.agentType ?? WORKBENCH_DEFAULT_SESSION_TITLE,
      })
      // The only other unique key is the random id, so an untargeted do-nothing
      // arbitrates on the provider-session index, which is an expression Drizzle cannot name.
      .onConflictDoNothing()
      .returning();
    return inserted ?? null;
  }

  // Sub-agents are excluded so a fan-out can never lock the candidate out of
  // starting a session of their own.
  const [sessionCount] = await database
    .select({ value: count() })
    .from(assessmentAgentSession)
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        isNull(assessmentAgentSession.parentAgentSessionId),
      ),
    );
  if ((sessionCount?.value ?? 0) >= HARNESS_MAX_SESSIONS_PER_ASSESSMENT) {
    return null;
  }

  const worktree = session.gitContext
    ? await ensureHarnessWorktree({
        assessmentId,
        gitContext: session.gitContext,
        worktreePath: session.worktreePath,
        database,
      })
    : await ensureDefaultWorktree({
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
    .onConflictDoNothing()
    .returning();
  return inserted ?? null;
}

// A session's first hooks land before its first snapshot names the real git
// worktree, so a session that turns out to live elsewhere moves there with its
// children and everything they recorded.
async function bindHarnessAgentSession({
  assessmentId,
  agentSession,
  session,
  database,
}: BindHarnessAgentSessionInput): Promise<AssessmentAgentSession> {
  if (!session.gitContext || agentSession.parentAgentSessionId !== null) {
    return agentSession;
  }
  const worktree = await ensureHarnessWorktree({
    assessmentId,
    gitContext: session.gitContext,
    worktreePath: session.worktreePath,
    database,
  });
  if (worktree.id === agentSession.worktreeId) return agentSession;

  const movedSessions = await database
    .update(assessmentAgentSession)
    .set({ worktreeId: worktree.id })
    .where(
      or(
        eq(assessmentAgentSession.id, agentSession.id),
        eq(assessmentAgentSession.parentAgentSessionId, agentSession.id),
      ),
    )
    .returning({ id: assessmentAgentSession.id });
  const movedSessionIds = movedSessions.map((moved) => moved.id);
  await database
    .update(assessmentSessionEvent)
    .set({ worktreeId: worktree.id })
    .where(inArray(assessmentSessionEvent.agentSessionId, movedSessionIds));
  await database
    .update(assessmentCodeEdit)
    .set({ worktreeId: worktree.id })
    .where(inArray(assessmentCodeEdit.agentSessionId, movedSessionIds));
  return { ...agentSession, worktreeId: worktree.id };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The lock is per (assessment, provider session, agent) so two first hooks for one
// session serialize; a child takes its parent's lock first, so no two can deadlock.
/** Upsert the agent session a hook or pushed batch names, or null when a cap is reached. */
export async function ensureHarnessAgentSession({
  assessmentId,
  session,
  database,
}: EnsureHarnessAgentSessionInput): Promise<AssessmentAgentSession | null> {
  const agentId = session.agentId ?? null;
  if (agentId !== null) {
    await database.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`${assessmentId}:${session.providerSessionId}:`}))`,
    );
  }
  await database.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`${assessmentId}:${session.providerSessionId}:${agentId ?? ""}`}))`,
  );

  const existing = await findHarnessAgentSession({
    assessmentId,
    providerSessionId: session.providerSessionId,
    agentId,
    database,
  });

  // A resumed session, or an in-process teammate's next message, was closed;
  // record-agent-transcript skips rollups for closed sessions, so reopen it first.
  if (existing) {
    if (toAgentSessionStatus(existing.status) !== AgentSessionStatus.Closed) {
      return bindHarnessAgentSession({
        assessmentId,
        agentSession: existing,
        session,
        database,
      });
    }
    const [reopened] = await database
      .update(assessmentAgentSession)
      .set({ status: AgentSessionStatus.Idle, closedAt: null })
      .where(eq(assessmentAgentSession.id, existing.id))
      .returning();
    return bindHarnessAgentSession({
      assessmentId,
      agentSession: reopened ?? existing,
      session,
      database,
    });
  }

  const inserted = await insertHarnessAgentSession({
    assessmentId,
    session,
    agentId,
    database,
  });
  if (inserted) return inserted;

  // The lock makes a conflict unreachable in practice, so a null here is almost
  // always a cap; the reselect keeps the return honest either way.
  return findHarnessAgentSession({
    assessmentId,
    providerSessionId: session.providerSessionId,
    agentId,
    database,
  });
}
