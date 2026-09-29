"use client";

import {
  Check,
  GitBranch,
  LockSimple,
  VideoCamera,
} from "@phosphor-icons/react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Transition,
} from "motion/react";
import { useEffect, useEffectEvent, useState } from "react";
import { createPortal } from "react-dom";
import {
  ASSESSMENT_SUBMISSION_BEAT_MS,
  ASSESSMENT_SUBMISSION_DELIVERED_HOLD_MS,
} from "@/lib/constants/assessments";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import {
  AssessmentSubmissionBeat,
  SubmitAssessmentPhase,
} from "@/lib/enums/assessments";
import { cn } from "@/lib/helpers/common/cn";
import { toInitials } from "@/lib/helpers/common/to-initials";
import { AnimatedStatusLine } from "@/shared-components/animated-status-line";
import { Rise } from "@/shared-components/rise";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentSubmissionSceneProps = {
  phase: SubmitAssessmentPhase;
  workspaceName: string;
  /** The branch whose head is submitted; null before a repository exists. */
  defaultBranch: string | null;
  /** Whether the attempt records its screen, which adds a beat for the last segments. */
  hasRecording: boolean;
  /** Called once the delivered beat has held, so the caller can move the page on. */
  onDelivered: () => void;
};

type ResolveReachableBeatIndexInput = {
  phase: SubmitAssessmentPhase;
  beats: readonly AssessmentSubmissionBeat[];
};

type DescribeBeatInput = {
  beat: AssessmentSubmissionBeat;
  workspaceName: string;
  defaultBranch: string | null;
};

type SceneRepositoryProps = {
  defaultBranch: string | null;
  hasRecording: boolean;
  isSavingRecording: boolean;
  /** The commits have been gathered: at or past the gathering beat. */
  isGathered: boolean;
  /** The head is locked in: at or past the sealing beat. */
  isSealed: boolean;
};

type SceneConnectorProps = {
  isSending: boolean;
  isDelivered: boolean;
};

