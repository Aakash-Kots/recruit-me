"use client";

import { ArrowRight, GitCommit, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AssessmentSubmissionScene } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-submission-scene";
import { useAssessmentCountdown } from "@/hooks/use-assessment-countdown";
import { useAssessmentRecordingSession } from "@/hooks/use-assessment-recording-session";
import { useCandidateAssessmentActions } from "@/hooks/use-candidate-assessment-actions";
import { ASSESSMENT_RECORDING_SUBMIT_FLUSH_TIMEOUT_MS } from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingEndReason,
  RecorderStatus,
} from "@/lib/enums/assessment-recordings";
import {
  AssessmentCountdownStage,
  SubmitAssessmentPhase,
} from "@/lib/enums/assessments";
import { cn } from "@/lib/helpers/common/cn";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shadcn-components/alert-dialog";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { useAssessmentSubmissionStore } from "@/stores/assessment-submission-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SubmitAssessmentFooterProps = {
  assessmentId: string;
  /** Who receives the work, named as the submission scene delivers it. */
  workspaceName: string;
  /** The branch whose latest commit becomes the submission; null before a repository exists. */
  defaultBranch: string | null;
  /** Commits read from the repository so far; null before any could be read. */
  commitCount: number | null;
  /** A timed attempt's time-up, or null for a take-home with no running clock. */
  timedDueAt: Date | null;
  serverNow: Date;
};

type DescribeSubmitButtonInput = {
  phase: SubmitAssessmentPhase;
  pendingUploadCount: number;
};

type StageNoticeProps = {
  stage: AssessmentCountdownStage | null;
};

