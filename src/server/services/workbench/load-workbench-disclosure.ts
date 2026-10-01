import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION } from "@/lib/constants/harness";
import type {
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { ClaudeConfigChangeSource } from "@/lib/enums/harness";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { toCaptureConfigChange } from "@/lib/helpers/harness/to-capture-config-change";
import { toAgentProviderKind } from "@/lib/helpers/workbench/to-agent-provider-kind";
import { resolveWorkbenchDisclosure } from "@/lib/helpers/workbench/resolve-workbench-disclosure";
import { toAgentSessionStatus } from "@/lib/helpers/workbench/to-agent-session-status";
import type { MidSessionSettingsChange } from "@/lib/types/harness";
import type {
  AgentConfigChangedPayload,
  WorkbenchDisclosure,
  WorkbenchSessionSummary,
} from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentSession,
  assessmentRepository,
  assessmentSessionEvent,
  assessmentActivityMetrics,
  assessmentWorktree,
} from "@/server/db/schema";
import { listWorkbenchPromptViews } from "@/server/services/workbench/list-workbench-prompt-views";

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
// and viewer need the prompts and session list beside it. The audience break
// lives in the pure resolver, which attaches those only on the released arm.
/** Read an assessment's stored rollup, prompts, and sessions, resolved for one audience. */
export async function loadWorkbenchDisclosure({
  assessmentId,
  audience,
  status,
  database = dbRead,
}: LoadWorkbenchDisclosureInput): Promise<WorkbenchDisclosure> {
  const [
    metricsRow,
    sessionEventRow,
    prompts,
    sessionRows,
    repositoryRow,
    settingsChangeRow,
    disclosureRow,
    keyedWorktreeRow,
  ] = await Promise.all([
    database
      .select()
      .from(assessmentActivityMetrics)
      .where(eq(assessmentActivityMetrics.assessmentId, assessmentId))
      .limit(1),
    // Any stored event means the assessment has begun reporting; an own-harness
    // assessment never has a sandbox row, so activity is the honest probe.
    database
      .select({ id: assessmentSessionEvent.id })
      .from(assessmentSessionEvent)
      .where(eq(assessmentSessionEvent.assessmentId, assessmentId))
      .limit(1),
    listWorkbenchPromptViews({ assessmentId, database }),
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
    database
      .select({
        captureConfigModifiedSha: assessmentRepository.captureConfigModifiedSha,
        captureConfigModifiedAt: assessmentRepository.captureConfigModifiedAt,
      })
      .from(assessmentRepository)
      .where(eq(assessmentRepository.assessmentId, assessmentId))
      .limit(1),
    // The earliest change is the one that matters: every later event was
    // captured under settings the candidate had already edited.
    database
      .select({ payload: assessmentSessionEvent.payload })
      .from(assessmentSessionEvent)
      .where(
        and(
          eq(assessmentSessionEvent.assessmentId, assessmentId),
          eq(
            assessmentSessionEvent.kind,
            AssessmentSessionEventKind.AgentConfigChanged,
          ),
          inArray(
            sql`${assessmentSessionEvent.payload}->>'source'`,
            Object.values(ClaudeConfigChangeSource),
          ),
        ),
      )
      .orderBy(asc(assessmentSessionEvent.occurredAt))
      .limit(1),
    database
      .select({ disclosureVersion: assessment.disclosureVersion })
      .from(assessment)
      .where(eq(assessment.id, assessmentId))
      .limit(1),
    // A key is stamped by the first snapshot to land, so a keyless assessment
    // never heard from the committed script.
    database
      .select({ id: assessmentWorktree.id })
      .from(assessmentWorktree)
      .where(
        and(
          eq(assessmentWorktree.assessmentId, assessmentId),
          isNotNull(assessmentWorktree.gitWorktreeKey),
        ),
      )
      .limit(1),
  ]);

  const sessions: WorkbenchSessionSummary[] = sessionRows.map(
    ({ session, worktreeName }) => ({
      id: session.id,
      worktreeId: session.worktreeId,
      worktreeName,
      title: session.title,
      status: toAgentSessionStatus(session.status),
      parentAgentSessionId: session.parentAgentSessionId,
      agentType: session.agentType,
      model: session.model,
      provider: toAgentProviderKind(session.provider),
      turnCount: session.turnCount,
      inputTokens: session.inputTokens,
      outputTokens: session.outputTokens,
      reportedCostNanoUsd: session.reportedCostNanoUsd,
      createdAt: session.createdAt,
      lastMessageAt: session.lastMessageAt,
    }),
  );

  const settingsChange = settingsChangeRow[0];
  // A config-changed row always carries a config-changed payload.
  const midSessionSettingsChange: MidSessionSettingsChange | null =
    settingsChange
      ? { path: (settingsChange.payload as AgentConfigChangedPayload).path }
      : null;

  const snapshotsUnavailable =
    resolveDisclosureVersion(disclosureRow[0]?.disclosureVersion ?? null) >=
      HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION &&
    sessions.some((session) => session.parentAgentSessionId === null) &&
    keyedWorktreeRow.length === 0;

  return resolveWorkbenchDisclosure({
    audience,
    status,
    metrics: metricsRow[0] ?? null,
    hasActivity:
      metricsRow.length > 0 ||
      sessionEventRow.length > 0 ||
      sessionRows.length > 0,
    prompts,
    sessions,
    captureConfigChange: repositoryRow[0]
      ? toCaptureConfigChange(repositoryRow[0])
      : null,
    midSessionSettingsChange,
    snapshotsUnavailable,
  });
}
