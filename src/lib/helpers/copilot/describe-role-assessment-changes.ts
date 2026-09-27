import {
  ASSESSMENT_ENVIRONMENT_LABELS,
  ASSESSMENT_FORMAT_LABELS,
} from "@/lib/constants/assessments";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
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
// that differ only there read as no change. Evals compare as a set.
/** Each setting that differs between two role assessment settings, as the clauses of one request; empty when they match. */
export function describeRoleAssessmentChanges({
  from,
  to,
}: RoleAssessmentSettingsChange): string[] {
  const isTimed = to.format === AssessmentFormat.Timed;
  const isEvalsUnchanged =
    from.enabledEvals.length === to.enabledEvals.length &&
    to.enabledEvals.every((entry) => from.enabledEvals.includes(entry));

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
    from.deadlineDays === to.deadlineDays
      ? null
      : `give ${pluralize(to.deadlineDays, "day")} to submit`,
    from.environment === to.environment
      ? null
      : `run it on ${ASSESSMENT_ENVIRONMENT_LABELS[to.environment].toLowerCase()}`,
    isEvalsUnchanged
      ? null
      : to.enabledEvals.length === 0
        ? "run no evals"
        : `run these evals: ${to.enabledEvals.map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label).join(", ")}`,
  ].filter((change) => change !== null);
}
