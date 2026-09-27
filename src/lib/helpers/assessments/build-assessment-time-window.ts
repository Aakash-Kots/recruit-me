import {
  AssessmentFormat,
  AssessmentStatus,
  AssessmentTimeWindowKind,
} from "@/lib/enums/assessments";
import type {
  AssessmentTimeWindow,
  BuildAssessmentTimeWindowInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowBounds = {
  kind: AssessmentTimeWindowKind;
  startAt: Date;
  endAt: Date;
  markerAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DAY_MS = 24 * 60 * 60 * 1000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The working window opens where the due date is counted from: acceptance for a
// take-home, Start for a timed assessment. Never the first commit.
function resolveWindowBounds({
  assessment,
  now,
}: BuildAssessmentTimeWindowInput): WindowBounds | null {
  const { status, format, milestones, dueAt, invitationExpiresAt } = assessment;
  const { submittedAt } = milestones;
  const windowOpenedAt =
    format === AssessmentFormat.Timed
      ? milestones.startedAt
      : milestones.acceptedAt;

  switch (status) {
    case AssessmentStatus.Invited:
      return invitationExpiresAt === null
        ? null
        : {
            kind: AssessmentTimeWindowKind.Invitation,
            startAt: milestones.invitedAt,
            endAt: invitationExpiresAt,
            markerAt: now,
          };
    case AssessmentStatus.Accepted:
    case AssessmentStatus.InProgress:
      return windowOpenedAt === null || dueAt === null
        ? null
        : {
            kind: AssessmentTimeWindowKind.Working,
            startAt: windowOpenedAt,
            endAt: dueAt,
            markerAt: now,
          };
    case AssessmentStatus.Submitted:
    case AssessmentStatus.Completed:
      return windowOpenedAt === null || dueAt === null || submittedAt === null
        ? null
        : {
            kind: AssessmentTimeWindowKind.Delivered,
            startAt: windowOpenedAt,
            endAt: dueAt,
            markerAt: submittedAt,
          };
    default:
      return null;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Lay an assessment's live deadline out as a bar, or null when it has none to show. */
export function buildAssessmentTimeWindow(
  input: BuildAssessmentTimeWindowInput,
): AssessmentTimeWindow | null {
  const bounds = resolveWindowBounds(input);
  if (bounds === null) return null;

  const { kind, startAt, endAt, markerAt } = bounds;
  const spanMs = endAt.getTime() - startAt.getTime();
  if (spanMs <= 0) return null;

  const toFraction = (at: Date) =>
    Math.min(1, Math.max(0, (at.getTime() - startAt.getTime()) / spanMs));
  const elapsedMs = Math.max(0, markerAt.getTime() - startAt.getTime());
  // Rounded because a due date is snapped up to the hour, so a 7-day window
  // spans a few minutes over seven days.
  const dayCount = Math.max(1, Math.round(spanMs / DAY_MS));

  return {
    kind,
    format: input.assessment.format,
    startAt,
    endAt,
    markerAt,
    elapsedFraction: toFraction(markerAt),
    isOverrun: markerAt > endAt,
    pullRequestFractions:
      kind === AssessmentTimeWindowKind.Invitation
        ? []
        : input.pullRequestOpenedAts.map(toFraction).toSorted((a, b) => a - b),
    dayNumber: Math.min(dayCount, Math.floor(elapsedMs / DAY_MS) + 1),
    dayCount,
  };
}
