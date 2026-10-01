"use client";

import {
  ArrowsClockwise,
  CircleNotch,
  ClosedCaptioning,
  Microphone,
  MicrophoneSlash,
  Phone,
  PhoneDisconnect,
  PhoneIncoming,
  Warning,
  WifiSlash,
} from "@phosphor-icons/react";
import { differenceInSeconds } from "date-fns";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { SimulationCaptions } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/simulation-captions";
import { useCandidateAssessmentActions } from "@/hooks/use-candidate-assessment-actions";
import { useServerNow } from "@/hooks/use-server-now";
import { useSimulationCallController } from "@/hooks/use-simulation-call-controller";
import { useSimulationRing } from "@/hooks/use-simulation-ring";
import { SIMULATION_AUTO_ANSWER_WARNING_SECONDS } from "@/lib/constants/simulations";
import {
  SimulationCallEndReason,
  SimulationCallFailureCode,
  SimulationCallStatus,
} from "@/lib/enums/simulations";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { resolveSimulationAutoAnswerAt } from "@/lib/helpers/simulations/resolve-simulation-auto-answer-at";
import type {
  CandidateSimulationExercise,
  SimulationCallController,
  SimulationCallEndedState,
  SimulationCallFailedState,
  SimulationCallLiveState,
  SimulationCallReconnectingState,
  SimulationCallState,
} from "@/lib/types/simulations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shadcn-components/alert-dialog";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { AlertBanner } from "@/shared-components/alert-banner";
import { MicLevelMeter } from "@/shared-components/mic-level-meter";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationCallPanelProps = {
  assessmentId: string;
  exercise: CandidateSimulationExercise;
  dueAt: Date;
  /** The server's clock when it rendered, which the auto-answer counts against. */
  serverNow: Date;
};

type FinishConfirmation = {
  title: string;
  description: string;
};

type FinishAssessmentControlProps = {
  assessmentId: string;
  label: string;
  /** Asked before finishing; null finishes on the click. */
  confirmation: FinishConfirmation | null;
};

type CallsUnavailableProps = {
  assessmentId: string;
};

type SupersededCallProps = {
  controller: SimulationCallController;
};

type CallStatusLineProps = {
  /** Null where no call runtime is connected. */
  state: SimulationCallState | null;
  maxCallMinutes: number;
  /** Null until the clock has mounted. */
  now: Date | null;
};

type SimulationCallBodyProps = {
  assessmentId: string;
  exercise: CandidateSimulationExercise;
  controller: SimulationCallController | null;
  secondsToAutoAnswer: number | null;
  isCaptionsOn: boolean;
  onToggleCaptions: () => void;
};

type CallerHeaderProps = {
  callerName: string;
  status: ReactNode;
  isRinging: boolean;
};

type IncomingCallProps = {
  assessmentId: string;
  controller: SimulationCallController;
  /** Null until the clock has mounted. */
  secondsToAutoAnswer: number | null;
};

type LiveCallProps = {
  state: SimulationCallLiveState;
  controller: SimulationCallController;
  callerName: string;
  isCaptionsOn: boolean;
  onToggleCaptions: () => void;
};

type ReconnectingCallProps = {
  state: SimulationCallReconnectingState;
  callerName: string;
  isCaptionsOn: boolean;
};

type EndedCallProps = {
  state: SimulationCallEndedState;
  assessmentId: string;
  callerName: string;
  maxCallMinutes: number;
};

type FailedCallProps = {
  state: SimulationCallFailedState;
  assessmentId: string;
  controller: SimulationCallController;
};

type CallFailureCopy = {
  title: string;
  retryLabel: string;
};

