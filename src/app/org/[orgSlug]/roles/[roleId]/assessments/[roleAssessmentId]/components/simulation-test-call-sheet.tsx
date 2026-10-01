"use client";

import {
  CheckCircle,
  Circle,
  CircleNotch,
  Microphone,
  MicrophoneSlash,
  Phone,
  PhoneDisconnect,
} from "@phosphor-icons/react";
import { differenceInSeconds } from "date-fns";
import { useEffect, useEffectEvent, useState } from "react";
import { SimulationCaptions } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/simulation-captions";
import { useSimulationCall } from "@/hooks/use-simulation-call";
import {
  SIMULATION_PERSONA_MOOD_MAX,
  SIMULATION_PREVIEW_MAX_CALL_MINUTES,
} from "@/lib/constants/simulations";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import {
  SimulationCallEndReason,
  SimulationCallFailureCode,
  SimulationCallOutcome,
  SimulationCallStatus,
  SimulationConversationPurpose,
  SimulationPersonaTool,
  SimulationSpeaker,
} from "@/lib/enums/simulations";
import { cn } from "@/lib/helpers/common/cn";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { findRevealedHiddenFacts } from "@/lib/helpers/simulations/find-revealed-hidden-facts";
import { hashSimulationExercise } from "@/lib/helpers/simulations/hash-simulation-exercise";
import type { SimulationExercise, SimulationSetMoodArgs } from "@/lib/schemas";
import type {
  SimulationCallState,
  SimulationCaptionLine,
  SimulationTestCallToolCall,
} from "@/lib/types/simulations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shadcn-components/sheet";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { MicLevelMeter } from "@/shared-components/mic-level-meter";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationTestCallSheetProps = {
  organizationId: string;
  roleAssessmentId: string;
  /** The scenario as it stands in the editor. */
  exercise: SimulationExercise;
  /** True while the scenario has gaps the persona can't be compiled without. */
  isDisabled: boolean;
  /** Called with the scenario's fingerprint once a call it dialled connects. */
  onTested: (exercisesHash: string) => void;
};

type TestCallSessionProps = Omit<SimulationTestCallSheetProps, "isDisabled"> & {
  onCallAgain: () => void;
};

type TestCallStatusLineProps = {
  state: SimulationCallState;
};

type TestCallControlsProps = {
  state: SimulationCallState;
  onAnswer: () => void;
  onHangUp: () => void;
  onToggleMute: () => void;
  onCallAgain: () => void;
};

