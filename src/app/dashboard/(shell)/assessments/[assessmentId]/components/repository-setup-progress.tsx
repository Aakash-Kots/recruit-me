"use client";

import {
  ArrowClockwise,
  Check,
  GithubLogo,
  WarningCircle,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { RetryProvisioningButton } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/retry-provisioning-button";
import { useAssessmentProvisioningFeed } from "@/hooks/use-assessment-provisioning-feed";
import { ASSESSMENT_PROVISIONING_STEP_COPY } from "@/lib/constants/assessments";
import {
  type AssessmentEnvironment,
  AssessmentProvisioningOutcome,
  type AssessmentProvisioningStep,
  AssessmentProvisioningStepState,
} from "@/lib/enums/assessments";
import { buildAssessmentProvisioningSteps } from "@/lib/helpers/assessments/build-assessment-provisioning-steps";
import { cn } from "@/lib/helpers/common/cn";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RepositorySetupProgressProps = {
  assessmentId: string;
  environment: AssessmentEnvironment;
  /** The last run failed, so there is nothing to follow until the candidate retries. */
  hasFailed: boolean;
};

type LiveRepositorySetupProps = {
  assessmentId: string;
  environment: AssessmentEnvironment;
};

type FailedRepositorySetupProps = {
  assessmentId: string;
};

type SetupHeaderProps = {
  subtitle: string;
  /** Null until the run reports a start, so the clock never counts from a guess. */
  startedAt: string | null;
};

type ElapsedClockProps = {
  startedAt: string;
};

type SetupStepProps = {
  step: AssessmentProvisioningStep;
  state: AssessmentProvisioningStepState;
  isLast: boolean;
};

type StepIndicatorProps = {
  state: AssessmentProvisioningStepState;
};

type ToStepStateInput = {
  index: number;
  activeIndex: number;
  isSucceeded: boolean;
  isStalled: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ELAPSED_TICK_MS = 1_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toStepState({
  index,
  activeIndex,
  isSucceeded,
  isStalled,
}: ToStepStateInput): AssessmentProvisioningStepState {
  if (isSucceeded || index < activeIndex) {
    return AssessmentProvisioningStepState.Done;
  }
  if (index > activeIndex) return AssessmentProvisioningStepState.Pending;
  return isStalled
    ? AssessmentProvisioningStepState.Stalled
    : AssessmentProvisioningStepState.Active;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Null until mounted: the server's clock is not the reader's, so a first paint
// of the elapsed time would disagree with the hydrated one.
function ElapsedClock({ startedAt }: ElapsedClockProps) {
  const [nowMs, setNowMs] = useState<number | null>(null);

  // The external system is the wall clock.
  useEffect(() => {
    setNowMs(Date.now());
    const intervalId = window.setInterval(
      () => setNowMs(Date.now()),
      ELAPSED_TICK_MS,
    );
    return () => window.clearInterval(intervalId);
  }, []);

  if (nowMs === null) return null;
  return (
    <span className="text-muted-foreground font-mono text-xs tabular-nums">
      {formatCountdown((nowMs - new Date(startedAt).getTime()) / 1_000)}
    </span>
  );
}

function SetupHeader({ subtitle, startedAt }: SetupHeaderProps) {
  return (
    <div className="flex items-start gap-3">
      <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
        <GithubLogo aria-hidden className="size-5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="text-base font-semibold">Setting up your repository</h2>
        <p aria-live="polite" className="text-muted-foreground text-sm">
          {subtitle}
        </p>
      </div>
      {startedAt === null ? null : <ElapsedClock startedAt={startedAt} />}
    </div>
  );
}

function StepIndicator({ state }: StepIndicatorProps) {
  switch (state) {
    case AssessmentProvisioningStepState.Done:
      return (
        <span className="bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full transition-colors duration-300">
          <Check aria-hidden weight="bold" className="size-3.5" />
        </span>
      );
    case AssessmentProvisioningStepState.Active:
      return (
        <span className="bg-primary/10 relative flex size-6 shrink-0 items-center justify-center rounded-full">
          <span
            aria-hidden
            className="border-primary absolute inset-0 animate-spin rounded-full border-2 border-t-transparent motion-reduce:animate-none"
          />
          <span aria-hidden className="bg-primary size-2 rounded-full" />
        </span>
      );
    case AssessmentProvisioningStepState.Stalled:
      return (
        <span className="bg-destructive/10 text-destructive flex size-6 shrink-0 items-center justify-center rounded-full">
          <WarningCircle aria-hidden weight="bold" className="size-3.5" />
        </span>
      );
    case AssessmentProvisioningStepState.Pending:
      return (
        <span className="border-border bg-background flex size-6 shrink-0 items-center justify-center rounded-full border">
          <span
            aria-hidden
            className="bg-muted-foreground/40 size-1.5 rounded-full"
          />
        </span>
      );
  }
}

// The connector below a done step is filled, so the finished run reads as one line.
function SetupStep({ step, state, isLast }: SetupStepProps) {
  const copy = ASSESSMENT_PROVISIONING_STEP_COPY[step];
  const isCurrent =
    state === AssessmentProvisioningStepState.Active ||
    state === AssessmentProvisioningStepState.Stalled;

  return (
    <li
      aria-current={isCurrent ? "step" : undefined}
      className="relative flex gap-3 pb-5 last:pb-0"
    >
      {isLast ? null : (
        <span
          aria-hidden
          className={cn(
            "absolute top-7 bottom-1 left-3 w-px -translate-x-1/2 transition-colors duration-500",
            state === AssessmentProvisioningStepState.Done
              ? "bg-primary"
              : "bg-border",
          )}
        />
      )}
      <StepIndicator state={state} />
      <div className="flex min-w-0 flex-col gap-0.5 pt-0.5">
        {state === AssessmentProvisioningStepState.Active ? (
          <AnimatedShinyText className="mx-0 text-sm font-medium">
            {copy.label}
          </AnimatedShinyText>
        ) : (
          <span
            className={cn(
              "text-sm",
              state === AssessmentProvisioningStepState.Pending
                ? "text-muted-foreground"
                : "font-medium",
            )}
          >
            {copy.label}
          </span>
        )}
        {isCurrent ? (
          <span className="text-muted-foreground animate-in fade-in slide-in-from-top-1 text-xs text-pretty duration-300">
            {copy.detail}
          </span>
        ) : null}
      </div>
    </li>
  );
}

// Before the run reports its first step, the steps it will most likely take are
// shown with the first underway: a queued job starts there.
function LiveRepositorySetup({
  assessmentId,
  environment,
}: LiveRepositorySetupProps) {
  const { progress, isStalled, reconnect } = useAssessmentProvisioningFeed({
    assessmentId,
    environment,
  });
  const steps =
    progress?.steps ??
    buildAssessmentProvisioningSteps({ environment, isTemplated: false });
  const activeIndex =
    progress === null ? 0 : Math.max(0, steps.indexOf(progress.activeStep));
  const isSucceeded =
    progress?.outcome === AssessmentProvisioningOutcome.Succeeded;
  const completedFraction = isSucceeded
    ? 1
    : (activeIndex + 0.5) / steps.length;

  const subtitle = (() => {
    if (isSucceeded) return "All set. Opening your repository…";
    if (isStalled) return "This is taking longer than it should.";
    if (progress === null) return "Starting up…";
    const stepCount = `Step ${activeIndex + 1} of ${steps.length}`;
    return progress.attempt > 0
      ? `${stepCount} · GitHub hiccupped, trying again`
      : stepCount;
  })();

  return (
    <Card className="gap-5">
      <CardContent className="flex flex-col gap-5">
        <SetupHeader
          subtitle={subtitle}
          startedAt={progress?.startedAt ?? null}
        />
        <div
          role="progressbar"
          aria-label="Repository setup"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(completedFraction * 100)}
          className="bg-muted h-1 overflow-hidden rounded-full"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none",
              isStalled ? "bg-destructive" : "bg-primary",
            )}
            style={{ width: `${completedFraction * 100}%` }}
          />
        </div>
        <ol className="flex flex-col">
          {steps.map((step, index) => (
            <SetupStep
              key={step}
              step={step}
              state={toStepState({
                index,
                activeIndex,
                isSucceeded,
                isStalled,
              })}
              isLast={index === steps.length - 1}
            />
          ))}
        </ol>
        {isStalled ? (
          <div className="border-border flex flex-wrap items-center gap-2 border-t pt-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="cursor-pointer"
              onClick={reconnect}
            >
              <ArrowClockwise aria-hidden />
              Check again
            </Button>
            <RetryProvisioningButton
              assessmentId={assessmentId}
              onRetried={reconnect}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// GitHub's own error text is for the workspace; the candidate only needs a way on.
function FailedRepositorySetup({ assessmentId }: FailedRepositorySetupProps) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3">
        <span className="bg-destructive/10 text-destructive flex size-10 shrink-0 items-center justify-center rounded-xl">
          <WarningCircle aria-hidden className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold">
              We couldn&apos;t set up your repository
            </h2>
            <p className="text-muted-foreground text-sm text-pretty">
              Something went wrong talking to GitHub. Trying again starts the
              setup over.
            </p>
          </div>
          <RetryProvisioningButton assessmentId={assessmentId} />
        </div>
      </CardContent>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A failed run gets no stream: it would settle at once and refresh the page in a
// loop. A retry clears the failure, and the refresh mounts a live feed afresh.
/** The live, step-by-step view of an accepted assessment's repository being set up. */
export function RepositorySetupProgress({
  assessmentId,
  environment,
  hasFailed,
}: RepositorySetupProgressProps) {
  if (hasFailed) return <FailedRepositorySetup assessmentId={assessmentId} />;
  return (
    <LiveRepositorySetup assessmentId={assessmentId} environment={environment} />
  );
}
