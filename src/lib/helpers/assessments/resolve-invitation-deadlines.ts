import { TZDate } from "@date-fns/tz";
import { addDays } from "date-fns";
import {
  ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS,
} from "@/lib/constants/assessments";
import {
  AssessmentDueBeforeInvitationExpiryError,
  AssessmentInvitationExpiryInvalidError,
} from "@/lib/errors/assessments";
import { roundUpToZonedHour } from "@/lib/helpers/assessments/round-up-to-zoned-hour";
import type {
  InvitationDeadlines,
  ResolveInvitationDeadlinesInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Bounds are checked against the rounded expiry; the maximum is rounded too, so
// picking exactly 30 days out is never refused for the minutes rounding adds.
/** Round and validate an invitation's expiry and optional due date. */
export function resolveInvitationDeadlines({
  requestedExpiresAt,
  requestedDueAt,
  timeZone,
  now,
}: ResolveInvitationDeadlinesInput): InvitationDeadlines {
  const expiresAt = roundUpToZonedHour({
    instant: requestedExpiresAt,
    timeZone,
  });

  const minExpiresAt = addDays(
    new TZDate(now, timeZone),
    ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS,
  );
  const maxExpiresAt = roundUpToZonedHour({
    instant: addDays(
      new TZDate(now, timeZone),
      ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS,
    ),
    timeZone,
  });

  if (
    expiresAt.getTime() < minExpiresAt.getTime() ||
    expiresAt.getTime() > maxExpiresAt.getTime()
  ) {
    throw new AssessmentInvitationExpiryInvalidError();
  }

  const dueAt =
    requestedDueAt === null
      ? null
      : roundUpToZonedHour({ instant: requestedDueAt, timeZone });

  if (dueAt !== null && dueAt.getTime() < expiresAt.getTime()) {
    throw new AssessmentDueBeforeInvitationExpiryError();
  }

  return { expiresAt, dueAt };
}
