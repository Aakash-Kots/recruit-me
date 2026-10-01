import {
  ASSESSMENT_ENVIRONMENT_LABELS,
  ASSESSMENT_FORMAT_LABELS,
} from "@/lib/constants/assessments";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { areFollowUpQuestionsEqual } from "@/lib/helpers/assessments/are-follow-up-questions-equal";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { RoleAssessmentSettings } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentSettingsChange = {
  from: RoleAssessmentSettings;
  to: RoleAssessmentSettings;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A field the next format derives or drops is left out, so two normalised settings
// that differ only there read as no change. Evals compare as a set; adding a
// follow-up names its questions and window in the one clause.
/** Each setting that differs between two role assessment settings, as the clauses of one request; empty when they match. */
export function describeRoleAssessmentChanges({
  from,
  to,
}: RoleAssessmentSettingsChange): string[] {
  const isTimed = to.format === AssessmentFormat.Timed;
  const isEvalsUnchanged =
    from.enabledEvals.length === to.enabledEvals.length &&
    to.enabledEvals.every((entry) => from.enabledEvals.includes(entry));
  const isFollowUpAdded = !from.followUp.enabled && to.followUp.enabled;

  return [
    from.format === to.format
      ? null
      : `make it ${ASSESSMENT_FORMAT_LABELS[to.format].toLowerCase()}`,
    isTimed || from.expectedHours === to.expectedHours
      ? null
      : `expect ${pluralize(to.expectedHours, "hour")}`,
    !isTimed ||
    to.timeLimitMinutes === null ||
    from.timeLimitMinutes === to.timeLimitMinutes
      ? null
      : `allow ${pluralize(to.timeLimitMinutes, "minute")}`,
    !isTimed || from.startWindowHours === to.startWindowHours
      ? null
      : to.startWindowHours === null
        ? "let it start any time before the invitation lapses"
        : `require a start within ${describeStartWindow(to.startWindowHours)}`,
    !isTimed || from.screenRecordingRequired === to.screenRecordingRequired
      ? null
      : to.screenRecordingRequired
        ? "record the candidate's screen and mic"
        : "stop recording the candidate's screen",
    from.deadlineDays === to.deadlineDays
      ? null
      : `give ${pluralize(to.deadlineDays, "day")} to submit`,
    from.environment === to.environment || to.environment === null
      ? null
      : `run it on ${ASSESSMENT_ENVIRONMENT_LABELS[to.environment].toLowerCase()}`,
    isEvalsUnchanged
      ? null
      : to.enabledEvals.length === 0
        ? "run no evals"
        : `run these evals: ${to.enabledEvals.map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label).join(", ")}`,
    isFollowUpAdded
      ? `add a recorded follow-up of ${pluralize(to.followUp.questions.length, "question")} within ${describeStartWindow(to.followUp.windowHours)} of submitting`
      : null,
    from.followUp.enabled && !to.followUp.enabled
      ? "drop the recorded follow-up"
      : null,
    isFollowUpAdded || from.followUp.windowHours === to.followUp.windowHours
      ? null
      : `allow ${describeStartWindow(to.followUp.windowHours)} for the follow-up`,
    isFollowUpAdded ||
    areFollowUpQuestionsEqual(from.followUp.questions, to.followUp.questions)
      ? null
      : "rewrite the follow-up questions",
  ].filter((change) => change !== null);
}
