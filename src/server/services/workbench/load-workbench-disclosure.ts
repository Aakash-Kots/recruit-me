import { asc, eq } from "drizzle-orm";
import type {
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { resolveWorkbenchDisclosure } from "@/lib/helpers/workbench/resolve-workbench-disclosure";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import { toWorkbenchPromptView } from "@/lib/helpers/workbench/to-workbench-prompt-view";
import type {
  PromptSubmittedPayload,
  WorkbenchDisclosure,
  WorkbenchSessionSummary,
} from "@/lib/types/workbench";
import { loadLatestReasoningSnapshot } from "@/server/services/workbench/load-latest-reasoning-snapshot";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentAgentSession,
  assessmentPrompt,
  assessmentSandbox,
  assessmentSessionEvent,
  assessmentWorkbenchMetrics,
  assessmentWorktree,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadWorkbenchDisclosureInput = {
  assessmentId: string;
  audience: DashboardAudience;
  status: AssessmentStatus;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The stored rollup already holds every number the panel renders; the timeline
// and viewer need the prompt rows and session list beside it. The audience break
// lives in the pure resolver, which attaches those only on the released arm.
/** Read an assessment's stored rollup, prompts, and sessions, resolved for one audience. */
export async function loadWorkbenchDisclosure({
  assessmentId,
  audience,
  status,
  database = dbRead,
}: LoadWorkbenchDisclosureInput): Promise<WorkbenchDisclosure> {
  const [metricsRow, sandboxRow, promptRows, sessionRows, reasoning] =
    await Promise.all([
      database
        .select()
        .from(assessmentWorkbenchMetrics)
        .where(eq(assessmentWorkbenchMetrics.assessmentId, assessmentId))
        .limit(1),
      database
        .select({ id: assessmentSandbox.id })
        .from(assessmentSandbox)
        .where(eq(assessmentSandbox.assessmentId, assessmentId))
        .limit(1),
      database
        .select({
          prompt: assessmentPrompt,
          payload: assessmentSessionEvent.payload,
          occurredAt: assessmentSessionEvent.occurredAt,
        })
        .from(assessmentPrompt)
        .innerJoin(
          assessmentSessionEvent,
          eq(assessmentSessionEvent.id, assessmentPrompt.sessionEventId),
        )
        .where(eq(assessmentPrompt.assessmentId, assessmentId))
        .orderBy(
          asc(assessmentSessionEvent.occurredAt),
          asc(assessmentPrompt.id),
        ),
      // Closed sessions included: the viewer reads history, not live state.
      database
        .select({
          session: assessmentAgentSession,
          worktreeName: assessmentWorktree.name,
        })
        .from(assessmentAgentSession)
        .leftJoin(
          assessmentWorktree,
          eq(assessmentWorktree.id, assessmentAgentSession.worktreeId),
        )
        .where(eq(assessmentAgentSession.assessmentId, assessmentId))
        .orderBy(asc(assessmentAgentSession.createdAt)),
      loadLatestReasoningSnapshot({ assessmentId, database }),
    ]);

  const sessions: WorkbenchSessionSummary[] = sessionRows.map(
    ({ session, worktreeName }) => ({
      id: session.id,
      worktreeId: session.worktreeId,
      worktreeName,
      title: session.title,
      status: toAgentSessionStatus(session.status),
      turnCount: session.turnCount,
      inputTokens: session.inputTokens,
      outputTokens: session.outputTokens,
      reportedCostNanoUsd: session.reportedCostNanoUsd,
      createdAt: session.createdAt,
      lastMessageAt: session.lastMessageAt,
    }),
  );

  return resolveWorkbenchDisclosure({
    audience,
    status,
    metrics: metricsRow[0] ?? null,
    hasSandbox: sandboxRow.length > 0,
    prompts: promptRows.map(({ prompt, payload, occurredAt }) =>
      toWorkbenchPromptView({
        prompt,
        // A prompt row only ever references a prompt_submitted event.
        payload: payload as PromptSubmittedPayload,
        occurredAt,
      }),
    ),
    sessions,
    reasoning,
  });
}