type TestCallRailProps = {
  exercise: SimulationExercise;
  captions: readonly SimulationCaptionLine[];
  toolCalls: readonly SimulationTestCallToolCall[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLOCK_TICK_MS = 1_000;

const CALL_OUTCOME_LABELS: Record<SimulationCallOutcome, string> = {
  [SimulationCallOutcome.Resolved]: "Resolved",
  [SimulationCallOutcome.PartiallyResolved]: "Partly resolved",
  [SimulationCallOutcome.GaveUp]: "Gave up",
  [SimulationCallOutcome.EscalatedToSupervisor]: "Asked for a supervisor",
  [SimulationCallOutcome.AbusiveAgent]: "Left over the agent's conduct",
};

const CALL_END_LABELS: Record<SimulationCallEndReason, string> = {
  [SimulationCallEndReason.CandidateHungUp]: "You ended the call.",
  [SimulationCallEndReason.CallerHungUp]: "The caller hung up.",
  [SimulationCallEndReason.CallCapReached]: `Test calls stop at ${SIMULATION_PREVIEW_MAX_CALL_MINUTES} minutes.`,
  [SimulationCallEndReason.TimeExpired]: "Time ran out.",
  [SimulationCallEndReason.ConnectionLost]: "The connection dropped.",
  [SimulationCallEndReason.Cancelled]: "The call was cancelled.",
};

const CALL_FAILURE_LABELS: Record<SimulationCallFailureCode, string> = {
  [SimulationCallFailureCode.ProviderUnavailable]: "The call couldn't connect.",
  [SimulationCallFailureCode.MicrophoneUnavailable]:
    "Microphone access was turned off. Allow it in your browser's site settings.",
  [SimulationCallFailureCode.ConnectionLost]: "The connection dropped.",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One line for a tool call the persona made. */
function describeToolCall({ toolCall }: SimulationTestCallToolCall): string {
  switch (toolCall.tool) {
    case SimulationPersonaTool.EndCall:
      return `Ended the call: ${CALL_OUTCOME_LABELS[toolCall.args.outcome]}`;
    case SimulationPersonaTool.SetMood:
      return `Mood ${toolCall.args.level}/${SIMULATION_PERSONA_MOOD_MAX}: ${toolCall.args.reason}`;
    default: {
      const unhandled: never = toolCall;
      throw new Error(`Unhandled persona tool: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** The mood the persona last set, or null before it set one. */
function findLatestMood(
  toolCalls: readonly SimulationTestCallToolCall[],
): SimulationSetMoodArgs | null {
  const moods = toolCalls.flatMap(({ toolCall }) =>
    toolCall.tool === SimulationPersonaTool.SetMood ? [toolCall.args] : [],
  );
  return moods.at(-1) ?? null;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Where the call stands, with its running clock against the Test call limit. */
function TestCallStatusLine({ state }: TestCallStatusLineProps) {
  const connectedAtMs =
    state.status === SimulationCallStatus.Live ||
    state.status === SimulationCallStatus.Reconnecting
      ? state.connectedAt.getTime()
      : null;
  const [now, setNow] = useState(() => new Date());

  // The external system is the wall clock, read only while a call runs.
  useEffect(() => {
    if (connectedAtMs === null) return;
    const intervalId = window.setInterval(
      () => setNow(new Date()),
      CLOCK_TICK_MS,
    );
    return () => window.clearInterval(intervalId);
  }, [connectedAtMs]);

  switch (state.status) {
    case SimulationCallStatus.Idle:
      return "Ready when you are.";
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
      const elapsed = Math.max(0, differenceInSeconds(now, state.connectedAt));
      const isCallerSpeaking =
        state.status === SimulationCallStatus.Live && state.isCallerSpeaking;
      return (
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              "bg-muted-foreground/40 size-2 rounded-full",
              isCallerSpeaking && "bg-primary motion-safe:animate-pulse",
            )}
          />
          <span className="font-mono tabular-nums">
            {formatCountdown(elapsed)} /{" "}
            {formatCountdown(SIMULATION_PREVIEW_MAX_CALL_MINUTES * 60)}
          </span>
          {state.status === SimulationCallStatus.Reconnecting
            ? "Reconnecting…"
            : isCallerSpeaking
              ? "Speaking"
              : null}
        </span>
      );
    }
    case SimulationCallStatus.Ended:
      return `${CALL_END_LABELS[state.reason]} ${formatCountdown(state.durationSeconds)} long.`;
    case SimulationCallStatus.Failed:
      return CALL_FAILURE_LABELS[state.code];
    case SimulationCallStatus.Superseded:
      return "This call moved to another tab.";
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled call state: ${JSON.stringify(unhandled)}`);
    }
  }
}

/** The one or two buttons the call's state allows. */
function TestCallControls({
  state,
  onAnswer,
  onHangUp,
  onToggleMute,
  onCallAgain,
}: TestCallControlsProps) {
  switch (state.status) {
    case SimulationCallStatus.Idle:
      return (
        <Button className="cursor-pointer" onClick={onAnswer}>
          <Phone aria-hidden />
          Start call
        </Button>
      );
    case SimulationCallStatus.Connecting:
      return null;
    case SimulationCallStatus.Live:
      return (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="cursor-pointer"
            aria-pressed={state.isMuted}
            onClick={onToggleMute}
          >
            {state.isMuted ? (
              <MicrophoneSlash aria-hidden />
            ) : (
              <Microphone aria-hidden />
            )}
            {state.isMuted ? "Unmute" : "Mute"}
          </Button>
          <Button
            variant="destructive"
            className="cursor-pointer"
            onClick={onHangUp}
          >
            <PhoneDisconnect aria-hidden />
            End
          </Button>
        </div>
      );
    case SimulationCallStatus.Reconnecting:
      return null;
    // Every dial is a fresh conversation, so a retry is a new call anyway.
    case SimulationCallStatus.Failed:
    case SimulationCallStatus.Ended:
    case SimulationCallStatus.Superseded:
      return (
        <Button
          variant="outline"
          className="cursor-pointer"
          onClick={onCallAgain}
        >
          <Phone aria-hidden />
          New call
        </Button>
      );
    default: {
      const unhandled: never = state;
      throw new Error(`Unhandled call state: ${JSON.stringify(unhandled)}`);
    }
  }
}

// The persona's own read of the call, which a candidate never sees: what to
// tune when the caller reveals too much too soon, or never softens.
/** The debug rail: the persona's mood, the hidden facts it has let out, and its tool calls. */
function TestCallRail({ exercise, captions, toolCalls }: TestCallRailProps) {
  const mood = findLatestMood(toolCalls);
  const revealed = findRevealedHiddenFacts({
    hiddenFacts: exercise.persona.hiddenFacts,
    personaLines: captions
      .filter((line) => line.speaker === SimulationSpeaker.Persona)
      .map((line) => line.text),
  });

  return (
    <div className="flex flex-col gap-5 text-sm">
      <section className="flex flex-col gap-1">
        <h3 className="text-muted-foreground text-xs font-medium">Mood</h3>
        {mood === null ? (
          <p className="text-muted-foreground">Not set yet.</p>
        ) : (
          <p>
            <span className="font-mono tabular-nums">
              {mood.level}/{SIMULATION_PERSONA_MOOD_MAX}
            </span>{" "}
            · {mood.reason}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-muted-foreground text-xs font-medium">
          Hidden facts revealed{" "}
          <span className="font-normal">(approximate)</span>
        </h3>
        {revealed.length === 0 ? (
          <p className="text-muted-foreground">This scenario has none.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {revealed.map(({ hiddenFact, isRevealed }) => (
              <li key={hiddenFact.id} className="flex items-start gap-2">
                {isRevealed ? (
                  <CheckCircle
                    aria-label="Revealed"
                    weight="fill"
                    className="text-primary mt-0.5 size-4 shrink-0"
                  />
                ) : (
                  <Circle
                    aria-label="Not revealed yet"
                    className="text-muted-foreground mt-0.5 size-4 shrink-0"
                  />
                )}
                <span className={cn(!isRevealed && "text-muted-foreground")}>
                  {hiddenFact.fact}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-muted-foreground text-xs font-medium">
          Tool calls
        </h3>
        {toolCalls.length === 0 ? (
          <p className="text-muted-foreground">None yet.</p>
        ) : (
          <ol className="flex flex-col gap-1">
            {toolCalls.map((toolCall, index) => (
              <li key={index} className="flex gap-2">
                <span className="text-muted-foreground font-mono text-xs tabular-nums">
                  {formatCountdown(toolCall.atMs / 1000)}
                </span>
                <span>{describeToolCall(toolCall)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

// Keyed by the sheet, so New call starts a fresh runtime rather than reusing
// one that has ended; closing the sheet unmounts it, which ends the call.
/** One Test call: the compact call view over its own runtime, and its debug rail. */
function TestCallSession({
  organizationId,
  roleAssessmentId,
  exercise,
  onTested,
  onCallAgain,
}: TestCallSessionProps) {
  const { controller, toolCalls, failureMessage } = useSimulationCall({
    purpose: SimulationConversationPurpose.Preview,
    organizationId,
    roleAssessmentId,
    exercise,
  });
  const { state } = controller;
  const liveCaptions =
    state.status === SimulationCallStatus.Live ||
    state.status === SimulationCallStatus.Reconnecting
      ? state.captions
      : null;
  // Kept past the end of the call, whose ended state carries no captions, so
  // the transcript and the rail stay readable afterwards.
  const [heardCaptions, setHeardCaptions] = useState<
    readonly SimulationCaptionLine[]
  >([]);
  if (liveCaptions !== null && liveCaptions !== heardCaptions) {
    setHeardCaptions(liveCaptions);
  }
  const isLive = state.status === SimulationCallStatus.Live;
  const callerName =
    exercise.persona.name.trim() === "" ? "The caller" : exercise.persona.name;

  const markTested = useEffectEvent((exercisesHash: string) =>
    onTested(exercisesHash),
  );

  // The external system is SubtleCrypto, which fingerprints the scenario the
  // connected call is hearing.
  useEffect(() => {
    if (!isLive) return;
    let isCancelled = false;
    void hashSimulationExercise(exercise).then((exercisesHash) => {
      if (!isCancelled) markTested(exercisesHash);
    });
    return () => {
      isCancelled = true;
    };
  }, [isLive, exercise]);

  return (
    <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto px-4 pb-4 md:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-muted-foreground text-sm">
            <TestCallStatusLine state={state} />
          </div>
          <TestCallControls
            state={state}
            onAnswer={controller.answer}
            onHangUp={controller.hangUp}
            onToggleMute={controller.toggleMute}
            onCallAgain={onCallAgain}
          />
        </div>
        {isLive && state.microphone !== null ? (
          <MicLevelMeter stream={state.microphone} className="flex-none" />
        ) : null}
        {failureMessage === null ? null : (
          <Alert variant="destructive">
            <AlertDescription>{failureMessage}</AlertDescription>
          </Alert>
        )}
        <SimulationCaptions callerName={callerName} captions={heardCaptions} />
      </div>
      <TestCallRail
        exercise={exercise}
        captions={heardCaptions}
        toolCalls={toolCalls}
      />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The recruiter's way to hear the persona before a candidate does. It runs the
// same relay as a real attempt, but records nothing and never collects.
/** A Test call button that opens a sheet to talk to the draft scenario's caller. */
export function SimulationTestCallSheet({
  organizationId,
  roleAssessmentId,
  exercise,
  isDisabled,
  onTested,
}: SimulationTestCallSheetProps) {
  const [sessionKey, setSessionKey] = useState(0);

  return (
    <Sheet>
      <SheetTrigger asChild>
        <GlassIconButton
          variant={GlassIconButtonVariant.Secondary}
          label={
            isDisabled ? "Test call (fill in the scenario first)" : "Test call"
          }
          disabled={isDisabled}
        >
          <Phone aria-hidden />
        </GlassIconButton>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Test call</SheetTitle>
          <SheetDescription>
            Take the call as a candidate would. Test calls stop at{" "}
            {SIMULATION_PREVIEW_MAX_CALL_MINUTES} minutes and never reach a
            candidate.
          </SheetDescription>
        </SheetHeader>
        <TestCallSession
          key={sessionKey}
          organizationId={organizationId}
          roleAssessmentId={roleAssessmentId}
          exercise={exercise}
          onTested={onTested}
          onCallAgain={() => setSessionKey((current) => current + 1)}
        />
      </SheetContent>
    </Sheet>
  );
}
