import { and, eq, inArray } from "drizzle-orm";
import { EvalEvidenceKind } from "@/lib/enums/assessment-evals";
import { ReasoningEvidenceKind } from "@/lib/enums/workbench";
import { listAssessmentEvalMilestones } from "@/lib/helpers/assessment-evals/list-assessment-eval-milestones";
import { listRecordingObservationMoments } from "@/lib/helpers/recording-observations/list-recording-observation-moments";
import {
  parseEvalEvidenceKey,
  toEvalEvidenceKey,
} from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import type { EvalEvidenceRef } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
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

type ResolveEvalEvidenceKeysInput = {
  assessmentId: string;
  keys: string[];
  /** The observed-workflow run whose `O:` keys count; the latest one when omitted. */
  recordingRunId?: string;
  database?: DbOrTransaction;
};

type FindEvidenceInput = {
  assessmentId: string;
  refs: EvalEvidenceRef[];
  database: DbOrTransaction;
};

type FindRecordingMomentKeysInput = FindEvidenceInput & {
  recordingRunId?: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The keys of the commits among `refs` stored on the assessment's repository. */
async function findCommitKeys({ assessmentId, refs, database }: FindEvidenceInput): Promise<string[]> {
  const shas = refs.flatMap((ref) => (ref.kind === ReasoningEvidenceKind.Commit ? [ref.sha] : []));
  if (shas.length === 0) return [];
  const rows = await database
    .select({ sha: assessmentCommit.sha })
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
  return rows.map(({ sha }) => toEvalEvidenceKey({ kind: ReasoningEvidenceKind.Commit, sha }));
}

/** The keys of the pull requests among `refs` stored on the assessment's repository. */
async function findPullRequestKeys({
  assessmentId,
  refs,
  database,
}: FindEvidenceInput): Promise<string[]> {
  const numbers = refs.flatMap((ref) =>
    ref.kind === EvalEvidenceKind.PullRequest ? [ref.number] : [],
  );
  if (numbers.length === 0) return [];
  const rows = await database
    .select({ number: assessmentPullRequest.number })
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
  return rows.map(({ number }) =>
    toEvalEvidenceKey({ kind: EvalEvidenceKind.PullRequest, number }),
  );
}

/** The keys of the milestones the assessment has reached. */
async function findMilestoneKeys({
  assessmentId,
  refs,
  database,
}: FindEvidenceInput): Promise<string[]> {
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
  return listAssessmentEvalMilestones(row).map(({ milestone }) =>
    toEvalEvidenceKey({ kind: EvalEvidenceKind.Milestone, milestone }),
  );
}

/** The keys of the session events among `refs` recorded for the assessment. */
async function findSessionEventKeys({
  assessmentId,
  refs,
  database,
}: FindEvidenceInput): Promise<string[]> {
  const eventIds = refs.flatMap((ref) =>
    ref.kind === ReasoningEvidenceKind.SessionEvent ? [ref.eventId] : [],
  );
  if (eventIds.length === 0) return [];
  const rows = await database
    .select({ id: assessmentSessionEvent.id })
    .from(assessmentSessionEvent)
    .where(
      and(
        eq(assessmentSessionEvent.assessmentId, assessmentId),
        inArray(assessmentSessionEvent.id, eventIds),
      ),
    );
  return rows.map(({ id }) =>
    toEvalEvidenceKey({ kind: ReasoningEvidenceKind.SessionEvent, eventId: id }),
  );
}

// The session join is the scoping: a crafted `M:` key naming another
// assessment's session never resolves.
/** The keys of the agent messages among `refs` whose session belongs to the assessment. */
async function findAgentMessageKeys({
  assessmentId,
  refs,
  database,
}: FindEvidenceInput): Promise<string[]> {
  const messageRefs = refs.flatMap((ref) =>
    ref.kind === ReasoningEvidenceKind.AgentMessage ? [ref] : [],
  );
  if (messageRefs.length === 0) return [];
  const rows = await database
    .select({
      agentSessionId: assessmentAgentMessage.agentSessionId,
      ordinal: assessmentAgentMessage.ordinal,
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
  return rows.map(({ agentSessionId, ordinal }) =>
    toEvalEvidenceKey({ kind: ReasoningEvidenceKind.AgentMessage, agentSessionId, ordinal }),
  );
}

// An `O:` key is only an index into a stored observation, so the run's current
// attempt is what gives it meaning.
/** The keys of the recording moments among `refs` in the observed-workflow run's observations. */
async function findRecordingMomentKeys({
  assessmentId,
  refs,
  recordingRunId,
  database,
}: FindRecordingMomentKeysInput): Promise<string[]> {
  if (!refs.some((ref) => ref.kind === EvalEvidenceKind.RecordingMoment)) return [];
  const { windows } = await loadStoredRecordingObservations({
    assessmentId,
    runId: recordingRunId,
    database,
  });
  return listRecordingObservationMoments(windows).map(({ key }) => key);
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every lookup is scoped to the assessment or its repository, so a key that
// names real evidence of another assessment is as unresolved as an invented one.
/** The keys among `keys` that name no evidence of this assessment, malformed keys included. */
export async function resolveEvalEvidenceKeys({
  assessmentId,
  keys,
  recordingRunId,
  database = db,
}: ResolveEvalEvidenceKeysInput): Promise<string[]> {
  const refs = keys.flatMap((key) => {
    const ref = parseEvalEvidenceKey(key);
    return ref === null ? [] : [ref];
  });
  const input = { assessmentId, refs, database };

  const found = await Promise.all([
    findCommitKeys(input),
    findPullRequestKeys(input),
    findMilestoneKeys(input),
    findSessionEventKeys(input),
    findAgentMessageKeys(input),
    findRecordingMomentKeys({ ...input, recordingRunId }),
  ]);
  const foundKeys = new Set(found.flat());

  return keys.filter((key) => !foundKeys.has(key));
}