type SceneDestinationProps = {
  workspaceName: string;
  isDelivered: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Every beat in the order the scene plays them, so ranks can be compared. */
const BEAT_ORDER: readonly AssessmentSubmissionBeat[] = Object.values(
  AssessmentSubmissionBeat,
);

const BEATS_WITHOUT_RECORDING: readonly AssessmentSubmissionBeat[] =
  BEAT_ORDER.filter(
    (beat) => beat !== AssessmentSubmissionBeat.SavingRecording,
  );

const COMMIT_ROW_COUNT = 4;

const COMMIT_LIGHT_STAGGER_MS = 100;

const INBOX_ROW_COUNT = 3;

const FADE_TRANSITION: Transition = { duration: 0.25, ease: "easeOut" };

const SPRING_TRANSITION: Transition = {
  type: "spring",
  bounce: 0.35,
  duration: 0.5,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A beat past what the submission has actually done is never shown: the recording
// beat holds while segments upload, and the delivered beat waits for the server.
function resolveReachableBeatIndex({
  phase,
  beats,
}: ResolveReachableBeatIndexInput): number {
  switch (phase) {
    case SubmitAssessmentPhase.Idle:
    case SubmitAssessmentPhase.SavingRecording:
      return 0;
    case SubmitAssessmentPhase.Submitting:
      return beats.indexOf(AssessmentSubmissionBeat.Sending);
    case SubmitAssessmentPhase.Submitted:
      return beats.length - 1;
  }
}

function describeBeat({
  beat,
  workspaceName,
  defaultBranch,
}: DescribeBeatInput): string {
  switch (beat) {
    case AssessmentSubmissionBeat.SavingRecording:
      return "Saving your screen recording";
    case AssessmentSubmissionBeat.Gathering:
      return `Gathering your commits on ${defaultBranch ?? "the default branch"}`;
    case AssessmentSubmissionBeat.Sealing:
      return "Locking in your latest commit";
    case AssessmentSubmissionBeat.Sending:
      return `Sending your work to ${workspaceName}`;
    case AssessmentSubmissionBeat.Delivered:
      return `Delivered to ${workspaceName}`;
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The recording strip fills while segments upload, then the commits light up
// oldest first, and the head is ringed and the repository locked.
function SceneRepository({
  defaultBranch,
  hasRecording,
  isSavingRecording,
  isGathered,
  isSealed,
}: SceneRepositoryProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      className={cn(
        "bg-background flex min-w-0 flex-1 flex-col gap-3 rounded-xl border p-3 transition-colors duration-500",
        isSealed ? "border-primary/40" : "border-border",
      )}
    >
      <Rise at={0.05} className="flex items-center gap-1.5">
        <GitBranch className="text-muted-foreground size-3.5 shrink-0" />
        <span className="text-muted-foreground truncate font-mono text-[0.6875rem]">
          {defaultBranch ?? "main"}
        </span>
        <AnimatePresence>
          {isSealed ? (
            <motion.span
              key="lock"
              className="bg-primary/10 text-primary ml-auto flex size-5 shrink-0 items-center justify-center rounded-full"
              initial={prefersReducedMotion ? false : { scale: 0, rotate: -30 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={
                prefersReducedMotion
                  ? REDUCED_MOTION_TRANSITION
                  : SPRING_TRANSITION
              }
            >
              <LockSimple weight="fill" className="size-3" />
            </motion.span>
          ) : null}
        </AnimatePresence>
      </Rise>

      {hasRecording ? (
        <Rise
          at={0.1}
          className="bg-muted/60 flex items-center gap-2 rounded-lg px-2 py-1.5"
        >
          {isGathered ? (
            <Check weight="bold" className="text-primary size-3.5 shrink-0" />
          ) : (
            <VideoCamera className="text-muted-foreground size-3.5 shrink-0" />
          )}
          <div className="bg-muted h-1 flex-1 overflow-hidden rounded-full">
            <motion.div
              className="bg-primary h-full origin-left rounded-full"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: isGathered ? 1 : isSavingRecording ? 0.8 : 0 }}
              transition={
                prefersReducedMotion
                  ? REDUCED_MOTION_TRANSITION
                  : { duration: isGathered ? 0.25 : 1.6, ease: "easeOut" }
              }
            />
          </div>
        </Rise>
      ) : null}

      <ol className="relative flex flex-col gap-2.5">
        <span
          aria-hidden
          className="bg-border absolute top-2 bottom-2 left-[5px] w-px"
        />
        {Array.from({ length: COMMIT_ROW_COUNT }, (_, index) => {
          const isHead = index === 0;
          return (
            <Rise
              key={index}
              at={0.12 + index * 0.06}
              className="relative flex items-center gap-2.5"
            >
              <span className="relative flex size-[11px] shrink-0 items-center justify-center">
                {isHead && isSealed && !prefersReducedMotion ? (
                  <motion.span
                    className="border-primary absolute inset-0 rounded-full border"
                    initial={{ scale: 1, opacity: 0.8 }}
                    animate={{ scale: 2.4, opacity: 0 }}
                    transition={{ duration: 0.8, ease: "easeOut" }}
                  />
                ) : null}
                {/* Lit oldest first, so the gather climbs the graph to the head. */}
                <span
                  className={cn(
                    "border-background size-[11px] rounded-full border-2 transition-colors duration-300 motion-reduce:transition-none",
                    isGathered ? "bg-primary" : "bg-muted-foreground/35",
                  )}
                  style={{
                    transitionDelay: isGathered
                      ? `${(COMMIT_ROW_COUNT - 1 - index) * COMMIT_LIGHT_STAGGER_MS}ms`
                      : "0ms",
                  }}
                />
              </span>
              <span
                className={cn(
                  "h-1.5 rounded-full transition-colors duration-500",
                  isHead && isSealed
                    ? "bg-primary/40"
                    : "bg-muted-foreground/20",
                  isHead ? "w-3/5" : index % 2 === 0 ? "w-1/2" : "w-2/5",
                )}
              />
              <span className="bg-muted-foreground/15 ml-auto h-1.5 w-7 shrink-0 rounded-full" />
            </Rise>
          );
        })}
      </ol>
    </div>
  );
}

// A packet runs the dashed line on a loop while sending; delivery fills the line.
function SceneConnector({ isSending, isDelivered }: SceneConnectorProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative mx-1 flex h-6 w-10 shrink-0 items-center sm:mx-2 sm:w-20">
      <span className="border-border w-full border-t-2 border-dashed" />
      <motion.span
        className="bg-primary absolute inset-x-0 h-0.5 origin-left rounded-full"
        initial={false}
        animate={{ scaleX: isDelivered ? 1 : 0 }}
        transition={
          prefersReducedMotion
            ? REDUCED_MOTION_TRANSITION
            : { duration: 0.35, ease: "easeOut" }
        }
      />
      {isSending && !isDelivered && !prefersReducedMotion ? (
        <motion.span
          className="bg-primary absolute size-2.5 -translate-x-1/2 rounded-full shadow-[0_0_8px_1px_var(--primary)]"
          initial={{ left: "0%", opacity: 0 }}
          animate={{ left: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 0.8, ease: "easeInOut", repeat: Infinity }}
        />
      ) : null}
    </div>
  );
}

// The workspace's inbox takes a new, highlighted row as the check lands.
function SceneDestination({
  workspaceName,
  isDelivered,
}: SceneDestinationProps) {
  const prefersReducedMotion = useReducedMotion();
  const popTransition = prefersReducedMotion
    ? REDUCED_MOTION_TRANSITION
    : SPRING_TRANSITION;

  return (
    <Rise
      at={0.2}
      className={cn(
        "bg-background flex w-[36%] shrink-0 flex-col items-center gap-3 rounded-xl border p-3 transition-colors duration-500",
        isDelivered ? "border-primary/40" : "border-border",
      )}
    >
      <div className="relative flex size-10 items-center justify-center">
        {isDelivered && !prefersReducedMotion ? (
          <motion.span
            className="bg-primary/30 absolute inset-0 rounded-full"
            initial={{ scale: 1, opacity: 0.7 }}
            animate={{ scale: 2.2, opacity: 0 }}
            transition={{ duration: 0.9, ease: "easeOut" }}
          />
        ) : null}
        <AnimatePresence mode="popLayout" initial={false}>
          {isDelivered ? (
            <motion.span
              key="delivered"
              className="bg-primary text-primary-foreground flex size-10 items-center justify-center rounded-full"
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={popTransition}
            >
              <Check weight="bold" className="size-5" />
            </motion.span>
          ) : (
            <motion.span
              key="workspace"
              className="bg-accent text-accent-foreground flex size-10 items-center justify-center rounded-full text-xs font-semibold"
              exit={{ scale: 0.6, opacity: 0 }}
              transition={FADE_TRANSITION}
            >
              {toInitials(workspaceName)}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <span className="text-muted-foreground max-w-full truncate text-[0.6875rem] font-medium">
        {workspaceName}
      </span>
      <div className="flex w-full flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {isDelivered ? (
            <motion.span
              key="arrival"
              className="bg-primary/15 border-primary/30 flex h-4 items-center gap-1 rounded-md border px-1.5"
              initial={
                prefersReducedMotion ? false : { opacity: 0, y: -6, height: 0 }
              }
              animate={{ opacity: 1, y: 0, height: 16 }}
              transition={popTransition}
            >
              <span className="bg-primary size-1.5 rounded-full" />
              <span className="bg-primary/40 h-1 w-3/5 rounded-full" />
            </motion.span>
          ) : null}
        </AnimatePresence>
        {Array.from({ length: INBOX_ROW_COUNT }, (_, index) => (
          <span
            key={index}
            className="border-border flex h-4 items-center gap-1 rounded-md border px-1.5"
          >
            <span className="bg-muted-foreground/30 size-1.5 rounded-full" />
            <span className="bg-muted-foreground/15 h-1 w-1/2 rounded-full" />
          </span>
        ))}
      </div>
    </Rise>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Portalled so no sticky ancestor's stacking context can put the frame's header
// above it. Each beat holds for its dwell even when the server answers at once,
// so an instant submit still reads as the work being sealed and handed over.
/** A full-screen miniature of the candidate's repository being sealed and delivered to the workspace while Submit runs. */
export function AssessmentSubmissionScene({
  phase,
  workspaceName,
  defaultBranch,
  hasRecording,
  onDelivered,
}: AssessmentSubmissionSceneProps) {
  const prefersReducedMotion = useReducedMotion();
  const beats = hasRecording ? BEAT_ORDER : BEATS_WITHOUT_RECORDING;
  const [beatIndex, setBeatIndex] = useState(0);
  const reachableIndex = resolveReachableBeatIndex({ phase, beats });
  const beat = beats[beatIndex] ?? AssessmentSubmissionBeat.Gathering;
  const isDelivered = beat === AssessmentSubmissionBeat.Delivered;
  const handleDelivered = useEffectEvent(onDelivered);

  // The external system is the wall clock: the scene steps one beat per dwell
  // up to what the submission has reached, and hands off once delivered has held.
  useEffect(() => {
    if (beatIndex < reachableIndex) {
      const timeoutId = window.setTimeout(
        () => setBeatIndex((index) => index + 1),
        ASSESSMENT_SUBMISSION_BEAT_MS,
      );
      return () => window.clearTimeout(timeoutId);
    }
    if (!isDelivered) return;
    const timeoutId = window.setTimeout(
      () => handleDelivered(),
      ASSESSMENT_SUBMISSION_DELIVERED_HOLD_MS,
    );
    return () => window.clearTimeout(timeoutId);
  }, [beatIndex, reachableIndex, isDelivered]);

  const beatRank = BEAT_ORDER.indexOf(beat);

  return createPortal(
    <motion.div
      className="bg-background/85 fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-md"
      initial={prefersReducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={FADE_TRANSITION}
    >
      <div className="flex w-full max-w-2xl flex-col items-center gap-6">
        <div className="flex h-9 items-center overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.h2
              key={isDelivered ? "delivered" : "submitting"}
              className="text-2xl font-semibold tracking-tight"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={FADE_TRANSITION}
            >
              {isDelivered ? "Assessment submitted" : "Submitting your work"}
            </motion.h2>
          </AnimatePresence>
        </div>

        <div
          aria-hidden
          className="bg-sidebar border-border flex w-full items-center rounded-2xl border p-2.5 shadow-sm sm:p-4"
        >
          <SceneRepository
            defaultBranch={defaultBranch}
            hasRecording={hasRecording}
            isSavingRecording={
              beat === AssessmentSubmissionBeat.SavingRecording
            }
            isGathered={
              beatRank >= BEAT_ORDER.indexOf(AssessmentSubmissionBeat.Gathering)
            }
            isSealed={
              beatRank >= BEAT_ORDER.indexOf(AssessmentSubmissionBeat.Sealing)
            }
          />
          <SceneConnector
            isSending={beat === AssessmentSubmissionBeat.Sending}
            isDelivered={isDelivered}
          />
          <SceneDestination
            workspaceName={workspaceName}
            isDelivered={isDelivered}
          />
        </div>

        <AnimatedStatusLine
          label={describeBeat({ beat, workspaceName, defaultBranch })}
        />
      </div>
    </motion.div>,
    document.body,
  );
}
