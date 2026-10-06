import { and, count, eq, max, ne } from "drizzle-orm";
import type {
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { AgentTurnOutcome, CaptureScopeKind } from "@/lib/enums/capture";
import {
  CaptureViewSourceKind,
  WorkingWithAiKind,
} from "@/lib/enums/capture-query";
import { resolveWorkingWithAiKind } from "@/lib/helpers/capture-query/resolve-working-with-ai-kind";
import { toCaptureMetricValues } from "@/lib/helpers/capture-query/to-capture-metric-values";
import { toWorkingWithAiCoverage } from "@/lib/helpers/capture-query/to-working-with-ai-coverage";
import { toWorkingWithAiPrompts } from "@/lib/helpers/capture-query/to-working-with-ai-prompts";
import { toCaptureConfigChange } from "@/lib/helpers/harness/to-capture-config-change";
import type {
  LatestReadyRecord,
  WorkingWithAi,
} from "@/lib/types/capture-query";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  agentTurn,
  assessmentRepository,
  captureScope,
  captureStream,
} from "@/server/db/schema";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";
import { findLatestReadyRecord } from "@/server/services/capture-query/find-latest-ready-record";
import { loadCaptureView } from "@/server/services/capture-query/load-capture-view";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadWorkingWithAiInput = {
  assessmentId: string;
  audience: DashboardAudience;
  status: AssessmentStatus;
  database?: DbOrTransaction;
};

type LoadInProgressWorkingWithAiInput = {
  scopeId: string;
  lastEventAt: Date | null;
  database: DbOrTransaction;
};

type LoadAvailableWorkingWithAiInput = {
  assessmentId: string;
  record: LatestReadyRecord;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A live attempt's prompt count so far, read off L1 as the projector keeps it. */
async function loadInProgressWorkingWithAi({
  scopeId,
  lastEventAt,
  database,
}: LoadInProgressWorkingWithAiInput): Promise<WorkingWithAi> {
  const [turns] = await database
    .select({ promptCount: count() })
    .from(agentTurn)
    .where(
      and(
        eq(agentTurn.scopeId, scopeId),
        ne(agentTurn.outcome, AgentTurnOutcome.Blocked),
      ),
    );
  return {
    kind: WorkingWithAiKind.InProgress,
    promptCount: turns?.promptCount ?? 0,
    lastEventAt,
  };
}

/** A ready record's frozen metrics, coverage and prompt timeline. */
async function loadAvailableWorkingWithAi({
  assessmentId,
  record,
  database,
}: LoadAvailableWorkingWithAiInput): Promise<WorkingWithAi> {
  const [view, [repository]] = await Promise.all([
    loadCaptureView({
      kind: CaptureViewSourceKind.Record,
      sessionRecordId: record.id,
      annotationRuns: [],
      database,
    }),
    database
      .select({
        captureConfigModifiedSha: assessmentRepository.captureConfigModifiedSha,
        captureConfigModifiedAt: assessmentRepository.captureConfigModifiedAt,
      })
      .from(assessmentRepository)
      .where(eq(assessmentRepository.assessmentId, assessmentId))
      .limit(1),
  ]);
  const bodies = await loadCaptureBodies({
    scopeId: view.scopeId,
    sha256s: view.rows.turns.map(({ promptSha256 }) => promptSha256),
    database,
  });

  return {
    kind: WorkingWithAiKind.Available,
    // With no runs named, the view holds only the record's rule rows.
    metrics: toCaptureMetricValues(view.annotations),
    coverage: toWorkingWithAiCoverage({
      disclosureVersion: view.meta.disclosureVersion,
      sources: view.sources,
      spans: view.rows.spans,
      captureConfigChange: repository
        ? toCaptureConfigChange(repository)
        : null,
    }),
    prompts: toWorkingWithAiPrompts({ turns: view.rows.turns, bodies }),
    recordBuiltAt: record.builtAt,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A live attempt shows a count and a timestamp, never metrics: only a ready
// record's frozen values are numbers a reviewer can compare across candidates.
/** Read how an attempt worked with AI, resolved for one audience from its capture scope. */
export async function loadWorkingWithAi({
  assessmentId,
  audience,
  status,
  database = dbRead,
}: LoadWorkingWithAiInput): Promise<WorkingWithAi> {
  const [scope] = await database
    .select({
      id: captureScope.id,
      streamCount: count(captureStream.id),
      lastEventAt: max(captureStream.lastEventAt),
    })
    .from(captureScope)
    .leftJoin(captureStream, eq(captureStream.scopeId, captureScope.id))
    .where(
      and(
        eq(captureScope.assessmentId, assessmentId),
        eq(captureScope.kind, CaptureScopeKind.Assessment),
      ),
    )
    .groupBy(captureScope.id)
    .limit(1);
  if (scope === undefined) return { kind: WorkingWithAiKind.NoCapture };

  const hasCapture = scope.streamCount > 0;
  const record = hasCapture
    ? await findLatestReadyRecord({ scopeId: scope.id, database })
    : null;
  const kind = resolveWorkingWithAiKind({
    audience,
    status,
    hasCapture,
    hasReadyRecord: record !== null,
  });

  if (kind === WorkingWithAiKind.InProgress) {
    return loadInProgressWorkingWithAi({
      scopeId: scope.id,
      lastEventAt: scope.lastEventAt,
      database,
    });
  }
  if (kind === WorkingWithAiKind.Available && record !== null) {
    return loadAvailableWorkingWithAi({ assessmentId, record, database });
  }
  // Available always has a record, so only the payload-free kinds reach here.
  return kind === WorkingWithAiKind.NoCapture ||
    kind === WorkingWithAiKind.PendingSubmission
    ? { kind }
    : { kind: WorkingWithAiKind.Processing };
}
