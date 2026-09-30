import { ASSESSMENT_ENVIRONMENT_LABELS } from "@/lib/constants/assessments";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { isInstrumentedEnvironment } from "@/lib/helpers/assessments/is-instrumented-environment";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { CodeReviewAssessmentContext } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** How the attempt was time-boxed, and how much of the box a timed candidate used. */
function renderFormat(context: CodeReviewAssessmentContext): string {
  if (context.format === AssessmentFormat.TakeHome) {
    return `Format: Take-home, about ${pluralize(context.expectedHours, "hour")} of expected effort; the candidate chose when to work.`;
  }
  const limit =
    context.timeLimitMinutes === null
      ? "Format: Timed."
      : `Format: Timed, ${context.timeLimitMinutes}-minute limit.`;
  return context.startedAt === null || context.submittedAt === null
    ? limit
    : `${limit} They used ${formatDurationMs(context.submittedAt.getTime() - context.startedAt.getTime())}.`;
}

// Only what the platform knows is stated: keys it handed out, or agent activity
// it recorded. Silence means unknown, not that no AI was used.
/** Where the candidate worked, and what AI help the platform knows they had. */
function renderEnvironment(context: CodeReviewAssessmentContext): string {
  return [
    `Environment: ${ASSESSMENT_ENVIRONMENT_LABELS[context.environment]}.`,
    ...(context.aiKeyProviders.length > 0
      ? ["The company gave them AI model keys."]
      : []),
    ...(isInstrumentedEnvironment(context.environment)
      ? ["Their AI agent activity was recorded."]
      : []),
  ].join(" ");
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Every field is set by the company or the platform, never the candidate, so the
// block can sit in the trusted user turn.
/** The `<assessment>` block telling the reviewer the role, stack, format and conditions of one attempt. */
export function renderCodeReviewAssessmentContext(
  context: CodeReviewAssessmentContext,
): string {
  return [
    "<assessment>",
    `Role: ${context.roleName}`,
    ...(context.stackTags.length > 0
      ? [`Stack: ${context.stackTags.join(", ")}`]
      : []),
    renderFormat(context),
    ...(context.collectionReason === AssessmentCollectionReason.TimeExpired
      ? [
          "Collected automatically when time ran out, so the last commit may be mid-change.",
        ]
      : []),
    renderEnvironment(context),
    "</assessment>",
  ].join("\n");
}
