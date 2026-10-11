import { AI_KEY_PROVIDER_LABELS } from "@/lib/constants/ai-keys";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import {
  ASSESSMENT_ENVIRONMENT_SHORT_LABELS,
  ASSESSMENT_FORMAT_LABELS,
} from "@/lib/constants/assessments";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { RANKING_WEIGHT_PRESET_LABELS } from "@/lib/constants/ranking";
import { AssessmentKind, AssessmentSetupStep } from "@/lib/enums/assessments";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { toAssessmentEvals } from "@/lib/helpers/assessment-evals/to-assessment-eval";
import { describeAssessmentTimeBudget } from "@/lib/helpers/assessments/describe-assessment-settings";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
  VoiceCallExercise,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DescribeAssessmentSetupStepInput = {
  step: AssessmentSetupStep;
  settings: RoleAssessmentSettings;
  title: string;
  /** A simulation's exercise as picked so far; null for a coding task or before a pick. */
  exercise: VoiceCallExercise | null;
  /** A code assessment's criteria as they would save; empty for a simulation. */
  successCriteria: readonly RoleAssessmentSuccessCriterion[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only the evals the setup shows a switch for are counted: the rest are on by
// default but can't be toggled, so counting them would never match what was chosen.
/** What one setup step was set to, in a few words; null for a step with nothing to report. */
export function describeAssessmentSetupStep({
  step,
  settings,
  title,
  exercise,
  successCriteria,
}: DescribeAssessmentSetupStepInput): string | null {
  switch (step) {
    case AssessmentSetupStep.Name: {
      const trimmedTitle = title.trim();
      return trimmedTitle === "" ? null : trimmedTitle;
    }
    case AssessmentSetupStep.Type:
      return ASSESSMENT_KIND_POLICIES[settings.kind].label;
    case AssessmentSetupStep.TaskType:
      return CODE_TASK_TYPE_POLICIES[resolveCodeTaskType(settings.codeTaskType)]
        .label;
    case AssessmentSetupStep.Scenario: {
      if (exercise === null) return null;
      const callerName = exercise.persona.name.trim();
      const scenarioTitle =
        exercise.title.trim() === "" ? "Blank scenario" : exercise.title.trim();
      return callerName === ""
        ? scenarioTitle
        : `${scenarioTitle} · ${callerName} calling`;
    }
    case AssessmentSetupStep.Format:
      return ASSESSMENT_FORMAT_LABELS[settings.format];
    case AssessmentSetupStep.Timing:
      return describeAssessmentTimeBudget(settings).join(" · ");
    case AssessmentSetupStep.Environment:
      return settings.environment === null
        ? null
        : ASSESSMENT_ENVIRONMENT_SHORT_LABELS[settings.environment];
    case AssessmentSetupStep.Evals: {
      const enabledCount = toAssessmentEvals(settings.enabledEvals).length;
      const evalCount =
        enabledCount === 0 ? "No evals" : pluralize(enabledCount, "eval");
      return settings.kind === AssessmentKind.Simulation
        ? evalCount
        : `${evalCount} · ${RANKING_WEIGHT_PRESET_LABELS[settings.rankingWeightPreset]}`;
    }
    case AssessmentSetupStep.AiKeys: {
      const { aiKeyProviders, aiBudgetUsd } = settings;
      if (aiKeyProviders.length === 0 || aiBudgetUsd === null) return "Off";
      const providerLabels = aiKeyProviders
        .map((entry) => AI_KEY_PROVIDER_LABELS[entry])
        .join(", ");
      return `${providerLabels} · ${formatUsd(aiBudgetUsd)} each`;
    }
    case AssessmentSetupStep.FollowUp: {
      const { enabled, windowHours, questions } = settings.followUp;
      if (!enabled) return "Off";
      return `${pluralize(questions.length, "question")} · within ${describeStartWindow(windowHours)}`;
    }
    case AssessmentSetupStep.Criteria: {
      if (successCriteria.length === 0) return "None";
      const mustCount = successCriteria.filter(
        (criterion) => criterion.priority === SuccessCriterionPriority.Must,
      ).length;
      const total =
        successCriteria.length === 1
          ? "1 criterion"
          : `${successCriteria.length} criteria`;
      return mustCount === 0 ? total : `${total} · ${mustCount} must`;
    }
    case AssessmentSetupStep.Brief:
    case AssessmentSetupStep.Reference:
    case AssessmentSetupStep.Review:
      return null;
  }
}
