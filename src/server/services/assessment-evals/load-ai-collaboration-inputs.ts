import { and, eq, inArray } from "drizzle-orm";
import { HARNESS_EDIT_LEDGER_SINCE_DISCLOSURE_VERSION } from "@/lib/constants/harness";
import { AiCollaborationDigestScope } from "@/lib/enums/assessment-evals";
import {
  type AssessmentDisclosureVersion,
  AssessmentEnvironment,
} from "@/lib/enums/assessments";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { summarizeAgentEditRetention } from "@/lib/helpers/assessment-evals/summarize-agent-edit-retention";
import { summarizeAiCollaborationTurns } from "@/lib/helpers/assessment-evals/summarize-ai-collaboration-turns";
import { resolveDisclosureVersion } from "@/lib/helpers/assessments/resolve-disclosure-version";
import { requireCodeAssessment } from "@/lib/helpers/assessments/require-code-assessment";
import { toCodeEditOrigin } from "@/lib/helpers/harness/to-code-edit-origin";
import { toCodeEditStatus } from "@/lib/helpers/harness/to-code-edit-status";
import type {
  AgentEditRetentionSummary,
  AiCollaborationDigestedSession,
  AiCollaborationInputs,
  AiCollaborationSessionCounts,
  AiCollaborationSessionOutcome,
  AiCollaborationTurnFeatureSummary,
} from "@/lib/types/assessment-evals";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAiCollaborationDigest,
  roleAssessment,
  assessmentCodeEdit,
  assessmentSessionEvent,
  assessmentActivityMetrics,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadAiCollaborationInputsInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  /** Every session the run tried to digest. */
  sessions: AiCollaborationSessionOutcome[];
  sessionCounts: AiCollaborationSessionCounts;
  database?: DbOrTransaction;
};

type LoadSessionDigestsInput = {
  runId: string;
  attempt: number;
  sessions: AiCollaborationSessionOutcome[];
  database: DbOrTransaction;
};

type LoadTurnFeaturesInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type LoadAgentEditRetentionInput = {
  assessmentId: string;
  disclosureVersion: AssessmentDisclosureVersion;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TURN_FEATURE_EVENT_KINDS = [
  AssessmentSessionEventKind.PromptSubmitted,
  AssessmentSessionEventKind.AgentToolUsed,
  AssessmentSessionEventKind.AgentTurnInterrupted,
  AssessmentSessionEventKind.AgentTurnFailed,
  AssessmentSessionEventKind.TerminalCommandExecuted,
  AssessmentSessionEventKind.DiffFileViewed,
  AssessmentSessionEventKind.DiffPanelDwell,
  AssessmentSessionEventKind.FileSaved,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The session digests this run attempt stored, in the order the sessions were digested. */
async function loadSessionDigests({
  runId,
  attempt,
  sessions,
  database,
}: LoadSessionDigestsInput): Promise<AiCollaborationDigestedSession[]> {
  const rows = await database
    .select({
      agentSessionId: assessmentAiCollaborationDigest.agentSessionId,
      digest: assessmentAiCollaborationDigest.digest,
    })
    .from(assessmentAiCollaborationDigest)
    .where(
      and(
        eq(assessmentAiCollaborationDigest.runId, runId),
        eq(assessmentAiCollaborationDigest.attempt, attempt),
        eq(
          assessmentAiCollaborationDigest.scope,
          AiCollaborationDigestScope.Session,
        ),
      ),
    );
  const digestBySessionId = new Map(
    rows.map((row) => [row.agentSessionId, row.digest]),
  );
  return sessions.flatMap((session) => {
    const digest = digestBySessionId.get(session.agentSessionId);
    return digest === undefined ? [] : [{ ...session, digest }];
  });
}

/** Count every prompted session's turns from the assessment's captured events. */
async function loadTurnFeatures({
  assessmentId,
  database,
}: LoadTurnFeaturesInput): Promise<AiCollaborationTurnFeatureSummary> {
  const rows = await database
    .select({
      id: assessmentSessionEvent.id,
      kind: assessmentSessionEvent.kind,
      worktreeId: assessmentSessionEvent.worktreeId,
      agentSessionId: assessmentSessionEvent.agentSessionId,
      payload: assessmentSessionEvent.payload,
      occurredAt: assessmentSessionEvent.occurredAt,
      receivedAt: assessmentSessionEvent.receivedAt,
    })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        inArray(assessmentSessionEvent.kind, TURN_FEATURE_EVENT_KINDS),
      ),
    );
  // The one cast, as the reasoning slice makes it: ingest validated every
  // payload against the per-kind union the column type cannot narrow into.
  return summarizeAiCollaborationTurns(
    rows as unknown as ReasoningSliceEvent[],
  );
}

