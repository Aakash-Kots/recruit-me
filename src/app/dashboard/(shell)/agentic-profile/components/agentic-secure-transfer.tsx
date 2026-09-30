"use client";

import {
  ArrowRight,
  EyeSlash,
  LockSimple,
  ShieldCheck,
  TerminalWindow,
} from "@phosphor-icons/react";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
  type Transition,
} from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AgenticConsentColumns } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-consent-columns";
import {
  AGENTIC_TRANSFER_BEAT_MS,
  AGENTIC_TRANSFER_EXAMPLES,
} from "@/lib/constants/agentic-profile";
import { WORKBENCH_REDACTED_SECRET } from "@/lib/constants/workbench";
import { AgenticTransferBeat } from "@/lib/enums/agentic-profile";
import { cn } from "@/lib/helpers/common/cn";
import type {
  AgenticTransferExample,
  AgenticTransferPrompt,
  AgenticTransferToolCall,
} from "@/lib/types/agentic-profile";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { Rise } from "@/shared-components/rise";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TransferSceneState = {
  beat: AgenticTransferBeat;
  exampleIndex: number;
};

// What every piece of the scene reads off the current beat.
type TransferSceneFrame = {
  exampleIndex: number;
  isScanning: boolean;
  isRedacted: boolean;
  isSent: boolean;
  isResetting: boolean;
};

type ScenePaneProps = {
  example: AgenticTransferExample;
  frame: TransferSceneFrame;
};

type PaneFrameProps = {
  icon: ReactNode;
  title: string;
  caption: string;
  children: ReactNode;
};

type PaneBodyProps = {
  frame: TransferSceneFrame;
  children: ReactNode;
};

type RedactedSecretProps = {
  secret: string;
  isRedacted: boolean;
};

type RedactedPromptProps = {
  prompt: AgenticTransferPrompt;
  isRedacted: boolean;
};

type MachineToolCallProps = {
  toolCall: AgenticTransferToolCall;
  /** Where this call's lines sit in the pane's entrance stagger. */
  lineIndex: number;
  isRedacted: boolean;
};

type RecordRowProps = {
  label: string;
  /** Seconds after the record lands at which this row slides in. */
  at: number;
  children: ReactNode;
};

