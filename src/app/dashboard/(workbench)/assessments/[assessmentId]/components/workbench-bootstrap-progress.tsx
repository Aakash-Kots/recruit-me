"use client";

import { Check, CircleNotch, Warning } from "@phosphor-icons/react";
import {
  SandboxPurpose,
  WorkbenchBootstrapStage,
} from "@/lib/enums/workbench";
import type { WorkbenchBootstrapView } from "@/lib/types/workbench";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchBootstrapProgressProps = {
  bootstrap: WorkbenchBootstrapView;
  /** The follow-up box checks out the submission rather than making worktrees. */
  purpose: SandboxPurpose;
  onRetry: () => void;
  isRetrying: boolean;
};

type BootstrapStep = {
  stage: WorkbenchBootstrapStage;
  label: string;
};

type BootstrapStepRowProps = {
  step: BootstrapStep;
  isDone: boolean;
  isActive: boolean;
  detail: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `ready` and `failed` are outcomes rather than steps, so neither is listed.
const BOOTSTRAP_STEPS: Record<SandboxPurpose, readonly BootstrapStep[]> = {
  [SandboxPurpose.Work]: [
    { stage: WorkbenchBootstrapStage.Cloning, label: "Cloning your repository" },
    {
      stage: WorkbenchBootstrapStage.ConfiguringGit,
      label: "Configuring git as you",
    },
    {
      stage: WorkbenchBootstrapStage.CreatingWorktrees,
      label: "Creating your worktrees",
    },
  ],
  [SandboxPurpose.FollowUp]: [
    { stage: WorkbenchBootstrapStage.Cloning, label: "Cloning your repository" },
    {
      stage: WorkbenchBootstrapStage.ConfiguringGit,
      label: "Configuring git as you",
    },
    {
      stage: WorkbenchBootstrapStage.CreatingWorktrees,
      label: "Checking out your submission",
    },
  ],
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BootstrapStepRow({
  step,
  isDone,
  isActive,
  detail,
}: BootstrapStepRowProps) {
  return (
    <li className="flex items-start gap-3">
      {isDone ? (
        <Check aria-hidden className="text-primary mt-0.5 size-4" />
      ) : isActive ? (
        <CircleNotch
          aria-hidden
          className="text-muted-foreground mt-0.5 size-4 animate-spin"
        />
      ) : (
        <span
          aria-hidden
          className="bg-muted-foreground/30 mt-2 ml-1 size-2 rounded-full"
        />
      )}

      <span className="flex flex-col gap-0.5">
        <span
          className={
            isDone || isActive
              ? "text-sm"
              : "text-muted-foreground/70 text-sm"
          }
        >
          {step.label}
        </span>
        {isActive && detail !== null ? (
          <span className="text-muted-foreground font-mono text-xs">
            {detail}
          </span>
        ) : null}
      </span>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shown in place of the panes rather than beside them: until the clone lands
// there is no repository for any pane to be about.
/** The stage list the candidate watches while the sandbox becomes a working clone. */
export function WorkbenchBootstrapProgress({
  bootstrap,
  purpose,
  onRetry,
  isRetrying,
}: WorkbenchBootstrapProgressProps) {
  const steps = BOOTSTRAP_STEPS[purpose];

  if (bootstrap.stage === WorkbenchBootstrapStage.Failed) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8">
        <Warning aria-hidden className="text-destructive size-6" />
        <span className="text-sm font-medium">
          Your workbench could not be prepared
        </span>
        <span className="text-muted-foreground max-w-sm text-center text-sm text-pretty">
          {bootstrap.detail ?? "The repository could not be set up."}
        </span>
        <PrimaryCtaButton
          type="button"
          size="sm"
          className="cursor-pointer"
          disabled={isRetrying}
          onClick={onRetry}
        >
          {isRetrying ? "Starting…" : "Try again"}
        </PrimaryCtaButton>
      </div>
    );
  }

  const activeIndex = steps.findIndex(
    (step) => step.stage === bootstrap.stage,
  );

  return (
    <div className="flex h-full flex-col items-center justify-center p-8">
      <ul className="flex flex-col gap-4">
        {steps.map((step, index) => (
          <BootstrapStepRow
            key={step.stage}
            step={step}
            isDone={activeIndex === -1 || index < activeIndex}
            isActive={index === activeIndex}
            detail={bootstrap.detail}
          />
        ))}
      </ul>
    </div>
  );
}