/** Summarize the edit ledger an own-harness assessment captured. */
async function loadAgentEditRetention({
  assessmentId,
  disclosureVersion,
  database,
}: LoadAgentEditRetentionInput): Promise<AgentEditRetentionSummary> {
  const rows = await database
    .select({
      origin: assessmentCodeEdit.origin,
      status: assessmentCodeEdit.status,
      path: assessmentCodeEdit.path,
      patch: assessmentCodeEdit.patch,
      patchTruncated: assessmentCodeEdit.patchTruncated,
      linesAdded: assessmentCodeEdit.linesAdded,
      proposedAt: assessmentCodeEdit.proposedAt,
      resolvedAt: assessmentCodeEdit.resolvedAt,
      createdAt: assessmentCodeEdit.createdAt,
    })
    .from(assessmentCodeEdit)
    .where(eq(assessmentCodeEdit.assessmentId, assessmentId));

  return summarizeAgentEditRetention({
    rows: rows.map(
      ({ origin, status, proposedAt, resolvedAt, createdAt, ...row }) => ({
        ...row,
        origin: toCodeEditOrigin(origin),
        status: toCodeEditStatus(status),
        occurredAt: resolvedAt ?? proposedAt ?? createdAt,
      }),
    ),
    disclosureVersion,
  });
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Loaded inside the judge step so digests and features never cross a step
// boundary. Only the digests are citable; everything else here is context.
/** Load the session digests, turn features, brief, metrics and edit retention the judge reads. */
export async function loadAiCollaborationInputs({
  runId,
  attempt,
  assessmentId,
  sessions,
  sessionCounts,
  database = db,
}: LoadAiCollaborationInputsInput): Promise<AiCollaborationInputs> {
  const [[row], [metrics], digests, turnFeatures] = await Promise.all([
    database
      .select({
        briefTitle: roleAssessment.title,
        briefBody: roleAssessment.body,
        kind: assessment.kind,
        environment: assessment.environment,
        disclosureVersion: assessment.disclosureVersion,
      })
      .from(assessment)
      .innerJoin(
        roleAssessment,
        eq(roleAssessment.id, assessment.roleAssessmentId),
      )
      .where(eq(assessment.id, assessmentId))
      .limit(1),
    database
      .select({
        interruptCount: assessmentActivityMetrics.interruptCount,
        failedTurnCount: assessmentActivityMetrics.failedTurnCount,
        diffReviewMs: assessmentActivityMetrics.diffReviewMs,
        reviewAfterTurnRate: assessmentActivityMetrics.reviewAfterTurnRate,
        subagentCount: assessmentActivityMetrics.subagentCount,
        permissionPromptCount: assessmentActivityMetrics.permissionPromptCount,
        compactionCount: assessmentActivityMetrics.compactionCount,
        planModePromptCount: assessmentActivityMetrics.planModePromptCount,
        rejectedEditCount: assessmentActivityMetrics.rejectedEditCount,
        modifiedEditCount: assessmentActivityMetrics.modifiedEditCount,
      })
      .from(assessmentActivityMetrics)
      .where(eq(assessmentActivityMetrics.assessmentId, assessmentId))
      .limit(1),
    loadSessionDigests({ runId, attempt, sessions, database }),
    loadTurnFeatures({ assessmentId, database }),
  ]);

  if (row === undefined) throw new AssessmentNotFoundError();
  const { environment } = requireCodeAssessment(row);
  const disclosureVersion = resolveDisclosureVersion(row.disclosureVersion);
  const hasEditLedger =
    environment === AssessmentEnvironment.OwnHarness &&
    disclosureVersion >= HARNESS_EDIT_LEDGER_SINCE_DISCLOSURE_VERSION;

  return {
    briefTitle: row.briefTitle,
    briefBody: row.briefBody,
    environment,
    digests,
    metrics: metrics ?? null,
    turnFeatures,
    editRetention: hasEditLedger
      ? await loadAgentEditRetention({
          assessmentId,
          disclosureVersion,
          database,
        })
      : null,
    coverage: {
      ...sessionCounts,
      undigestedSessionCount: sessions.length - digests.length,
      undigestedWindowCount: digests.reduce(
        (total, session) =>
          total +
          session.windowCount +
          session.omittedWindowCount -
          session.digestedWindowCount,
        0,
      ),
    },
  };
}