type RedactionSeamProps = {
  isSent: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BEAT_ORDER: readonly AgenticTransferBeat[] =
  Object.values(AgenticTransferBeat);

const INITIAL_SCENE: TransferSceneState = {
  beat: AgenticTransferBeat.Compose,
  exampleIndex: 0,
};

// The frame reduced motion shows: the first turn, redacted and sent.
const STATIC_SCENE: TransferSceneState = {
  beat: AgenticTransferBeat.Hold,
  exampleIndex: 0,
};

const LINE_STAGGER_SECONDS = 0.15;

const RECORD_STAGGER_SECONDS = 0.08;

const DROPPED_LABEL_DELAY_SECONDS = 0.15;

const SWAP_TRANSITION: Transition = { duration: 0.18, ease: "easeOut" };

const COLLAPSE_TRANSITION: Transition = {
  type: "spring",
  bounce: 0,
  visualDuration: 0.4,
};

const RESET_TRANSITION: Transition = { duration: 0.35, ease: "easeOut" };

const SCAN_TRANSITION: Transition = { duration: 0.65, ease: "easeInOut" };

const LOCK_TICK_TRANSITION: Transition = { duration: 0.4, ease: "easeOut" };

const BLURRED_OUT = { opacity: 0, filter: "blur(4px)" };

const SHOWN = { opacity: 1, filter: "blur(0px)" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toSceneFrame({
  beat,
  exampleIndex,
}: TransferSceneState): TransferSceneFrame {
  const beatRank = BEAT_ORDER.indexOf(beat);
  return {
    exampleIndex,
    isScanning: beat === AgenticTransferBeat.Scan,
    isRedacted: beatRank >= BEAT_ORDER.indexOf(AgenticTransferBeat.Redact),
    isSent: beatRank >= BEAT_ORDER.indexOf(AgenticTransferBeat.Send),
    isResetting: beat === AgenticTransferBeat.Reset,
  };
}

function resolveNextScene({
  beat,
  exampleIndex,
}: TransferSceneState): TransferSceneState {
  const nextBeat = BEAT_ORDER[BEAT_ORDER.indexOf(beat) + 1];
  if (nextBeat !== undefined) return { beat: nextBeat, exampleIndex };
  return {
    beat: AgenticTransferBeat.Compose,
    exampleIndex: (exampleIndex + 1) % AGENTIC_TRANSFER_EXAMPLES.length,
  };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function PaneFrame({ icon, title, caption, children }: PaneFrameProps) {
  return (
    <div className="bg-muted/40 border-border flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border">
      <div className="border-border flex items-center gap-2 border-b px-5 py-3 text-xs">
        <span className="text-foreground flex size-4 items-center justify-center">
          {icon}
        </span>
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground ml-auto">{caption}</span>
      </div>
      {children}
    </div>
  );
}

// Keyed by the example so each loop remounts and replays its entrances; the
// reset beat blurs the finished turn out before the next one arrives.
function PaneBody({ frame, children }: PaneBodyProps) {
  return (
    <motion.div
      key={frame.exampleIndex}
      className="relative h-64 overflow-hidden px-5 py-4 font-mono text-xs leading-6"
      initial={false}
      animate={frame.isResetting ? BLURRED_OUT : SHOWN}
      transition={RESET_TRANSITION}
    >
      {children}
    </motion.div>
  );
}

function RedactedSecret({ secret, isRedacted }: RedactedSecretProps) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={isRedacted ? "redacted" : "raw"}
        className={cn(
          isRedacted &&
            "bg-primary/15 text-primary rounded-sm px-1 py-px font-medium",
        )}
        initial={BLURRED_OUT}
        animate={SHOWN}
        exit={BLURRED_OUT}
        transition={SWAP_TRANSITION}
      >
        {isRedacted ? WORKBENCH_REDACTED_SECRET : secret}
      </motion.span>
    </AnimatePresence>
  );
}

function RedactedPrompt({ prompt, isRedacted }: RedactedPromptProps) {
  return (
    <span className="line-clamp-2">
      {prompt.before}
      <RedactedSecret secret={prompt.secret} isRedacted={isRedacted} />
      {prompt.after}
    </span>
  );
}

function ScanBand() {
  return (
    <motion.span
      aria-hidden
      className="via-primary/15 pointer-events-none absolute inset-x-0 top-0 h-1/4 bg-linear-to-b from-transparent to-transparent"
      initial={{ y: "-100%" }}
      animate={{ y: "400%" }}
      transition={SCAN_TRANSITION}
    />
  );
}

function MachineToolCall({
  toolCall,
  lineIndex,
  isRedacted,
}: MachineToolCallProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <Rise at={lineIndex * LINE_STAGGER_SECONDS} className="flex gap-2.5">
        <span className="bg-primary mt-2.25 size-1.5 shrink-0 rounded-full" />
        <span className="truncate">
          <span className="font-medium">{toolCall.tool}</span>
          <span className="text-muted-foreground"> {toolCall.target}</span>
        </span>
      </Rise>
      <Rise at={(lineIndex + 1) * LINE_STAGGER_SECONDS}>
        <motion.div
          className="text-muted-foreground border-border ml-0.5 overflow-hidden border-l pl-4"
          initial={false}
          animate={
            isRedacted
              ? { height: 0, opacity: 0 }
              : { height: "auto", opacity: 1 }
          }
          transition={COLLAPSE_TRANSITION}
        >
          {toolCall.output.map((line) => (
            <div key={line} className="truncate">
              {line}
            </div>
          ))}
        </motion.div>
        {isRedacted ? (
          <Rise
            at={DROPPED_LABEL_DELAY_SECONDS}
            className="text-muted-foreground/80 ml-0.5 flex items-center gap-1.5 border-l border-transparent pl-4 font-sans italic"
          >
            <EyeSlash aria-hidden className="size-3 shrink-0" />
            <span className="truncate">{toolCall.droppedLabel}</span>
          </Rise>
        ) : null}
      </Rise>
    </div>
  );
}

function MachinePane({ example, frame }: ScenePaneProps) {
  return (
    <PaneFrame
      icon={<TerminalWindow aria-hidden className="size-4" />}
      title="Claude Code"
      caption="your machine"
    >
      <PaneBody frame={frame}>
        <div className="flex flex-col gap-3">
          <Rise at={0} className="flex gap-2.5">
            <span className="text-primary shrink-0">›</span>
            <RedactedPrompt
              prompt={example.prompt}
              isRedacted={frame.isRedacted}
            />
          </Rise>
          {example.toolCalls.map((toolCall, index) => (
            <MachineToolCall
              key={toolCall.target}
              toolCall={toolCall}
              lineIndex={1 + index * 2}
              isRedacted={frame.isRedacted}
            />
          ))}
        </div>
        {frame.isScanning ? <ScanBand /> : null}
      </PaneBody>
    </PaneFrame>
  );
}

function RecordRow({ label, at, children }: RecordRowProps) {
  return (
    <Rise
      at={at}
      fromLeft
      className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4"
    >
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0">{children}</span>
    </Rise>
  );
}