type SubmissionSummaryProps = {
  defaultBranch: string | null;
  commitCount: number | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FOOTER_STAGE_CLASSES: Record<AssessmentCountdownStage, string> = {
  [AssessmentCountdownStage.Running]: "bg-transparent",
  [AssessmentCountdownStage.Warning]: "bg-status-amber-muted",
  [AssessmentCountdownStage.Urgent]: "bg-destructive/10",
  [AssessmentCountdownStage.TimeUp]: "bg-destructive/10",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function describeSubmitButton({
  phase,
  pendingUploadCount,
}: DescribeSubmitButtonInput): string {
  switch (phase) {
    case SubmitAssessmentPhase.Idle:
      return "Submit assessment";
    case SubmitAssessmentPhase.SavingRecording:
      return pendingUploadCount > 0
        ? `Saving recording (${pendingUploadCount} left)…`
        : "Saving recording…";
    case SubmitAssessmentPhase.Submitting:
      return "Submitting…";
    case SubmitAssessmentPhase.Submitted:
      return "Submitted";
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Running and a take-home need no notice: the tinted bar is quiet until time is short.
function StageNotice({ stage }: StageNoticeProps) {
  switch (stage) {
    case AssessmentCountdownStage.Warning:
      return (
        <p className="text-status-amber flex items-center gap-2 text-sm font-medium">
          <Warning aria-hidden className="size-4" />
          15 minutes left. Push your work now; only pushed commits are
          collected.
        </p>
      );
    case AssessmentCountdownStage.Urgent:
      return (
        <p className="text-destructive flex items-center gap-2 text-sm font-medium">
          <Warning aria-hidden className="size-4" />5 minutes left. Push now.
        </p>
      );
    case AssessmentCountdownStage.Running:
    case AssessmentCountdownStage.TimeUp:
    case null:
      return null;
  }
}

function SubmissionSummary({
  defaultBranch,
  commitCount,
}: SubmissionSummaryProps) {
  return (
    <p className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <GitCommit aria-hidden className="size-4 shrink-0" />
      <span>
        Submits your latest pushed commit on{" "}
        {defaultBranch === null ? (
          "the default branch"
        ) : (
          <code className="text-foreground font-mono text-xs">
            {defaultBranch}
          </code>
        )}
      </span>
      {commitCount === null ? null : (
        <>
          <span aria-hidden>·</span>
          <span className="tabular-nums">
            {pluralize(commitCount, "commit")} pushed
          </span>
        </>
      )}
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Submitting freezes the repository and cannot be undone, so it sits behind an
// explicit confirmation. A recorded attempt ends its take and gives the upload
// queue a bounded head start first; what is left uploads inside the grace. The
// submission scene covers the screen from confirm, and the page only refreshes
// to the receipt once its delivered beat has played.
/** The working screen's pinned footer: what gets submitted, how close time-up is, and Submit. */
export function SubmitAssessmentFooter({
  assessmentId,
  workspaceName,
  defaultBranch,
  commitCount,
  timedDueAt,
  serverNow,
}: SubmitAssessmentFooterProps) {
  const router = useRouter();
  const recorder = useAssessmentRecordingSession();
  const { submitWork } = useCandidateAssessmentActions();
  const { stage } = useAssessmentCountdown({ timedDueAt, serverNow });
  const [phase, setPhase] = useState(SubmitAssessmentPhase.Idle);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const isSubmitting = phase !== SubmitAssessmentPhase.Idle;
  const beginSubmission = useAssessmentSubmissionStore(
    (state) => state.beginSubmission,
  );
  const endSubmission = useAssessmentSubmissionStore(
    (state) => state.endSubmission,
  );

  async function handleConfirm() {
    setIsConfirmOpen(false);
    setErrorMessage(null);
    // A live refresh after the submit lands would swap in the receipt mid-scene.
    beginSubmission(assessmentId);
    if (recorder !== null) {
      setPhase(SubmitAssessmentPhase.SavingRecording);
      if (recorder.status === RecorderStatus.Recording) {
        await recorder.stop(AssessmentRecordingEndReason.Completed);
      }
      await Promise.race([
        recorder.flush(),
        new Promise((resolve) =>
          window.setTimeout(
            resolve,
            ASSESSMENT_RECORDING_SUBMIT_FLUSH_TIMEOUT_MS,
          ),
        ),
      ]);
    }
    setPhase(SubmitAssessmentPhase.Submitting);
    const result = await submitWork({ assessmentId });
    if (!result.ok) {
      endSubmission();
      setPhase(SubmitAssessmentPhase.Idle);
      setErrorMessage(result.error.message);
      // The capture is still live, so the candidate keeps working on a new take;
      // if it cannot begin, the resume gate takes over.
      if (recorder !== null) void recorder.start();
      return;
    }
    setPhase(SubmitAssessmentPhase.Submitted);
  }

  // The solid base keeps a tinted stage opaque, and the strip above fades content
  // scrolling under it. The top margin clears that strip at the end of the page;
  // the negative bottom margin cancels the frame's padding so the bar never lifts.
  return (
    <div className="bg-background before:from-background sticky bottom-0 z-10 mt-10 -mb-16 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-10 before:bg-linear-to-t before:to-transparent">
      {isSubmitting ? (
        <AssessmentSubmissionScene
          phase={phase}
          workspaceName={workspaceName}
          defaultBranch={defaultBranch}
          hasRecording={recorder !== null}
          onDelivered={() => router.refresh()}
        />
      ) : null}
      <div
        className={cn(
          "border-border flex flex-col gap-3 rounded-t-xl border-t px-4 py-4 transition-colors",
          FOOTER_STAGE_CLASSES[stage ?? AssessmentCountdownStage.Running],
        )}
      >
        <div aria-live="polite">
          <StageNotice stage={stage} />
        </div>
        {errorMessage === null ? null : (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SubmissionSummary
            defaultBranch={defaultBranch}
            commitCount={commitCount}
          />

          {stage === AssessmentCountdownStage.TimeUp ? (
            <p className="text-sm font-medium">
              Time&apos;s up. Collecting your work…
            </p>
          ) : (
            <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
              <AlertDialogTrigger asChild>
                <PrimaryCtaButton
                  className="shrink-0 cursor-pointer self-end sm:self-auto"
                  disabled={isSubmitting}
                >
                  {describeSubmitButton({
                    phase,
                    pendingUploadCount: recorder?.pendingUploadCount ?? 0,
                  })}
                  {isSubmitting ? null : <ArrowRight aria-hidden />}
                </PrimaryCtaButton>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Submit your assessment?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Your latest pushed commit on{" "}
                    {defaultBranch ?? "the default branch"} becomes your
                    submission. Your repository becomes read-only and the time
                    window closes. You can&apos;t undo this.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="cursor-pointer">
                    Cancel
                  </AlertDialogCancel>
                  {/* AlertDialogAction can't take the glass styling, so the dialog is
                      controlled and this closes it by hand. */}
                  <PrimaryCtaButton
                    className="cursor-pointer"
                    onClick={handleConfirm}
                  >
                    Submit
                  </PrimaryCtaButton>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
    </div>
  );
}