type DescribeCallEndInput = {
  reason: SimulationCallEndReason;
  callerName: string;
  maxCallMinutes: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CALL_FAILURE_COPY: Record<SimulationCallFailureCode, CallFailureCopy> = {
  [SimulationCallFailureCode.ProviderUnavailable]: {
    title: "The call couldn't connect.",
    retryLabel: "Try again",
  },
  [SimulationCallFailureCode.MicrophoneUnavailable]: {
    title: "Microphone access was turned off.",
    retryLabel: "Allow microphone",
  },
  [SimulationCallFailureCode.ConnectionLost]: {
    title: "The connection dropped.",
    retryLabel: "Try again",
  },
};

// Focus on any of these means Space belongs to the element, not to Mute.
const SPACE_OWNING_SELECTOR =
  "input, textarea, select, button, a, [contenteditable='true'], [role='button'], [role='checkbox'], [role='switch'], [data-case-notes]";

const FINISH_WITHOUT_CALLING_CONFIRMATION: FinishConfirmation = {
  title: "Finish without calling?",
  description: "You'll finish without taking the call. This can't be undone.",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One line on why the call ended. */
function describeCallEnd({
  reason,
  callerName,
  maxCallMinutes,
}: DescribeCallEndInput): string {
  switch (reason) {
    case SimulationCallEndReason.CandidateHungUp:
      return "You ended the call.";
    case SimulationCallEndReason.CallerHungUp:
      return `${callerName} hung up.`;
    case SimulationCallEndReason.CallCapReached:
      return `The call reached its ${maxCallMinutes}-minute limit.`;
    case SimulationCallEndReason.TimeExpired:
      return "Time ran out.";
    case SimulationCallEndReason.ConnectionLost:
      return "The connection dropped and the call couldn't be resumed.";
    case SimulationCallEndReason.Cancelled:
      return "The hiring team cancelled this assessment.";
    default: {
      const unhandled: never = reason;
      throw new Error(`Unhandled call end reason: ${String(unhandled)}`);
    }
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Finishing reuses Submit: the server collects a simulation without a commit.
// When the deadline job collected first it refuses, as coding-task Submit does.
function FinishAssessmentControl({
  assessmentId,
  label,
  confirmation,
}: FinishAssessmentControlProps) {
  const router = useRouter();
  const { submitWork } = useCandidateAssessmentActions();
  const [isFinishing, setIsFinishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleFinish() {
    setIsFinishing(true);
    setErrorMessage(null);
    const result = await submitWork({ assessmentId });
    if (!result.ok) {
      setIsFinishing(false);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col items-center gap-2">
      {confirmation === null ? (
        <PrimaryCtaButton
          className="cursor-pointer"
          disabled={isFinishing}
          onClick={handleFinish}
        >
          {isFinishing ? "Finishing…" : label}
        </PrimaryCtaButton>
      ) : (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="cursor-pointer"
              disabled={isFinishing}
            >
              {isFinishing ? "Finishing…" : label}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmation.title}</AlertDialogTitle>
              <AlertDialogDescription>
                {confirmation.description}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="cursor-pointer">
                Not yet
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                className="cursor-pointer"
                onClick={handleFinish}
              >
                Finish
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function CallerHeader({ callerName, status, isRinging }: CallerHeaderProps) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <span className="relative flex size-16 items-center justify-center">
        {isRinging ? (
          <span
            aria-hidden
            className="bg-primary/20 absolute inset-0 rounded-full motion-safe:animate-ping"
          />
        ) : null}
        <span className="bg-primary/10 text-primary relative flex size-16 items-center justify-center rounded-full text-xl font-semibold">
          {callerName.trim().charAt(0).toUpperCase() || (
            <Phone weight="fill" className="size-7" />
          )}
        </span>
      </span>
      <div className="flex flex-col gap-0.5">
        <h2 className="text-lg font-semibold tracking-tight">{callerName}</h2>
        <div className="text-muted-foreground text-sm">{status}</div>
      </div>
    </div>
  );
}

function CallsUnavailable({ assessmentId }: CallsUnavailableProps) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <p className="text-muted-foreground text-sm text-pretty">
        Live calls aren&apos;t switched on here yet. Read the case notes, then
        finish when you&apos;re ready.
      </p>
      <FinishAssessmentControl
        assessmentId={assessmentId}
        label="Finish without calling"
        confirmation={FINISH_WITHOUT_CALLING_CONFIRMATION}
      />
    </div>
  );
}

function IncomingCall({
  assessmentId,
  controller,
  secondsToAutoAnswer,
}: IncomingCallProps) {
  const isWarning =
    secondsToAutoAnswer !== null &&
    secondsToAutoAnswer > 0 &&
    secondsToAutoAnswer <= SIMULATION_AUTO_ANSWER_WARNING_SECONDS;

  return (
    <div className="flex flex-col items-center gap-4">
      {isWarning ? (
        <AlertBanner tone={StatusTone.Amber} icon={PhoneIncoming}>
          The call connects on its own in{" "}
          <span className="font-mono tabular-nums">
            {formatCountdown(secondsToAutoAnswer)}
          </span>
          , so it still gets its full length.
        </AlertBanner>
      ) : null}
      <PrimaryCtaButton
        size="lg"
        className="cursor-pointer"
        onClick={controller.answer}
      >
        <Phone weight="fill" />
        Answer
      </PrimaryCtaButton>
      <p className="text-muted-foreground text-center text-xs text-pretty">
        Take your time with the case notes. The phone keeps ringing until you
        answer.
      </p>
      <FinishAssessmentControl
        assessmentId={assessmentId}
        label="Finish without calling"
        confirmation={FINISH_WITHOUT_CALLING_CONFIRMATION}
      />
    </div>
  );
}

function LiveCall({
  state,
  controller,
  callerName,
  isCaptionsOn,
  onToggleCaptions,
}: LiveCallProps) {
  return (
    <div className="flex flex-col gap-4">
      {state.isMuted ? (
        <AlertBanner tone={StatusTone.Amber} icon={MicrophoneSlash}>
          You&apos;re muted. The caller can&apos;t hear you.
        </AlertBanner>
      ) : null}
      {state.microphone === null || state.isMuted ? null : (
        <div className="flex items-center gap-2">
          <Microphone
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          <MicLevelMeter stream={state.microphone} className="flex-1" />
        </div>
      )}
      {isCaptionsOn ? (
        <SimulationCaptions callerName={callerName} captions={state.captions} />
      ) : null}
      <div className="flex items-center justify-center gap-2">
        <Button
          variant={state.isMuted ? "secondary" : "outline"}
          className="cursor-pointer"
          aria-pressed={state.isMuted}
          aria-keyshortcuts="Space"
          onClick={controller.toggleMute}
        >
          {state.isMuted ? <MicrophoneSlash /> : <Microphone />}
          {state.isMuted ? "Unmute" : "Mute"}
        </Button>
        <Button
          variant={isCaptionsOn ? "secondary" : "outline"}
          className="cursor-pointer"
          aria-pressed={isCaptionsOn}
          onClick={onToggleCaptions}
        >
          <ClosedCaptioning />
          Captions
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" className="cursor-pointer">
              <PhoneDisconnect />
              End call
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>End the call?</AlertDialogTitle>
              <AlertDialogDescription>
                This finishes your assessment.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="cursor-pointer">
                Stay on the call
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                className="cursor-pointer"
                onClick={controller.hangUp}
              >
                End call
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      <p className="text-muted-foreground text-center text-xs">
        Press Space to mute or unmute.
      </p>
    </div>
  );
}

function ReconnectingCall({
  state,
  callerName,
  isCaptionsOn,
}: ReconnectingCallProps) {
  return (
    <div className="flex flex-col gap-4">
      <AlertBanner tone={StatusTone.Amber} icon={WifiSlash}>
        The connection dropped. Reconnecting you to {callerName}…
      </AlertBanner>
      {isCaptionsOn ? (
        <SimulationCaptions callerName={callerName} captions={state.captions} />
      ) : null}
    </div>
  );
}

function EndedCall({
  state,
  assessmentId,
  callerName,
  maxCallMinutes,
}: EndedCallProps) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <p className="text-sm text-pretty">
        {describeCallEnd({ reason: state.reason, callerName, maxCallMinutes })}{" "}
        The call lasted{" "}
        <span className="font-mono tabular-nums">
          {formatCountdown(state.durationSeconds)}
        </span>
        .
      </p>
      <FinishAssessmentControl
        assessmentId={assessmentId}
        label="Finish assessment"
        confirmation={null}
      />
    </div>
  );
}

function FailedCall({ state, assessmentId, controller }: FailedCallProps) {
  const copy = CALL_FAILURE_COPY[state.code];

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <AlertBanner tone={StatusTone.Red} icon={Warning}>
        {copy.title}{" "}
        {state.canRetry
          ? "Your time keeps running, so try again now."
          : "The call can't be resumed."}
      </AlertBanner>
      {state.canRetry ? (
        <PrimaryCtaButton className="cursor-pointer" onClick={controller.retry}>
          <ArrowsClockwise />
          {copy.retryLabel}
        </PrimaryCtaButton>
      ) : (
        <FinishAssessmentControl
          assessmentId={assessmentId}
          label="Finish assessment"
          confirmation={null}
        />
      )}
    </div>
  );
}

function SupersededCall({ controller }: SupersededCallProps) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <p className="text-muted-foreground text-sm text-pretty">
        This call is open in another tab or window. Only one can be on the call.
      </p>
      <Button
        variant="outline"
        className="cursor-pointer"
        onClick={controller.rejoin}
      >
        <Phone />
        Take the call here
      </Button>
    </div>
  );
}

