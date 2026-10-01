import { AI_KEY_PROVIDER_LABELS } from "@/lib/constants/ai-keys";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import {
  ASSESSMENT_ENVIRONMENT_SHORT_LABELS,
  ASSESSMENT_FORMAT_LABELS,
} from "@/lib/constants/assessments";
import { AssessmentSetupStep } from "@/lib/enums/assessments";
import { listConfigurableAssessmentEvals } from "@/lib/helpers/assessment-evals/list-configurable-assessment-evals";
import { describeAssessmentTimeBudget } from "@/lib/helpers/assessments/describe-assessment-settings";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { RoleAssessmentSettings, VoiceCallExercise } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DescribeAssessmentSetupStepInput = {
  step: AssessmentSetupStep;
  settings: RoleAssessmentSettings;
  title: string;
  /** A simulation's exercise as picked so far; null for a coding task or before a pick. */
  exercise: VoiceCallExercise | null;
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
}: DescribeAssessmentSetupStepInput): string | null {
  switch (step) {
    case AssessmentSetupStep.Name: {
      const trimmedTitle = title.trim();
      return trimmedTitle === "" ? null : trimmedTitle;
    }
    case AssessmentSetupStep.Type:
      return ASSESSMENT_KIND_POLICIES[settings.kind].label;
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
      const enabledCount = listConfigurableAssessmentEvals(settings).filter(
        (entry) => settings.enabledEvals.includes(entry),
      ).length;
      return enabledCount === 0 ? "No evals" : pluralize(enabledCount, "eval");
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
    case AssessmentSetupStep.Brief:
    case AssessmentSetupStep.Review:
      return null;
  }
}
