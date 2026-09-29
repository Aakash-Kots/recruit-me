import { and, eq, inArray } from "drizzle-orm";
import {
  EvalCitationKind,
  EvalEvidenceKind,
} from "@/lib/enums/assessment-evals";
import {
  AssessmentSessionEventKind,
  ReasoningEvidenceKind,
} from "@/lib/enums/workbench";
import { listAssessmentEvalMilestones } from "@/lib/helpers/assessment-evals/list-assessment-eval-milestones";
import { listRecordingObservationMoments } from "@/lib/helpers/recording-observations/list-recording-observation-moments";
import {
  parseEvalEvidenceKey,
  toEvalEvidenceKey,
} from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import {
  clipActivitySnippet,
  toFirstLineSnippet,
} from "@/lib/helpers/workbench/clip-activity-snippet";
import { renderTranscriptEntry } from "@/lib/helpers/workbench/render-transcript-entry";
import { toAssessmentSessionEventKind } from "@/lib/helpers/workbench/to-assessment-session-event-kind";
import type {
  AssessmentEvidenceResolution,
  EvalEvidenceRef,
} from "@/lib/types/assessment-evals";
import type { PromptSubmittedPayload } from "@/lib/types/workbench";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentCommit,
  assessmentPullRequest,
  assessmentRepository,
  assessmentSessionEvent,
} from "@/server/db/schema";
import { loadStoredRecordingObservations } from "@/server/services/recording-observations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveAssessmentEvidenceInput = {
  assessmentId: string;
  keys: readonly string[];
  /** The observed-workflow run whose `O:` keys are read; the latest one when omitted. */
  recordingRunId?: string;
  database?: DbOrTransaction;
};

type LookupEvidenceInput = {
  assessmentId: string;
  refs: EvalEvidenceRef[];
  database: DbOrTransaction;
};

type LookupRecordingMomentsInput = LookupEvidenceInput & {
  recordingRunId?: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The session events among `refs` recorded for the assessment, prompts carrying their text. */
async function lookupSessionEvents({
  assessmentId,
  refs,
  database,
}: LookupEvidenceInput): Promise<AssessmentEvidenceResolution[]> {
  const eventIds = refs.flatMap((ref) =>
    ref.kind === ReasoningEvidenceKind.SessionEvent ? [ref.eventId] : [],
  );
  if (eventIds.length === 0) return [];
  const rows = await database
    .select({
      id: assessmentSessionEvent.id,
      kind: assessmentSessionEvent.kind,
      occurredAt: assessmentSessionEvent.occurredAt,
      payload: assessmentSessionEvent.payload,
    })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        inArray(assessmentSessionEvent.id, eventIds),
      ),
    );
  return rows.flatMap((row): AssessmentEvidenceResolution[] => {
    const eventKind = toAssessmentSessionEventKind(row.kind);
    if (eventKind === null) return [];
    const key = toEvalEvidenceKey({ kind: ReasoningEvidenceKind.SessionEvent, eventId: row.id });
    return eventKind === AssessmentSessionEventKind.PromptSubmitted
      ? [
          {
            kind: EvalCitationKind.Prompt,
            key,
            eventId: row.id,
            text: clipActivitySnippet((row.payload as PromptSubmittedPayload).text),
            occurredAt: row.occurredAt,
          },
        ]
      : [{ kind: EvalCitationKind.Event, key, eventKind, occurredAt: row.occurredAt }];
  });
}

/** The commits among `refs` stored on the assessment's repository. */
async function lookupCommits({
  assessmentId,
  refs,
  database,
}: LookupEvidenceInput): Promise<AssessmentEvidenceResolution[]> {
  const shas = refs.flatMap((ref) => (ref.kind === ReasoningEvidenceKind.Commit ? [ref.sha] : []));
  if (shas.length === 0) return [];
  const rows = await database
    .select({ sha: assessmentCommit.sha, message: assessmentCommit.message })
    .from(assessmentCommit)
    .innerJoin(
      assessmentRepository,
      eq(assessmentRepository.id, assessmentCommit.assessmentRepositoryId),
    )
    .where(
      and(
        eq(assessmentRepository.assessmentId, assessmentId),
        inArray(assessmentCommit.sha, shas),
      ),
    );
  return rows.map(({ sha, message }) => ({
    kind: EvalCitationKind.Commit,
    key: toEvalEvidenceKey({ kind: ReasoningEvidenceKind.Commit, sha }),
    sha,
    subject: toFirstLineSnippet(message),
  }));
}

