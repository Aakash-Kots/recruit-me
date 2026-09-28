import { eq } from "drizzle-orm";
import { resolveFollowUpExpiresAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-expires-at";
import { sumFollowUpSuggestedMinutes } from "@/lib/helpers/assessment-follow-ups/summarize-pinned-follow-up";
import { toAssessmentFollowUpStatus } from "@/lib/helpers/assessment-follow-ups/to-assessment-follow-up-status";
import type { FollowUpQuestionSnapshot } from "@/lib/schemas";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import type { DbOrTransaction } from "@/server/db/client";
import { assessmentFollowUp } from "@/server/db/schema";
import type { Assessment, AssessmentFollowUp } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindFollowUpInput = {
  assessmentId: string;
  database: DbOrTransaction;
};

type BuildFollowUpFinalDiffStorageKeyInput = {
  assessmentId: string;
  followUpId: string;
};

type ToAssessmentFollowUpSummaryInput = {
  followUp: AssessmentFollowUp;
  /** The attempt's pinned questions; an opened follow-up always has them. */
  questions: FollowUpQuestionSnapshot;
};

type ReadFollowUpSummaryInput = {
  assessment: Assessment;
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Not scoped to a user or workspace: callers reach it through an assessment
// they already authorised.
/** An assessment's follow-up, or null when it has none opened. */
export async function findFollowUpByAssessmentId({
  assessmentId,
  database,
}: FindFollowUpInput): Promise<AssessmentFollowUp | null> {
  const [row] = await database
    .select()
    .from(assessmentFollowUp)
    .where(eq(assessmentFollowUp.assessmentId, assessmentId))
    .limit(1);

  return row ?? null;
}

/** An assessment's follow-up, locked until the transaction ends. */
export async function lockFollowUpByAssessmentId({
  assessmentId,
  database,
}: FindFollowUpInput): Promise<AssessmentFollowUp | null> {
  const [row] = await database
    .select()
    .from(assessmentFollowUp)
    .where(eq(assessmentFollowUp.assessmentId, assessmentId))
    .limit(1)
    .for("update");

  return row ?? null;
}

// Built from server-held ids only, so no client value decides where the bytes land.
/** The bucket key a follow-up's edits against the submitted commit are stored under. */
export function buildFollowUpFinalDiffStorageKey({
  assessmentId,
  followUpId,
}: BuildFollowUpFinalDiffStorageKeyInput): string {
  return `assessment-follow-ups/${assessmentId}/${followUpId}/final.diff`;
}

/** An opened follow-up as the candidate card and the company header read it. */
export function toAssessmentFollowUpSummary({
  followUp,
  questions,
}: ToAssessmentFollowUpSummaryInput): AssessmentFollowUpSummary {
  const status = toAssessmentFollowUpStatus(followUp.status);
  const totalSuggestedMinutes = sumFollowUpSuggestedMinutes(questions);
  return {
    status,
    dueAt: followUp.dueAt,
    expiresAt: resolveFollowUpExpiresAt({
      status,
      dueAt: followUp.dueAt,
      startedAt: followUp.startedAt,
      totalSuggestedMinutes,
    }),
    consentedAt: followUp.consentedAt,
    startedAt: followUp.startedAt,
    completedAt: followUp.completedAt,
    questionCount: questions.length,
    totalSuggestedMinutes,
  };
}

/** The follow-up a submission opened, as the detail pages and the person page read it. */
export async function readFollowUpSummary({
  assessment: row,
  database,
}: ReadFollowUpSummaryInput): Promise<AssessmentFollowUpSummary | null> {
  const followUp = await findFollowUpByAssessmentId({
    assessmentId: row.id,
    database,
  });
  if (!followUp) return null;
  return toAssessmentFollowUpSummary({
    followUp,
    questions: row.followUpQuestions ?? [],
  });
}
