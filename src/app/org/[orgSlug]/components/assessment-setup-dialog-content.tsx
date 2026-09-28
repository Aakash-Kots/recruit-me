"use client";

import { ArrowLeft, Warning } from "@phosphor-icons/react";
import { type FormEvent, type ReactNode, useState } from "react";
import { AssessmentEnvironmentFields } from "@/app/org/[orgSlug]/components/assessment-environment-fields";
import { AssessmentEvalFields } from "@/app/org/[orgSlug]/components/assessment-eval-fields";
import { AssessmentFollowUpFields } from "@/app/org/[orgSlug]/components/assessment-follow-up-fields";
import { AssessmentFormatStep } from "@/app/org/[orgSlug]/components/assessment-format-step";
import { AssessmentTimingFields } from "@/app/org/[orgSlug]/components/assessment-timing-fields";
import { AssessmentFormat, AssessmentSetupStep } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { toRoleAssessmentSettings } from "@/lib/helpers/assessments/to-role-assessment-settings";
import { cn } from "@/lib/helpers/common/cn";
import { type RoleAssessmentSettings, roleAssessmentSettingsSchema } from "@/lib/schemas";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { AlertBanner } from "@/shared-components/alert-banner";
import { AnimatedStepBody } from "@/shared-components/animated-step-body";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSetupDialogContentProps = {
  step: AssessmentSetupStep;
  draft: RoleAssessmentSettingsDraft;
  /** The format already saved, marked on its card; null when adding a new assessment. */
  savedFormat: AssessmentFormat | null;
  /** The format step's title. */
  title: string;
  /** Under the timing step's title. */
  timingDescription: string;
  errorMessage: string | null;
  /** The submit button that saves; shown on the last step, or on every step when saving early is allowed. */
  saveAction: ReactNode;
  /** Editing can save from any step; adding walks every step first. */
  canSaveEarly: boolean;
  onStepChange: (step: AssessmentSetupStep) => void;
  onDraftChange: (next: RoleAssessmentSettingsDraft) => void;
  onSave: (settings: RoleAssessmentSettings) => void;
};

type StepFrameProps = {
  step: AssessmentSetupStep;
  title: string;
  description: string;
  value: RoleAssessmentSettingsDraft;
  errorMessage: string | null;
  saveAction: ReactNode;
  canSaveEarly: boolean;
  isLastStep: boolean;
  onBack: () => void;
  onContinue: () => void;
  onSave: (settings: RoleAssessmentSettings) => void;
  children: ReactNode;
};