// The session join is the scoping: a crafted `M:` key naming another
// assessment's session never resolves.
/** The agent messages among `refs` whose session belongs to the assessment, as one line each. */
async function lookupAgentMessages({
  assessmentId,
  refs,
  database,
}: LookupEvidenceInput): Promise<AssessmentEvidenceResolution[]> {
  const messageRefs = refs.flatMap((ref) =>
    ref.kind === ReasoningEvidenceKind.AgentMessage ? [ref] : [],
  );
  if (messageRefs.length === 0) return [];
  const rows = await database
    .select({
      agentSessionId: assessmentAgentMessage.agentSessionId,
      ordinal: assessmentAgentMessage.ordinal,
      payload: assessmentAgentMessage.payload,
    })
    .from(assessmentAgentMessage)
    .innerJoin(
      assessmentAgentSession,
      eq(assessmentAgentSession.id, assessmentAgentMessage.agentSessionId),
    )
    .where(
      and(
        eq(assessmentAgentSession.assessmentId, assessmentId),
        inArray(assessmentAgentMessage.agentSessionId, [
          ...new Set(messageRefs.map((ref) => ref.agentSessionId)),
        ]),
        inArray(assessmentAgentMessage.ordinal, [
          ...new Set(messageRefs.map((ref) => ref.ordinal)),
        ]),
      ),
    );
  return rows.map(({ agentSessionId, ordinal, payload }) => ({
    kind: EvalCitationKind.Message,
    key: toEvalEvidenceKey({ kind: ReasoningEvidenceKind.AgentMessage, agentSessionId, ordinal }),
    snippet: renderTranscriptEntry(payload),
  }));
}

/** The pull requests among `refs` stored on the assessment's repository. */
async function lookupPullRequests({
  assessmentId,
  refs,
  database,
}: LookupEvidenceInput): Promise<AssessmentEvidenceResolution[]> {
  const numbers = refs.flatMap((ref) =>
    ref.kind === EvalEvidenceKind.PullRequest ? [ref.number] : [],
  );
  if (numbers.length === 0) return [];
  const rows = await database
    .select({ number: assessmentPullRequest.number, title: assessmentPullRequest.title })
    .from(assessmentPullRequest)
    .innerJoin(
      assessmentRepository,
      eq(assessmentRepository.id, assessmentPullRequest.assessmentRepositoryId),
    )
    .where(
      and(
        eq(assessmentRepository.assessmentId, assessmentId),
        inArray(assessmentPullRequest.number, numbers),
      ),
    );
  return rows.map(({ number, title }) => ({
    kind: EvalCitationKind.PullRequest,
    key: toEvalEvidenceKey({ kind: EvalEvidenceKind.PullRequest, number }),
    number,
    title,
  }));
}

/** The milestones the assessment has reached, when any `T:` key asks for one. */
async function lookupMilestones({
  assessmentId,
  refs,
  database,
}: LookupEvidenceInput): Promise<AssessmentEvidenceResolution[]> {
  if (!refs.some((ref) => ref.kind === EvalEvidenceKind.Milestone)) return [];
  const [row] = await database
    .select({
      invitedAt: assessment.invitedAt,
      acceptedAt: assessment.acceptedAt,
      startBy: assessment.startBy,
      startedAt: assessment.startedAt,
      dueAt: assessment.dueAt,
      submittedAt: assessment.submittedAt,
    })
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);
  if (row === undefined) return [];
  return listAssessmentEvalMilestones(row).map(({ milestone, at }) => ({
    kind: EvalCitationKind.Milestone,
    key: toEvalEvidenceKey({ kind: EvalEvidenceKind.Milestone, milestone }),
    milestone,
    at,
  }));
}

/** The recording moments among `refs` in the observed-workflow run's current observations. */
async function lookupRecordingMoments({
  assessmentId,
  refs,
  recordingRunId,
  database,
}: LookupRecordingMomentsInput): Promise<AssessmentEvidenceResolution[]> {
  if (!refs.some((ref) => ref.kind === EvalEvidenceKind.RecordingMoment)) return [];
  const { windows } = await loadStoredRecordingObservations({
    assessmentId,
    runId: recordingRunId,
    database,
  });
  return listRecordingObservationMoments(windows).map(({ key, at, label }) => ({
    kind: EvalCitationKind.RecordingMoment,
    key,
    at,
    label,
  }));
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every lookup is scoped to the assessment or its repository, so a key naming
// real evidence of another assessment is as unresolved as an invented one.
/** What each evidence key names in the assessment, in the order asked, unresolved when nothing. */
export async function resolveAssessmentEvidence({
  assessmentId,
  keys,
  recordingRunId,
  database = dbRead,
}: ResolveAssessmentEvidenceInput): Promise<AssessmentEvidenceResolution[]> {
  const parsed = keys.map((key) => ({ key, ref: parseEvalEvidenceKey(key) }));
  const input = {
    assessmentId,
    refs: parsed.flatMap(({ ref }) => (ref === null ? [] : [ref])),
    database,
  };

  const found = await Promise.all([
    lookupSessionEvents(input),
    lookupCommits(input),
    lookupAgentMessages(input),
    lookupPullRequests(input),
    lookupMilestones(input),
    lookupRecordingMoments({ ...input, recordingRunId }),
  ]);
  const byKey = new Map(found.flat().map((resolution) => [resolution.key, resolution]));

  return parsed.map(({ key, ref }): AssessmentEvidenceResolution => {
    const resolution = ref === null ? undefined : byKey.get(toEvalEvidenceKey(ref));
    return resolution === undefined
      ? { kind: EvalCitationKind.Unresolved, key }
      : { ...resolution, key };
  });
}
