"use client";

import { PencilSimple } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVALS_AVAILABLE,
} from "@/lib/constants/assessment-evals";
import { ASSESSMENT_SETUP_STEP_LABELS } from "@/lib/constants/assessments";
import { AssessmentSetupStep } from "@/lib/enums/assessments";
import { describeAssessmentSetupStep } from "@/lib/helpers/assessments/describe-assessment-setup-step";
import type { RoleAssessmentSettings, VoiceCallExercise } from "@/lib/schemas";
import { Button } from "@/shadcn-components/button";
import { ListBox, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentReviewStepProps = {
  /** The steps walked before this one, each shown as a row. */
  steps: readonly AssessmentSetupStep[];
  settings: RoleAssessmentSettings;
  title: string;
  exercise: VoiceCallExercise | null;
  onEdit: (step: AssessmentSetupStep) => void;
};

type ReviewRowProps = {
  step: AssessmentSetupStep;
  children: ReactNode;
  onEdit: (step: AssessmentSetupStep) => void;
};

type ReviewRowValueProps = {
  step: AssessmentSetupStep;
  settings: RoleAssessmentSettings;
  title: string;
  exercise: VoiceCallExercise | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ReviewRow({ step, children, onEdit }: ReviewRowProps) {
  const label = ASSESSMENT_SETUP_STEP_LABELS[step];

  return (
    <div className="flex items-start gap-4 px-4 py-3">
      <span className="text-muted-foreground w-24 shrink-0 pt-0.5 text-sm">{label}</span>
      <div className="min-w-0 flex-1 pt-0.5 text-sm">{children}</div>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        aria-label={`Edit ${label.toLowerCase()}`}
        className="text-muted-foreground cursor-pointer"
        onClick={() => onEdit(step)}
      >
        <PencilSimple aria-hidden />
        Edit
      </Button>
    </div>
  );
}

// Evals and the follow-up are spelt out in full here, where the stepper's hover
// hint only has room for a count.
function ReviewRowValue({ step, settings, title, exercise }: ReviewRowValueProps) {
  if (step === AssessmentSetupStep.Evals) {
    const enabledEvals = ASSESSMENT_EVALS_AVAILABLE.filter((entry) =>
      settings.enabledEvals.includes(entry),
    );
    return enabledEvals.length === 0
      ? "None: submissions won't be judged"
      : enabledEvals.map((entry) => ASSESSMENT_EVAL_CATALOG[entry].label).join(" · ");
  }

  const summary = describeAssessmentSetupStep({ step, settings, title, exercise });
  if (step !== AssessmentSetupStep.FollowUp || !settings.followUp.enabled) return summary;

  return (
    <div className="flex flex-col gap-2">
      <span>Recorded · {summary}</span>
      <ol className="text-muted-foreground flex list-decimal flex-col gap-1 pl-5">
        {settings.followUp.questions.map((question, index) => (
          <li key={index} className="text-pretty">
            {question.prompt}
            <span className="font-mono text-xs"> · ~{question.suggestedMinutes} min</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The last step of assessment setup: every earlier choice in one list, each with a way back to change it. */
export function AssessmentReviewStep({
  steps,
  settings,
  title,
  exercise,
  onEdit,
}: AssessmentReviewStepProps) {
  return (
    <ListBox>
      <ListBoxRows>
        {steps.map((step) => (
          <ReviewRow key={step} step={step} onEdit={onEdit}>
            <ReviewRowValue step={step} settings={settings} title={title} exercise={exercise} />
          </ReviewRow>
        ))}
      </ListBoxRows>
    </ListBox>
  );
}
