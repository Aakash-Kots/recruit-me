"use client";

import {
  ArrowLeft,
  ClipboardText,
  type Icon,
  PencilSimple,
  Warning,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import {
  addWorkspaceRoleBrief,
  createWorkspaceBrief,
} from "@/app/org/[orgSlug]/actions";
import {
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { describeBriefTimeBudget } from "@/lib/helpers/assessments/describe-brief-meta";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
import type { ActionResult } from "@/lib/types/api";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";
import { AlertBanner } from "@/shared-components/alert-banner";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum AddRoleAssessmentStep {
  Choose = "choose",
  Existing = "existing",
  New = "new",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddRoleAssessmentDialogProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  /** Non-archived briefs of the workspace not on the role yet, newest first. */
  availableBriefs: AssessmentBriefSummary[];
  /** The element that opens the dialog. */
  trigger: ReactNode;
};

type ChooseOptionProps = {
  icon: Icon;
  title: string;
  description: string;
  onSelect: () => void;
};

type ChooseStepProps = {
  onChoose: (step: AddRoleAssessmentStep) => void;
};

type ExistingStepProps = {
  briefs: AssessmentBriefSummary[];
  selectedBriefId: string | null;
  isBusy: boolean;
  onSelect: (briefId: string) => void;
};

type NewStepProps = {
  title: string;
  isBusy: boolean;
  onTitleChange: (title: string) => void;
};

type StepFooterProps = {
  submitLabel: string;
  busyLabel: string;
  isBusy: boolean;
  isSubmittable: boolean;
  onBack: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STEP_TITLES: Record<AddRoleAssessmentStep, string> = {
  [AddRoleAssessmentStep.Choose]: "Add an assessment",
  [AddRoleAssessmentStep.Existing]: "Use an existing brief",
  [AddRoleAssessmentStep.New]: "Write a new brief",
};

const STEP_DESCRIPTIONS: Record<AddRoleAssessmentStep, string> = {
  [AddRoleAssessmentStep.Choose]:
    "Give this role's candidates a brief from your library, or start a new one.",
  [AddRoleAssessmentStep.Existing]:
    "A draft can go on the role now; it can be sent once it is made active.",
  [AddRoleAssessmentStep.New]:
    "The draft goes on this role straight away, then opens in the editor.",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ChooseOption({
  icon: IconComponent,
  title,
  description,
  onSelect,
}: ChooseOptionProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="border-border hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-ring/50 flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors outline-none focus-visible:ring-[3px]"
    >
      <IconComponent aria-hidden className="text-muted-foreground size-5" />
      <span className="text-sm font-semibold">{title}</span>
      <span className="text-muted-foreground text-xs text-pretty">{description}</span>
    </button>
  );
}

function ChooseStep({ onChoose }: ChooseStepProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <ChooseOption
        icon={ClipboardText}
        title="Use an existing brief"
        description="Pick one from your workspace library."
        onSelect={() => onChoose(AddRoleAssessmentStep.Existing)}
      />
      <ChooseOption
        icon={PencilSimple}
        title="Write a new brief"
        description="Start a draft for this role."
        onSelect={() => onChoose(AddRoleAssessmentStep.New)}
      />
    </div>
  );
}

function ExistingStep({ briefs, selectedBriefId, isBusy, onSelect }: ExistingStepProps) {
  if (briefs.length === 0) {
    return (
      <p className="text-muted-foreground border-border rounded-xl border border-dashed p-4 text-sm">
        Every brief in your library is already on this role. Go back and write a new
        one instead.
      </p>
    );
  }

  return (
    <RadioGroup
      value={selectedBriefId ?? ""}
      disabled={isBusy}
      className="flex max-h-80 flex-col gap-2 overflow-y-auto"
      onValueChange={onSelect}
    >
      {briefs.map((brief) => (
        <Label
          key={brief.id}
          htmlFor={`role-brief-option-${brief.id}`}
          className="border-border has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent/40 flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 font-normal"
        >
          <RadioGroupItem
            id={`role-brief-option-${brief.id}`}
            value={brief.id}
            className="mt-0.5 cursor-pointer"
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-medium">{brief.title}</span>
              {brief.status === AssessmentBriefStatus.Draft ? (
                <StatusLabel
                  tone={StatusTone.Gray}
                  label={ASSESSMENT_BRIEF_STATUS_LABELS[brief.status]}
                />
              ) : null}
            </span>
            <span className="text-muted-foreground font-mono text-xs">
              {describeBriefTimeBudget(brief).join(" · ")}
            </span>
          </span>
        </Label>
      ))}
    </RadioGroup>
  );
}

function NewStep({ title, isBusy, onTitleChange }: NewStepProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="role-brief-title">Title</Label>
      <Input
        id="role-brief-title"
        value={title}
        maxLength={ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS}
        placeholder="Build a rate-limited job queue"
        disabled={isBusy}
        autoFocus
        onChange={(event) => onTitleChange(event.target.value)}
      />
    </div>
  );
}

function StepFooter({
  submitLabel,
  busyLabel,
  isBusy,
  isSubmittable,
  onBack,
}: StepFooterProps) {
  return (
    <DialogFooter className="sm:justify-between">
      <Button
        type="button"
        variant="ghost"
        disabled={isBusy}
        className="cursor-pointer"
        onClick={onBack}
      >
        <ArrowLeft aria-hidden />
        Back
      </Button>
      <Button type="submit" disabled={isBusy || !isSubmittable} className="cursor-pointer">
        {isBusy ? busyLabel : submitLabel}
      </Button>
    </DialogFooter>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Writing the brief itself stays on its editor page: a new one is only titled
// here, created already on the role, and handed straight to the editor.
/** Adds an assessment to a role: an existing brief from the library, or a new draft. */
export function AddRoleAssessmentDialog({
  organizationId,
  orgSlug,
  roleId,
  availableBriefs,
  trigger,
}: AddRoleAssessmentDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState(AddRoleAssessmentStep.Choose);
  const [selectedBriefId, setSelectedBriefId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleOpenChange(nextIsOpen: boolean) {
    setIsOpen(nextIsOpen);
    if (nextIsOpen) return;
    setStep(AddRoleAssessmentStep.Choose);
    setSelectedBriefId(null);
    setTitle("");
    setErrorMessage(null);
  }

  function handleBack() {
    setStep(AddRoleAssessmentStep.Choose);
    setErrorMessage(null);
  }

  // Returns whether the action went through, so each step decides where to go next.
  async function runAction<T>(action: () => Promise<ActionResult<T>>): Promise<T | null> {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      const result = await action();
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return null;
      }
      return result.data;
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
      return null;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    if (step === AddRoleAssessmentStep.Existing && selectedBriefId !== null) {
      const added = await runAction(() =>
        addWorkspaceRoleBrief({ organizationId, roleId, briefId: selectedBriefId }),
      );
      if (added === null) return;
      handleOpenChange(false);
      router.refresh();
      return;
    }

    if (step === AddRoleAssessmentStep.New) {
      const created = await runAction(() =>
        createWorkspaceBrief({ organizationId, title, roleId }),
      );
      if (created === null) return;
      handleOpenChange(false);
      router.push(buildOrgBriefRoute({ slug: orgSlug, briefId: created.id }));
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>

      <DialogContent className="sm:max-w-xl">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{STEP_TITLES[step]}</DialogTitle>
            <DialogDescription>{STEP_DESCRIPTIONS[step]}</DialogDescription>
          </DialogHeader>

          {step === AddRoleAssessmentStep.Choose ? <ChooseStep onChoose={setStep} /> : null}
          {step === AddRoleAssessmentStep.Existing ? (
            <ExistingStep
              briefs={availableBriefs}
              selectedBriefId={selectedBriefId}
              isBusy={isBusy}
              onSelect={setSelectedBriefId}
            />
          ) : null}
          {step === AddRoleAssessmentStep.New ? (
            <NewStep title={title} isBusy={isBusy} onTitleChange={setTitle} />
          ) : null}

          {errorMessage === null ? null : (
            <AlertBanner tone={StatusTone.Red} icon={Warning}>
              {errorMessage}
            </AlertBanner>
          )}

          {step === AddRoleAssessmentStep.Existing ? (
            <StepFooter
              submitLabel="Add to role"
              busyLabel="Adding…"
              isBusy={isBusy}
              isSubmittable={selectedBriefId !== null}
              onBack={handleBack}
            />
          ) : null}
          {step === AddRoleAssessmentStep.New ? (
            <StepFooter
              submitLabel="Create and write it"
              busyLabel="Creating…"
              isBusy={isBusy}
              isSubmittable={title.trim() !== ""}
              onBack={handleBack}
            />
          ) : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