function KismetPane({ example, frame }: ScenePaneProps) {
  return (
    <PaneFrame
      icon={
        <span className="font-mono text-xs font-semibold tracking-tighter">
          k/
        </span>
      }
      title="Kismet"
      caption="only you"
    >
      <PaneBody frame={frame}>
        {frame.isSent ? (
          <div className="flex flex-col gap-2">
            <RecordRow label="prompt" at={0}>
              <RedactedPrompt prompt={example.prompt} isRedacted />
            </RecordRow>
            {example.toolCalls.map((toolCall, index) => (
              <RecordRow
                key={toolCall.target}
                label="tool"
                at={(index + 1) * RECORD_STAGGER_SECONDS}
              >
                <span className="block truncate">
                  {[toolCall.tool, toolCall.target, toolCall.keptDetail]
                    .filter((part) => part !== null)
                    .join(" · ")}
                </span>
              </RecordRow>
            ))}
            <RecordRow
              label="usage"
              at={(example.toolCalls.length + 1) * RECORD_STAGGER_SECONDS}
            >
              {example.usage}
            </RecordRow>
          </div>
        ) : (
          <Rise
            at={0}
            className="text-muted-foreground/80 flex h-full items-center justify-center font-sans"
          >
            Nothing arrives until it&apos;s redacted
          </Rise>
        )}
      </PaneBody>
    </PaneFrame>
  );
}

function RedactionSeam({ isSent }: RedactionSeamProps) {
  return (
    <div aria-hidden className="flex shrink-0 items-center gap-3 sm:flex-col">
      <span className="bg-border h-px flex-1 sm:h-auto sm:w-px" />
      <motion.span
        className={cn(
          "bg-background flex size-7 items-center justify-center rounded-full border transition-colors",
          isSent
            ? "border-primary/40 text-primary"
            : "border-border text-muted-foreground",
        )}
        initial={false}
        animate={isSent ? { scale: [1, 1.12, 1] } : { scale: 1 }}
        transition={LOCK_TICK_TRANSITION}
      >
        <LockSimple weight="bold" className="size-3.5" />
      </motion.span>
      <span className="bg-border h-px flex-1 sm:h-auto sm:w-px" />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The scene shows the promise happening: a secret becoming [redacted] and
// output folding away before the record crosses. The exact list sits behind the
// link so the consent step fits on one screen without hiding what is collected.
/** A Claude Code turn redacted on the machine and condensed into what Kismet receives, with a link to the full shared-data list. */
export function AgenticSecureTransfer() {
  const sceneRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(sceneRef);
  const isStatic = useReducedMotion() === true;
  const [scene, setScene] = useState(INITIAL_SCENE);
  const frame = toSceneFrame(isStatic ? STATIC_SCENE : scene);
  const example =
    AGENTIC_TRANSFER_EXAMPLES[frame.exampleIndex] ??
    AGENTIC_TRANSFER_EXAMPLES[0];

  // The external system is the wall clock: one timer per beat, and none while
  // the scene is off screen or motion is reduced.
  useEffect(() => {
    if (isStatic || !isInView) return;
    const timeoutId = window.setTimeout(
      () => setScene(resolveNextScene),
      AGENTIC_TRANSFER_BEAT_MS[scene.beat],
    );
    return () => window.clearTimeout(timeoutId);
  }, [isStatic, isInView, scene]);

  if (example === undefined) return null;

  return (
    <Dialog>
      <div className="flex flex-col gap-5">
        <p className="sr-only">
          Before anything is uploaded, your machine redacts secrets from your
          prompts and drops command output and file contents. Only you can see
          what reaches Kismet.
        </p>
        <div
          ref={sceneRef}
          aria-hidden
          className="flex flex-col gap-4 sm:flex-row sm:items-stretch sm:gap-6"
        >
          <MachinePane example={example} frame={frame} />
          <RedactionSeam isSent={frame.isSent} />
          <KismetPane example={example} frame={frame} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
          <span className="text-muted-foreground flex items-center gap-1.5">
            <ShieldCheck aria-hidden className="size-3.5" />
            Redacted on this machine before anything is uploaded
          </span>
          <DialogTrigger asChild>
            <button
              type="button"
              className="text-foreground inline-flex cursor-pointer items-center gap-1 font-medium underline-offset-4 hover:underline"
            >
              See exactly what&apos;s shared
              <ArrowRight aria-hidden className="size-3" />
            </button>
          </DialogTrigger>
        </div>
      </div>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>What&apos;s shared</DialogTitle>
          <DialogDescription>
            Transcripts are condensed and redacted on your machine before
            anything is sent. Only you can see what arrives.
          </DialogDescription>
        </DialogHeader>
        <AgenticConsentColumns />
      </DialogContent>
    </Dialog>
  );
}
