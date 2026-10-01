"use client";

import { ArrowRight, Check, Clock } from "@phosphor-icons/react";
import { useTransition } from "react";
import { toast } from "sonner";
import { advanceAssessmentFollowUpQuestion } from "@/app/dashboard/actions";
import { useServerNow } from "@/hooks/use-server-now";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
import { FollowUpQuestionState } from "@/lib/enums/assessment-follow-ups";
import { cn } from "@/lib/helpers/common/cn";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import type {
  FollowUpQuestionView,
  ReachedFollowUpQuestion,
} from "@/lib/types/assessment-follow-ups";
import { ScrollArea } from "@/shadcn-components/scroll-area";
import { Skeleton } from "@/shadcn-components/skeleton";
import { CameraSelfView } from "@/shared-components/camera-self-view";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpQuestionPanelProps = {
  assessmentId: string;
  questions: readonly FollowUpQuestionView[];
  currentQuestionId: string | null;
  serverNow: Date;
  /** False outside a live take, so no answer moves on while nothing records it. */
  isLive: boolean;
  onFinish: () => void;
};

type QuestionStepperProps = {
  questions: readonly FollowUpQuestionView[];
  currentQuestionId: string | null;
};

type SuggestedTimeBarProps = {
  question: ReachedFollowUpQuestion;
  serverNow: Date;
};

type CurrentQuestionProps = {
  question: ReachedFollowUpQuestion;
  isLast: boolean;
  isAdvancing: boolean;
  isLive: boolean;
  serverNow: Date;
  onNext: () => void;
  onFinish: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUGGESTED_TIME_TICK_MS = 1_000;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function QuestionStepper({ questions, currentQuestionId }: QuestionStepperProps) {
  return (
    <ol aria-label="Questions" className="flex items-center gap-1.5">
      {questions.map((question, index) => {
        const isCurrent = question.id === currentQuestionId;
        const isAnswered =
          question.state === FollowUpQuestionState.Reached && question.endedAt !== null;
        return (
          <li
            key={question.id}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "size-2 rounded-full",
              isAnswered
                ? "bg-primary"
                : isCurrent
                  ? "bg-primary ring-primary/30 ring-2"
                  : "bg-muted-foreground/30",
            )}
          >
            <span className="sr-only">
              Question {index + 1}
              {isAnswered ? ", answered" : isCurrent ? ", current" : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// A suggestion, never a limit: running over only changes the colour.
function SuggestedTimeBar({ question, serverNow }: SuggestedTimeBarProps) {
  const now = useServerNow({ serverNow, tickMs: SUGGESTED_TIME_TICK_MS });
  const suggestedMs = question.suggestedMinutes * 60_000;
  const elapsedMs = now === null ? 0 : now.getTime() - question.startedAt.getTime();
  const isOver = elapsedMs > suggestedMs;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground flex items-center gap-1.5">
          <Clock aria-hidden className="size-3.5" />
          Suggested ~{question.suggestedMinutes} min
        </span>
        <span
          className={cn(
            "font-mono tabular-nums",
            isOver ? "text-status-amber" : "text-muted-foreground",
          )}
        >
          {now === null
            ? "--:--"
            : isOver
              ? `+${formatCountdown((elapsedMs - suggestedMs) / 1000)} over`
              : `${formatCountdown((suggestedMs - elapsedMs) / 1000)} left`}
        </span>
      </div>
      <div aria-hidden className="bg-muted h-1 overflow-hidden rounded-full">
        <div
          className={cn("h-full rounded-full", isOver ? "bg-status-amber" : "bg-primary")}
          style={{ width: `${Math.min(100, (elapsedMs / suggestedMs) * 100)}%` }}
        />
      </div>
    </div>
  );
}

function CurrentQuestion({
  question,
  isLast,
  isAdvancing,
  isLive,
  serverNow,
  onNext,
  onFinish,
}: CurrentQuestionProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <SuggestedTimeBar key={question.id} question={question} serverNow={serverNow} />

      <ScrollArea className="min-h-0 flex-1">
        {isAdvancing ? (
          <div aria-hidden className="flex flex-col gap-2">
            <Skeleton className="h-4 w-full motion-reduce:animate-none" />
            <Skeleton className="h-4 w-11/12 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-2/3 motion-reduce:animate-none" />
          </div>
        ) : (
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{question.prompt}</p>
        )}
      </ScrollArea>

      {isLast ? (
        <PrimaryCtaButton
          type="button"
          className="cursor-pointer"
          disabled={!isLive}
          onClick={onFinish}
        >
          <Check aria-hidden className="size-4" />
          Finish
        </PrimaryCtaButton>
      ) : (
        <PrimaryCtaButton
          type="button"
          className="cursor-pointer"
          disabled={!isLive || isAdvancing}
          onClick={onNext}
        >
          {isAdvancing ? "Loading next question…" : "Next question"}
          <ArrowRight aria-hidden className="size-4" />
        </PrimaryCtaButton>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Next waits for the server rather than moving first: the next prompt is only
// sent once its marker exists, so there is nothing to show optimistically.
/** The follow-up's right sidebar: progress, the camera bubble, and the question being answered. */
export function FollowUpQuestionPanel({
  assessmentId,
  questions,
  currentQuestionId,
  serverNow,
  isLive,
  onFinish,
}: FollowUpQuestionPanelProps) {
  const [isAdvancing, startAdvancing] = useTransition();

  const currentIndex = questions.findIndex((question) => question.id === currentQuestionId);
  const currentQuestion = questions[currentIndex];

  function handleNext(): void {
    if (currentQuestionId === null) return;
    startAdvancing(async () => {
      // A dropped connection rejects instead of returning a failed result.
      const result = await advanceAssessmentFollowUpQuestion({
        assessmentId,
        questionId: currentQuestionId,
      }).catch(() => null);
      if (result === null || !result.ok) {
        toast.error("The next question could not be loaded", {
          description:
            result === null ? ACTION_FALLBACK_ERROR_MESSAGE : result.error.message,
        });
      }
    });
  }

  return (
    <aside
      aria-label="Follow-up questions"
      className="flex h-full min-h-0 flex-col gap-4 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
          Question {currentIndex === -1 ? 1 : currentIndex + 1} of {questions.length}
        </span>
        <QuestionStepper questions={questions} currentQuestionId={currentQuestionId} />
      </div>

      <CameraSelfView />

      {currentQuestion?.state === FollowUpQuestionState.Reached ? (
        <CurrentQuestion
          question={currentQuestion}
          isLast={currentIndex === questions.length - 1}
          isAdvancing={isAdvancing}
          isLive={isLive}
          serverNow={serverNow}
          onNext={handleNext}
          onFinish={onFinish}
        />
      ) : (
        <p className="text-muted-foreground text-sm text-pretty">
          The first question appears once you start recording.
        </p>
      )}
    </aside>
  );
}
