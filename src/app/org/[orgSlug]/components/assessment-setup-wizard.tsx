"use client";

import { Warning, X } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { addWorkspaceRoleAssessment, updateWorkspaceRoleAssessment } from "@/app/org/[orgSlug]/actions";
import { AssessmentAiKeyFields } from "@/app/org/[orgSlug]/components/assessment-ai-key-fields";
import { AssessmentEnvironmentFields } from "@/app/org/[orgSlug]/components/assessment-environment-fields";
import { AssessmentEvalFields } from "@/app/org/[orgSlug]/components/assessment-eval-fields";
import { AssessmentFollowUpFields } from "@/app/org/[orgSlug]/components/assessment-follow-up-fields";
import { AssessmentFormatStep } from "@/app/org/[orgSlug]/components/assessment-format-step";
import { AssessmentNameStep } from "@/app/org/[orgSlug]/components/assessment-name-step";
import { AssessmentReviewStep } from "@/app/org/[orgSlug]/components/assessment-review-step";
import { AssessmentTimingFields } from "@/app/org/[orgSlug]/components/assessment-timing-fields";
import {
  ASSESSMENT_CREATE_SETUP_STEPS,
  ASSESSMENT_EDIT_SETUP_STEPS,
  ASSESSMENT_SETUP_STEP_LABELS,
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import { AssessmentFormat, AssessmentSetupMode, AssessmentSetupStep } from "@/lib/enums/assessments";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { StatusTone } from "@/lib/enums/status";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { describeAssessmentSetupStep } from "@/lib/helpers/assessments/describe-assessment-setup-step";
import { toRoleAssessmentSettings } from "@/lib/helpers/assessments/to-role-assessment-settings";
import { toRoleAssessmentSettingsDraft } from "@/lib/helpers/assessments/to-role-assessment-settings-draft";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import {
  type RoleAssessmentSettings,
  roleAssessmentSettingsSchema,
  roleAssessmentTitleSchema,
} from "@/lib/schemas";
import type { RoleAssessmentSettingsDraft } from "@/lib/types/assessments";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shadcn-components/alert-dialog";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import { AnimatedStepBody } from "@/shared-components/animated-step-body";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { ProgressStepper } from "@/shared-components/progress-stepper";
import { StickyActionFooter } from "@/shared-components/sticky-action-footer";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSetupWizardProps =
  | {
      mode: AssessmentSetupMode.Create;
      organizationId: string;
      orgSlug: string;
      roleId: string;
      /** Where the close button goes. */
      cancelHref: string;
      heldAiKeyProviders: readonly AiKeyProvider[];
      aiKeySettingsHref: string;
    }
  | {
      mode: AssessmentSetupMode.Edit;
      organizationId: string;
      roleAssessment: RoleAssessmentSummary;
      initialStep: AssessmentSetupStep;
      /** Where saving and the close button go. */
      returnHref: string;
      heldAiKeyProviders: readonly AiKeyProvider[];
      aiKeySettingsHref: string;
    };

type StepCopy = {
  title: string;
  description: string;
};

type StepCopyInput = {
  mode: AssessmentSetupMode;
  step: AssessmentSetupStep;
  format: AssessmentFormat;
};

type SetupStepHeadingProps = StepCopy;

type SetupStepBodyProps = {
  mode: AssessmentSetupMode;
  step: AssessmentSetupStep;
  steps: readonly AssessmentSetupStep[];
  draft: RoleAssessmentSettingsDraft;
  title: string;
  savedFormat: AssessmentFormat | null;
  heldAiKeyProviders: readonly AiKeyProvider[];
  aiKeySettingsHref: string;
  onDraftChange: (next: RoleAssessmentSettingsDraft) => void;
  onTitleChange: (next: string) => void;
  onFormatPick: (next: RoleAssessmentSettingsDraft) => void;
  onEditStep: (step: AssessmentSetupStep) => void;
};

type SetupFooterProps = {
  mode: AssessmentSetupMode;
  isReview: boolean;
  isBusy: boolean;
  /** What is wrong with the current step; null when it can move on. */
  stepError: string | null;
  settingsSummary: string | null;
  errorMessage: string | null;
  onContinue: () => void;
};

type DiscardDialogProps = {
  mode: AssessmentSetupMode;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onDiscard: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TIMING_TITLES: Record<AssessmentFormat, string> = {
  [AssessmentFormat.TakeHome]: "Set up the take-home",
  [AssessmentFormat.Timed]: "Set up the timed assessment",
};

const SENT_ATTEMPTS_NOTE = "Attempts already sent keep the settings they went out with.";

const NAME_STEP_COPY: StepCopy = {
  title: "What's it called?",
  description: "Candidates see this title. You can change it while writing the brief.",
};

const ENVIRONMENT_STEP_COPY: StepCopy = {
  title: "Where do they work?",
  description: "Candidates get setup instructions for this when they accept.",
};

const EVALS_STEP_COPY: StepCopy = {
  title: "What should be judged?",
  description: "Evals run on every submission. All are on unless you switch one off.",
};

const AI_KEYS_STEP_COPY: StepCopy = {
  title: "Give them an AI key?",
  description:
    "Candidates get one key that spends on the workspace's provider keys. It stops at the deadline, on submission, or when the budget runs out.",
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

// Creating says what comes next; editing warns that sent attempts don't change.
function describeStepCopy({ mode, step, format }: StepCopyInput): StepCopy {
  const isCreate = mode === AssessmentSetupMode.Create;
  switch (step) {
    case AssessmentSetupStep.Name:
      return NAME_STEP_COPY;
    case AssessmentSetupStep.Format:
      return {
        title: "How should candidates take it?",
        description: isCreate ? "You can change it later." : SENT_ATTEMPTS_NOTE,
      };
    case AssessmentSetupStep.Timing:
      return {
        title: TIMING_TITLES[format],
        description: isCreate
          ? "Every attempt is sent with these. You can change them later."
          : SENT_ATTEMPTS_NOTE,
      };
    case AssessmentSetupStep.Environment:
      return ENVIRONMENT_STEP_COPY;
    case AssessmentSetupStep.Evals:
      return EVALS_STEP_COPY;
    case AssessmentSetupStep.AiKeys:
      return AI_KEYS_STEP_COPY;
    case AssessmentSetupStep.FollowUp:
      return FOLLOW_UP_STEP_COPY;
    case AssessmentSetupStep.Review:
      return {
        title: "Check it over",
        description: isCreate ? "Next you'll write the brief candidates read." : SENT_ATTEMPTS_NOTE,
      };
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SetupStepHeading({ title, description }: SetupStepHeadingProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <h2 className="text-xl font-semibold text-balance">{title}</h2>
      <p className="text-muted-foreground text-sm text-pretty">{description}</p>
    </div>
  );
}

function SetupStepBody({
  mode,
  step,
  steps,
  draft,
  title,
  savedFormat,
  heldAiKeyProviders,
  aiKeySettingsHref,
  onDraftChange,
  onTitleChange,
  onFormatPick,
  onEditStep,
}: SetupStepBodyProps) {
  const heading = describeStepCopy({ mode, step, format: draft.format });
  const fieldProps = { value: draft, onChange: onDraftChange };

  let fields: ReactNode;
  switch (step) {
    case AssessmentSetupStep.Name:
      fields = <AssessmentNameStep value={title} onChange={onTitleChange} />;
      break;
    case AssessmentSetupStep.Format:
      fields = <AssessmentFormatStep value={draft} savedFormat={savedFormat} onPick={onFormatPick} />;
      break;
    case AssessmentSetupStep.Timing:
      fields = <AssessmentTimingFields {...fieldProps} />;
      break;
    case AssessmentSetupStep.Environment:
      fields = <AssessmentEnvironmentFields {...fieldProps} />;
      break;
    case AssessmentSetupStep.Evals:
      fields = <AssessmentEvalFields {...fieldProps} />;
      break;
    case AssessmentSetupStep.AiKeys:
      fields = (
        <AssessmentAiKeyFields
          {...fieldProps}
          heldAiKeyProviders={heldAiKeyProviders}
          settingsHref={aiKeySettingsHref}
        />
      );
      break;
    case AssessmentSetupStep.FollowUp:
      fields = <AssessmentFollowUpFields {...fieldProps} />;
      break;
    case AssessmentSetupStep.Review:
      fields = (
        <AssessmentReviewStep
          steps={steps.filter((entry) => entry !== AssessmentSetupStep.Review)}
          settings={toRoleAssessmentSettings(draft)}
          title={title}
          onEdit={onEditStep}
        />
      );
      break;
  }

  return (
    <div className="flex flex-col gap-6">
      <SetupStepHeading title={heading.title} description={heading.description} />
      {fields}
    </div>
  );
}

// Creating continues on Enter and creates on Review; editing saves from any
// step, so Continue there is the secondary button.
function SetupFooter({
  mode,
  isReview,
  isBusy,
  stepError,
  settingsSummary,
  errorMessage,
  onContinue,
}: SetupFooterProps) {
  const canMoveOn = stepError === null;
  const saveLabel =
    mode === AssessmentSetupMode.Create
      ? isBusy
        ? "Creating…"
        : "Create and write it"
      : isBusy
        ? "Saving…"
        : "Save settings";

  return (
    <StickyActionFooter
      notice={
        errorMessage === null ? null : (
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        )
      }
      summary={
        stepError !== null ? (
          <p className="text-destructive text-xs text-pretty">{stepError}</p>
        ) : (
          <p className="text-muted-foreground font-mono text-xs text-pretty">{settingsSummary}</p>
        )
      }
      actions={
        <>
          {mode === AssessmentSetupMode.Edit && !isReview ? (
            <Button
              type="button"
              variant="outline"
              disabled={!canMoveOn}
              className="cursor-pointer"
              onClick={onContinue}
            >
              Continue
            </Button>
          ) : null}
          <PrimaryCtaButton type="submit" disabled={!canMoveOn || isBusy} className="cursor-pointer">
            {mode === AssessmentSetupMode.Create && !isReview ? "Continue" : saveLabel}
          </PrimaryCtaButton>
        </>
      }
    />
  );
}

function DiscardDialog({ mode, isOpen, onOpenChange, onDiscard }: DiscardDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {mode === AssessmentSetupMode.Create ? "Discard this assessment?" : "Discard changes?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {mode === AssessmentSetupMode.Create
              ? "Nothing has been created yet, so everything entered here is lost."
              : "The settings stay as they were last saved."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="cursor-pointer">Keep editing</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="cursor-pointer" onClick={onDiscard}>
            Discard
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Saving an edit awaits the server before leaving, against the optimistic
// default: leaving first would lose the draft if the save were refused.
/** The full-page assessment setup flow: a progress stepper over one step at a time, ending on a review. */
export function AssessmentSetupWizard(props: AssessmentSetupWizardProps) {
  const router = useRouter();
  const isCreate = props.mode === AssessmentSetupMode.Create;
  const steps = isCreate ? ASSESSMENT_CREATE_SETUP_STEPS : ASSESSMENT_EDIT_SETUP_STEPS;
  const closeHref = isCreate ? props.cancelHref : props.returnHref;

  const [initialDraft] = useState<RoleAssessmentSettingsDraft>(() =>
    toRoleAssessmentSettingsDraft(
      isCreate ? ROLE_ASSESSMENT_DEFAULT_SETTINGS : props.roleAssessment.settings,
    ),
  );
  const [draft, setDraft] = useState(initialDraft);
  const [title, setTitle] = useState("");
  const [step, setStep] = useState(isCreate ? AssessmentSetupStep.Name : props.initialStep);
  const [reachedIndex, setReachedIndex] = useState(isCreate ? 0 : steps.length - 1);
  const [isReversed, setIsReversed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);

  const currentIndex = steps.indexOf(step);
  const isReview = step === AssessmentSetupStep.Review;
  const parsedDraft = parseDraft(draft);
  const parsedTitle = roleAssessmentTitleSchema.safeParse(title);
  const stepError =
    step === AssessmentSetupStep.Name
      ? parsedTitle.success
        ? null
        : (parsedTitle.error.issues[0]?.message ?? "Check the name above.")
      : parsedDraft.success
        ? null
        : (parsedDraft.error.issues[0]?.message ?? "Check the settings above.");
  const settingsSummary = parsedDraft.success
    ? describeAssessmentSettings(parsedDraft.data).join(" · ")
    : null;
  const isDirty =
    title.trim() !== "" ||
    JSON.stringify(toRoleAssessmentSettings(draft)) !==
      JSON.stringify(toRoleAssessmentSettings(initialDraft));

  // Syncs with the browser's own unload prompt, which React can't reach.
  useEffect(() => {
    if (!isDirty || isBusy) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, isBusy]);

  function moveTo(index: number) {
    const target = steps[index];
    if (target === undefined || index === currentIndex) return;
    setIsReversed(index < currentIndex);
    setReachedIndex((previous) => Math.max(previous, index));
    setErrorMessage(null);
    setStep(target);
  }

  function goTo(index: number) {
    if (index > currentIndex && stepError !== null) return;
    moveTo(index);
  }

  // A pick is checked against the draft it makes, since the state hasn't caught up yet.
  function handleFormatPick(next: RoleAssessmentSettingsDraft) {
    setDraft(next);
    if (parseDraft(next).success) moveTo(currentIndex + 1);
  }

  async function save(settings: RoleAssessmentSettings) {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      if (props.mode === AssessmentSetupMode.Create) {
        const result = await addWorkspaceRoleAssessment({
          organizationId: props.organizationId,
          roleId: props.roleId,
          title: title.trim(),
          settings,
        });
        if (!result.ok) {
          setErrorMessage(result.error.message);
          setIsBusy(false);
          return;
        }
        router.push(
          buildOrgRoleAssessmentRoute({
            slug: props.orgSlug,
            roleId: props.roleId,
            roleAssessmentId: result.data.id,
          }),
        );
        return;
      }

      const result = await updateWorkspaceRoleAssessment({
        organizationId: props.organizationId,
        roleAssessmentId: props.roleAssessment.id,
        settings,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        setIsBusy(false);
        return;
      }
      router.push(props.returnHref);
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
      setIsBusy(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (stepError !== null || !parsedDraft.success || isBusy) return;
    if (isCreate && !isReview) {
      goTo(currentIndex + 1);
      return;
    }
    void save(parsedDraft.data);
  }

  const stepperItems = steps.map((entry) => ({
    key: entry,
    label: ASSESSMENT_SETUP_STEP_LABELS[entry],
    hint: parsedDraft.success
      ? describeAssessmentSetupStep({ step: entry, settings: parsedDraft.data, title })
      : null,
  }));

  const closeButton = isDirty ? (
    <GlassIconButton
      variant={GlassIconButtonVariant.Secondary}
      label={isCreate ? "Discard" : "Close without saving"}
      onClick={() => setIsDiscardOpen(true)}
    >
      <X aria-hidden />
    </GlassIconButton>
  ) : (
    <GlassIconButton
      variant={GlassIconButtonVariant.Secondary}
      label={isCreate ? "Cancel" : "Close"}
      href={closeHref}
    >
      <X aria-hidden />
    </GlassIconButton>
  );

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-col">
      <ProgressStepper
        label="Assessment setup"
        items={stepperItems}
        currentIndex={currentIndex}
        reachedIndex={reachedIndex}
        canGoForward={stepError === null}
        onSelect={goTo}
        trailing={closeButton}
      />

      <div className="mx-auto mt-10 w-full max-w-2xl flex-1">
        <AnimatedStepBody stepKey={step} isReversed={isReversed}>
          <SetupStepBody
            mode={props.mode}
            step={step}
            steps={steps}
            draft={draft}
            title={title}
            savedFormat={isCreate ? null : props.roleAssessment.settings.format}
            heldAiKeyProviders={props.heldAiKeyProviders}
            aiKeySettingsHref={props.aiKeySettingsHref}
            onDraftChange={setDraft}
            onTitleChange={setTitle}
            onFormatPick={handleFormatPick}
            onEditStep={(target) => goTo(steps.indexOf(target))}
          />
        </AnimatedStepBody>
      </div>

      <SetupFooter
        mode={props.mode}
        isReview={isReview}
        isBusy={isBusy}
        stepError={stepError}
        settingsSummary={settingsSummary}
        errorMessage={errorMessage}
        onContinue={() => goTo(currentIndex + 1)}
      />

      <DiscardDialog
        mode={props.mode}
        isOpen={isDiscardOpen}
        onOpenChange={setIsDiscardOpen}
        onDiscard={() => router.push(closeHref)}
      />
    </form>
  );
}
