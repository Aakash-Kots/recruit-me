import { and, eq, inArray } from "drizzle-orm";
import {
  EvalCitationKind,
  EvalEvidenceKind,
} from "@/lib/enums/assessment-evals";
import { listAssessmentEvalMilestones } from "@/lib/helpers/assessment-evals/list-assessment-eval-milestones";
import {
  parseEvalEvidenceKey,
  toEvalEvidenceKey,
} from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import { toFirstLineSnippet } from "@/lib/helpers/workbench/clip-activity-snippet";
import type {
  AssessmentEvidenceResolution,
  EvalEvidenceRef,
} from "@/lib/types/assessment-evals";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentCommit,
  assessmentPullRequest,
  assessmentRepository,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveGithubEvidenceInput = {
  assessmentId: string;
  keys: readonly string[];
  database?: DbOrTransaction;
};

type LookupEvidenceInput = {
  assessmentId: string;
  refs: EvalEvidenceRef[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The commits among `refs` stored on the assessment's repository. */
async function lookupCommits({
  assessmentId,
  refs,
  database,
}: LookupEvidenceInput): Promise<AssessmentEvidenceResolution[]> {
  const shas = refs.flatMap((ref) =>
    ref.kind === EvalEvidenceKind.Commit ? [ref.sha] : [],
  );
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
    key: toEvalEvidenceKey({ kind: EvalEvidenceKind.Commit, sha }),
    sha,
    subject: toFirstLineSnippet(message),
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
    .select({
      number: assessmentPullRequest.number,
      title: assessmentPullRequest.title,
    })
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

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Every lookup is scoped to the assessment or its repository, so a key naming
// real evidence of another assessment is as unresolved as an invented one.
/** What each `C:`, `P:` or `T:` key names in the assessment, in the order asked, unresolved when nothing. */
export async function resolveGithubEvidence({
  assessmentId,
  keys,
  database = dbRead,
}: ResolveGithubEvidenceInput): Promise<AssessmentEvidenceResolution[]> {
  const parsed = keys.map((key) => ({ key, ref: parseEvalEvidenceKey(key) }));
  const input = {
    assessmentId,
    refs: parsed.flatMap(({ ref }) => (ref === null ? [] : [ref])),
    database,
  };

  const found = await Promise.all([
    lookupCommits(input),
    lookupPullRequests(input),
    lookupMilestones(input),
  ]);
  const byKey = new Map(
    found.flat().map((resolution) => [resolution.key, resolution]),
  );

  return parsed.map(({ key, ref }): AssessmentEvidenceResolution => {
    const resolution =
      ref === null ? undefined : byKey.get(toEvalEvidenceKey(ref));
    return resolution === undefined
      ? { kind: EvalCitationKind.Unresolved, key }
      : { ...resolution, key };
  });
}