/** Under the caller's name: how long the call can run, where it stands, or how long it has run. */
function CallStatusLine({ state, maxCallMinutes, now }: CallStatusLineProps) {
  if (state === null) return `Up to ${pluralize(maxCallMinutes, "minute")}`;

  switch (state.status) {
    case SimulationCallStatus.Idle:
      return "Incoming call";
    case SimulationCallStatus.Connecting:
      return (
        <span className="inline-flex items-center gap-1.5">
          <CircleNotch
            aria-hidden
            className="size-3.5 motion-safe:animate-spin"
          />
          Connecting…
        </span>
      );
    case SimulationCallStatus.Live:
    case SimulationCallStatus.Reconnecting: {
      const elapsed =
        now === null
          ? 0
          : Math.max(0, differenceInSeconds(now, state.connectedAt));
      const isCallerSpeaking =
        state.status === SimulationCallStatus.Live && state.isCallerSpeaking;
      return (
        <span
          className={cn(
            "font-mono tabular-nums",
            isCallerSpeaking && "text-primary",
          )}
        >
          {formatCountdown(elapsed)}
          {isCallerSpeaking ? " · Speaking" : ""}
        </span>
      );
    }
    case SimulationCallStatus.Ended:
      return "Call ended";
    case SimulationCallStatus.Failed:
      return "Call interrupted";
    case SimulationCallStatus.Superseded:
      return "On another tab";
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled call state: ${JSON.stringify(unhandled)}`);
    }
  }
}

function SimulationCallBody({
  assessmentId,
  exercise,
  controller,
  secondsToAutoAnswer,
  isCaptionsOn,
  onToggleCaptions,
}: SimulationCallBodyProps) {
  if (controller === null)
    return <CallsUnavailable assessmentId={assessmentId} />;
  const { state } = controller;

  switch (state.status) {
    case SimulationCallStatus.Idle:
      return (
        <IncomingCall
          assessmentId={assessmentId}
          controller={controller}
          secondsToAutoAnswer={secondsToAutoAnswer}
        />
      );
    case SimulationCallStatus.Connecting:
      return (
        <p className="text-muted-foreground text-center text-sm">
          Connecting you to {exercise.callerName}. Your microphone turns on when
          the call does.
        </p>
      );
    case SimulationCallStatus.Live:
      return (
        <LiveCall
          state={state}
          controller={controller}
          callerName={exercise.callerName}
          isCaptionsOn={isCaptionsOn}
          onToggleCaptions={onToggleCaptions}
        />
      );
    case SimulationCallStatus.Reconnecting:
      return (
        <ReconnectingCall
          state={state}
          callerName={exercise.callerName}
          isCaptionsOn={isCaptionsOn}
        />
      );
    case SimulationCallStatus.Ended:
      return (
        <EndedCall
          state={state}
          assessmentId={assessmentId}
          callerName={exercise.callerName}
          maxCallMinutes={exercise.maxCallMinutes}
        />
      );
    case SimulationCallStatus.Failed:
      return (
        <FailedCall
          state={state}
          assessmentId={assessmentId}
          controller={controller}
        />
      );
    case SimulationCallStatus.Superseded:
      return <SupersededCall controller={controller} />;
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled call state: ${JSON.stringify(unhandled)}`);
    }
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Renders whatever the controller says; with no controller connected the call
// can't ring, so the candidate can only read the notes and finish.
/** The phone side of a simulation: ringing, the live call, and how it ended. */
export function SimulationCallPanel({
  assessmentId,
  exercise,
  dueAt,
  serverNow,
}: SimulationCallPanelProps) {
  const controller = useSimulationCallController();
  const now = useServerNow({ serverNow, tickMs: 1_000 });
  const [isCaptionsOn, setIsCaptionsOn] = useState(false);
  const state = controller?.state ?? null;
  const isRinging = state?.status === SimulationCallStatus.Idle;
  const autoAnswerAt = resolveSimulationAutoAnswerAt({
    dueAt,
    maxCallMinutes: exercise.maxCallMinutes,
  });
  const secondsToAutoAnswer =
    now === null ? null : differenceInSeconds(autoAnswerAt, now);
  const isAutoAnswerDue =
    isRinging && secondsToAutoAnswer !== null && secondsToAutoAnswer <= 0;
  const isLive = state?.status === SimulationCallStatus.Live;

  useSimulationRing(isRinging);

  // Read through effect events, so a controller that is rebuilt each render
  // doesn't re-run the effects below.
  const answerCall = useEffectEvent(() => controller?.answer());
  const toggleMute = useEffectEvent(() => controller?.toggleMute());

  // The external system is the call: an unanswered phone connects on its own.
  useEffect(() => {
    if (isAutoAnswerDue) answerCall();
  }, [isAutoAnswerDue]);

  // The external system is the keyboard. Escape is left alone so it can never
  // end the call by accident.
  useEffect(() => {
    if (!isLive) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      if (
        event.target instanceof Element &&
        event.target.closest(SPACE_OWNING_SELECTOR)
      )
        return;
      event.preventDefault();
      toggleMute();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isLive]);

  return (
    <Card className="lg:sticky lg:top-4">
      <CardContent className="flex flex-col gap-6">
        <CallerHeader
          callerName={exercise.callerName}
          isRinging={isRinging}
          status={
            <CallStatusLine
              state={state}
              maxCallMinutes={exercise.maxCallMinutes}
              now={now}
            />
          }
        />
        <SimulationCallBody
          assessmentId={assessmentId}
          exercise={exercise}
          controller={controller}
          secondsToAutoAnswer={secondsToAutoAnswer}
          isCaptionsOn={isCaptionsOn}
          onToggleCaptions={() => {
            setIsCaptionsOn(!isCaptionsOn);
            controller?.reportCaptions(!isCaptionsOn);
          }}
        />
      </CardContent>
    </Card>
  );
}