type StepCopy = {
  title: string;
  description: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STEP_ORDER: readonly AssessmentSetupStep[] = Object.values(AssessmentSetupStep);

// Two format cards read best wide and short, three environment cards wider still,
// and the question list needs room for a prompt per row.
const STEP_WIDTH_CLASSES: Record<AssessmentSetupStep, string> = {
  [AssessmentSetupStep.Format]: "sm:max-w-2xl",
  [AssessmentSetupStep.Timing]: "sm:max-w-xl",
  [AssessmentSetupStep.Environment]: "sm:max-w-3xl",
  [AssessmentSetupStep.Evals]: "sm:max-w-lg",
  [AssessmentSetupStep.FollowUp]: "sm:max-w-2xl",
};

const TIMING_TITLES: Record<AssessmentFormat, string> = {
  [AssessmentFormat.TakeHome]: "Set up the take-home",
  [AssessmentFormat.Timed]: "Set up the timed assessment",
};

const ENVIRONMENT_STEP_COPY: StepCopy = {
  title: "Where do they work?",
  description: "Candidates get setup instructions for this when they accept.",
};

const EVALS_STEP_COPY: StepCopy = {
  title: "What should be judged?",
  description: "Evals run on every submission. All are on unless you switch one off.",
};

const FOLLOW_UP_STEP_COPY: StepCopy = {
  title: "Add a recorded follow-up?",
  description:
    "After submitting, candidates answer your questions on camera in the workbench, on their own code, with no AI agent.",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Parsing the draft here, rather than on the server alone, lets the footer name
// what is wrong before moving on or saving.
function parseDraft(value: RoleAssessmentSettingsDraft) {
  return roleAssessmentSettingsSchema.safeParse(toRoleAssessmentSettings(value));
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Enter does the step's main action: Continue while adding, Save while editing
// or on the last step. The footer shows what will be sent, or what is wrong.
function StepFrame({
  step,
  title,
  description,
  value,
  errorMessage,
  saveAction,
  canSaveEarly,
  isLastStep,
  onBack,
  onContinue,
  onSave,
  children,
}: StepFrameProps) {
  const parsed = parseDraft(value);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!parsed.success) return;
    if (isLastStep || canSaveEarly) {
      onSave(parsed.data);
      return;
    }
    onContinue();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="text-muted-foreground -ml-2"
            onClick={onBack}
          >
            <ArrowLeft aria-hidden />
            Back
          </Button>
          <span className="text-muted-foreground text-xs">
            Step {STEP_ORDER.indexOf(step) + 1} of {STEP_ORDER.length}
          </span>
        </div>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
      </div>

      {children}

      <div className="border-border flex flex-col gap-3 border-t pt-4">
        {errorMessage === null ? null : (
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {parsed.success ? (
            <p className="text-muted-foreground min-w-0 font-mono text-xs text-pretty">
              {describeAssessmentSettings(parsed.data).join(" · ")}
            </p>
          ) : (
            <p className="text-destructive min-w-0 text-xs text-pretty">
              {parsed.error.issues[0]?.message ?? "Check the settings above."}
            </p>
          )}
          <div className="flex shrink-0 items-center justify-end gap-2">
            {isLastStep ? null : canSaveEarly ? (
              <Button
                type="button"
                variant="outline"
                disabled={!parsed.success}
                onClick={onContinue}
              >
                Continue
              </Button>
            ) : (
              <PrimaryCtaButton type="submit" disabled={!parsed.success}>
                Continue
              </PrimaryCtaButton>
            )}
            {isLastStep || canSaveEarly ? saveAction : null}
          </div>
        </div>
      </div>
    </form>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Each step sets the dialog's width for its content; the dialog stays centred,
// so the width eases symmetrically while the height follows the step.
/** The body of an assessment setup dialog: format, then timing, where they work, evals and the follow-up, with Back throughout. */
export function AssessmentSetupDialogContent({
  step,
  draft,
  savedFormat,
  title,
  timingDescription,
  errorMessage,
  saveAction,
  canSaveEarly,
  onStepChange,
  onDraftChange,
  onSave,
}: AssessmentSetupDialogContentProps) {
  const [isReversed, setIsReversed] = useState(false);
  const stepIndex = STEP_ORDER.indexOf(step);
  const previousStep = STEP_ORDER[stepIndex - 1];
  const nextStep = STEP_ORDER[stepIndex + 1];

  function goTo(target: AssessmentSetupStep | undefined) {
    if (target === undefined) return;
    setIsReversed(STEP_ORDER.indexOf(target) < stepIndex);
    onStepChange(target);
  }

  function handlePick(next: RoleAssessmentSettingsDraft) {
    onDraftChange(next);
    goTo(AssessmentSetupStep.Timing);
  }

  const stepCopy: StepCopy =
    step === AssessmentSetupStep.Environment
      ? ENVIRONMENT_STEP_COPY
      : step === AssessmentSetupStep.Evals
        ? EVALS_STEP_COPY
        : step === AssessmentSetupStep.FollowUp
          ? FOLLOW_UP_STEP_COPY
          : { title: TIMING_TITLES[draft.format], description: timingDescription };
  const fieldProps = { value: draft, onChange: onDraftChange };

  return (
    <DialogContent
      className={cn(
        "max-h-[calc(100dvh-2rem)] overflow-y-auto transition-[max-width] ease-out motion-reduce:transition-none",
        STEP_WIDTH_CLASSES[step],
      )}
    >
      <AnimatedStepBody stepKey={step} isReversed={isReversed}>
        {step === AssessmentSetupStep.Format ? (
          <AssessmentFormatStep
            title={title}
            value={draft}
            savedFormat={savedFormat}
            onPick={handlePick}
          />
        ) : (
          <StepFrame
            step={step}
            title={stepCopy.title}
            description={stepCopy.description}
            value={draft}
            errorMessage={errorMessage}
            saveAction={saveAction}
            canSaveEarly={canSaveEarly}
            isLastStep={nextStep === undefined}
            onBack={() => goTo(previousStep)}
            onContinue={() => goTo(nextStep)}
            onSave={onSave}
          >
            {step === AssessmentSetupStep.Timing ? (
              <AssessmentTimingFields {...fieldProps} />
            ) : step === AssessmentSetupStep.Environment ? (
              <AssessmentEnvironmentFields {...fieldProps} />
            ) : step === AssessmentSetupStep.Evals ? (
              <AssessmentEvalFields {...fieldProps} />
            ) : (
              <AssessmentFollowUpFields {...fieldProps} />
            )}
          </StepFrame>
        )}
      </AnimatedStepBody>
    </DialogContent>
  );
}
