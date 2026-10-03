// Opens a capture scope for every accepted attempt and started follow-up that
// predates scopes, so their harness keeps authenticating once auth reads the
// scope. Safe to rerun: a subject that has a scope is skipped and never touched.
// Pass --dry-run to print the counts without writing.
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { parseArgs } from "node:util";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { resolveFollowUpClosedAt } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-closed-at";
import { sumFollowUpSuggestedMinutes } from "@/lib/helpers/assessment-follow-ups/summarize-pinned-follow-up";
import { db } from "@/server/db/client";
import {
  assessment,
  assessmentFollowUp,
  captureScope,
} from "@/server/db/schema";
import { createCaptureScope } from "@/server/services/capture/create-capture-scope";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClampEndedAtInput = {
  startedAt: Date;
  endedAt: Date | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The follow-up statuses after which a take records no more work. */
const ENDED_FOLLOW_UP_STATUSES: readonly string[] = [
  AssessmentFollowUpStatus.Completed,
  AssessmentFollowUpStatus.Expired,
];

/** The columns a scope copies off the attempt it belongs to. */
const ATTEMPT_COLUMNS = {
  organizationId: assessment.organizationId,
  candidateProfileId: assessment.candidateProfileId,
  roleAssessmentId: assessment.roleAssessmentId,
  disclosureVersion: assessment.disclosureVersion,
  recordingConsentVersion: assessment.recordingConsentVersion,
  followUpDisclosureVersion: assessment.followUpDisclosureVersion,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A milestone stamped before the scope's start would fail its ended-after-started
// check, so an out-of-order pair ends the scope the moment it starts.
/** The scope's end, never before its start. */
function clampEndedAt({ startedAt, endedAt }: ClampEndedAtInput): Date | null {
  if (endedAt === null) return null;
  return endedAt < startedAt ? startedAt : endedAt;
}

/** The later of two optional instants, or null when neither is set. */
function toLatestOf(first: Date | null, second: Date | null): Date | null {
  if (first === null) return second;
  if (second === null) return first;
  return first > second ? first : second;
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: { "dry-run": { type: "boolean" } },
  strict: true,
});
const isDryRun = values["dry-run"] === true;

const unscopedAssessments = await db
  .select({
    id: assessment.id,
    acceptedAt: assessment.acceptedAt,
    submittedAt: assessment.submittedAt,
    closedAt: assessment.closedAt,
    ...ATTEMPT_COLUMNS,
  })
  .from(assessment)
  .leftJoin(captureScope, eq(captureScope.assessmentId, assessment.id))
  .where(and(isNotNull(assessment.acceptedAt), isNull(captureScope.id)));

const unscopedFollowUps = await db
  .select({
    id: assessmentFollowUp.id,
    status: assessmentFollowUp.status,
    dueAt: assessmentFollowUp.dueAt,
    startedAt: assessmentFollowUp.startedAt,
    completedAt: assessmentFollowUp.completedAt,
    followUpQuestions: assessment.followUpQuestions,
    ...ATTEMPT_COLUMNS,
  })
  .from(assessmentFollowUp)
  .innerJoin(assessment, eq(assessment.id, assessmentFollowUp.assessmentId))
  .leftJoin(captureScope, eq(captureScope.followUpId, assessmentFollowUp.id))
  .where(and(isNotNull(assessmentFollowUp.startedAt), isNull(captureScope.id)));

console.log(
  `${unscopedAssessments.length} accepted assessments and ${unscopedFollowUps.length} started follow-ups have no capture scope.`,
);

if (isDryRun) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}

for (const row of unscopedAssessments) {
  if (row.acceptedAt === null) continue;
  await createCaptureScope({
    subject: { kind: CaptureScopeKind.Assessment, assessmentId: row.id },
    attempt: row,
    startedAt: row.acceptedAt,
    endedAt: clampEndedAt({
      startedAt: row.acceptedAt,
      endedAt: toLatestOf(row.submittedAt, row.closedAt),
    }),
  });
}

for (const row of unscopedFollowUps) {
  if (row.startedAt === null) continue;
  const endedAt = ENDED_FOLLOW_UP_STATUSES.includes(row.status)
    ? resolveFollowUpClosedAt({
        dueAt: row.dueAt,
        startedAt: row.startedAt,
        completedAt: row.completedAt,
        totalSuggestedMinutes: sumFollowUpSuggestedMinutes(
          row.followUpQuestions ?? [],
        ),
      })
    : null;
  await createCaptureScope({
    subject: { kind: CaptureScopeKind.FollowUp, followUpId: row.id },
    attempt: row,
    startedAt: row.startedAt,
    endedAt: clampEndedAt({ startedAt: row.startedAt, endedAt }),
  });
}

console.log(
  `Opened ${unscopedAssessments.length} assessment scopes and ${unscopedFollowUps.length} follow-up scopes.`,
);

export {};
