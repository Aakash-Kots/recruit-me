"use client";

import {
  Check,
  ClipboardText,
  type Icon,
  Pulse,
  X,
} from "@phosphor-icons/react";
import { motion, type Transition, useInView } from "motion/react";
import { useRef } from "react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/helpers/common/cn";
import { LandingSectionId } from "@/lib/enums/landing";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignalPanelConfig = {
  label: string;
  labelIcon: Icon;
  labelClassName: string;
  cardClassName: string;
  /** Candidates per score bin, lowest bin first. */
  binCounts: number[];
  dotClassName: string;
  axisLabels: [string, string];
  caption: string;
  srSummary: string;
  reasons: string[];
  /** Crosses each reason out in turn; otherwise each gets a check. */
  isStruck: boolean;
  /** Seconds after the section enters view before this panel starts. */
  startDelay: number;
};

type SignalRevealProps = {
  /** True once the section is in view, or immediately under reduced motion. */
  isRevealed: boolean;
  /** True under reduced motion, so every reveal jumps to its end state. */
  isInstant: boolean;
};

type SignalPanelProps = SignalRevealProps & {
  panel: SignalPanelConfig;
};

type ReasonListProps = SignalRevealProps & {
  panel: SignalPanelConfig;
  startDelay: number;
};

type StruckReasonProps = SignalRevealProps & {
  reason: string;
  appearDelay: number;
  strikeDelay: number;
};

type PlacedDot = {
  bin: number;
  order: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Gap between consecutive candidate dots landing. */
const DOT_STAGGER_S = 0.025;

/** Gap between consecutive reasons appearing. */
const REASON_STAGGER_S = 0.2;

/** Gap between consecutive struck reasons appearing, so they land together and read clean first. */
const STRUCK_REASON_STAGGER_S = 0.1;

/** Pause after the struck reasons land before the first is crossed out. */
const STRIKE_LEAD_S = 0.6;

/** Gap between consecutive reasons being crossed out. */
const STRIKE_STAGGER_S = 0.55;

const DOT_TRANSITION: Transition = { duration: 0.35, ease: "easeOut" };

const FADE_TRANSITION: Transition = { duration: 0.35, ease: "easeOut" };

const STRIKE_TRANSITION: Transition = { duration: 0.35, ease: "easeInOut" };

const INSTANT_TRANSITION: Transition = { duration: 0 };

const LEGACY_PANEL: SignalPanelConfig = {
  label: "LeetCode & take-homes",
  labelIcon: ClipboardText,
  labelClassName: "text-muted-foreground",
  cardClassName: "border-border",
  binCounts: [0, 0, 0, 0, 0, 0, 0, 0, 4, 20],
  dotClassName: "bg-muted-foreground/50",
  axisLabels: ["0", "100"],
  caption: "Everyone scores 100.",
  srSummary: "On traditional interviews nearly every candidate scores 100.",
  reasons: [
    "Gameable: an agent solves it in seconds",
    "Cheatable: no one sees how the answer arrived",
    "Not the job: puzzles, not shipping software",
  ],
  isStruck: true,
  startDelay: 0.2,
};

const TELOS_PANEL: SignalPanelConfig = {
  label: "Telos",
  labelIcon: Pulse,
  labelClassName: "text-primary",
  cardClassName: "border-primary/30",
  binCounts: [1, 1, 2, 3, 3, 4, 5, 3, 1, 1],
  dotClassName: "bg-chart-3",
  axisLabels: ["weak", "strong"],
  caption: "Now you can tell them apart.",
  srSummary: "On Telos the same candidates spread across the whole range.",
  reasons: [
    "A real task in a real repo",
    "Every prompt, test and edit captured",
    "Every score cites the moment behind it",
  ],
  isStruck: false,
  // Starts once the last legacy reason has been crossed out.
  startDelay: 3.4,
};

const SIGNAL_PANELS = [LEGACY_PANEL, TELOS_PANEL];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Gives every dot its bin and a landing order that fills the bottom row first, left to right. */
function placeDots(binCounts: number[]): PlacedDot[] {
  const rowsPerBin = binCounts.map((count) =>
    Array.from({ length: count }, (_, slot) => Math.floor(slot / 2)),
  );

  return rowsPerBin
    .flatMap((rows, bin) => rows.map((row, slot) => ({ bin, row, slot })))
    .toSorted((a, b) => a.row - b.row || a.bin - b.bin || a.slot - b.slot)
    .map(({ bin }, order) => ({ bin, order }));
}

/** When a panel's caption lands: just after its last dot. */
function captionDelayOf(panel: SignalPanelConfig): number {
  const dotCount = panel.binCounts.reduce((sum, count) => sum + count, 0);
  return panel.startDelay + dotCount * DOT_STAGGER_S + 0.15;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ShiftHeading() {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        Traditional interviews stopped measuring anything.
      </h2>
      <p className="text-muted-foreground mt-4 text-pretty">
        When every candidate&apos;s agent can ace the test, a perfect score
        tells you nothing. Telos measures how they actually work.
      </p>
    </div>
  );
}

// Dots stack two abreast per bin; wrap-reverse fills each column from the
// bottom, so the histogram grows upward like a dot plot.
function ScoreHistogram({ panel, isRevealed, isInstant }: SignalPanelProps) {
  const dots = placeDots(panel.binCounts);

  return (
    <div aria-hidden>
      <div className="flex h-40 items-end justify-between px-1">
        {panel.binCounts.map((_, bin) => (
          <div
            key={bin}
            className="flex w-6 flex-wrap-reverse content-start justify-center gap-1"
          >
            {dots
              .filter((dot) => dot.bin === bin)
              .map(({ order }) => (
                <motion.span
                  key={order}
                  className={cn("size-2.5 rounded-full", panel.dotClassName)}
                  initial={{ opacity: 0, y: -24 }}
                  animate={
                    isRevealed ? { opacity: 1, y: 0 } : { opacity: 0, y: -24 }
                  }
                  transition={
                    isInstant
                      ? INSTANT_TRANSITION
                      : {
                          ...DOT_TRANSITION,
                          delay: panel.startDelay + order * DOT_STAGGER_S,
                        }
                  }
                />
              ))}
          </div>
        ))}
      </div>
      <div className="border-border text-muted-foreground mt-2 flex justify-between border-t pt-1.5 font-mono text-[10px]">
        <span>{panel.axisLabels[0]}</span>
        <span>{panel.axisLabels[1]}</span>
      </div>
    </div>
  );
}

// Each reason lands clean, then is crossed out in turn: the line draws, the
// text dims and its ✕ pops in.
function StruckReason({
  reason,
  appearDelay,
  strikeDelay,
  isRevealed,
  isInstant,
}: StruckReasonProps) {
  const strikeTransition = isInstant
    ? INSTANT_TRANSITION
    : { ...STRIKE_TRANSITION, delay: strikeDelay };

  return (
    <motion.li
      className="flex items-start gap-2"
      initial={{ opacity: 0, y: 4 }}
      animate={isRevealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
      transition={
        isInstant
          ? INSTANT_TRANSITION
          : { ...FADE_TRANSITION, delay: appearDelay }
      }
    >
      <motion.span
        className="mt-0.5 shrink-0"
        initial={{ opacity: 0, scale: 0.4 }}
        animate={
          isRevealed ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.4 }
        }
        transition={strikeTransition}
      >
        <X weight="bold" className="text-muted-foreground size-3.5" />
      </motion.span>
      <motion.span
        className="relative"
        initial={{ opacity: 1 }}
        animate={{ opacity: isRevealed ? 0.55 : 1 }}
        transition={strikeTransition}
      >
        {reason}
        <motion.span
          aria-hidden
          className="bg-foreground absolute inset-x-0 top-1/2 h-px origin-left"
          initial={{ scaleX: 0 }}
          animate={{ scaleX: isRevealed ? 1 : 0 }}
          transition={strikeTransition}
        />
      </motion.span>
    </motion.li>
  );
}

function ReasonList({
  panel,
  startDelay,
  isRevealed,
  isInstant,
}: ReasonListProps) {
  if (panel.isStruck) {
    const firstStrikeDelay =
      startDelay +
      panel.reasons.length * STRUCK_REASON_STAGGER_S +
      STRIKE_LEAD_S;

    return (
      <ul className="space-y-2 text-sm">
        {panel.reasons.map((reason, index) => (
          <StruckReason
            key={reason}
            reason={reason}
            appearDelay={startDelay + index * STRUCK_REASON_STAGGER_S}
            strikeDelay={firstStrikeDelay + index * STRIKE_STAGGER_S}
            isRevealed={isRevealed}
            isInstant={isInstant}
          />
        ))}
      </ul>
    );
  }

  return (
    <ul className="space-y-2 text-sm">
      {panel.reasons.map((reason, index) => (
        <motion.li
          key={reason}
          className="flex items-start gap-2"
          initial={{ opacity: 0, y: 4 }}
          animate={isRevealed ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
          transition={
            isInstant
              ? INSTANT_TRANSITION
              : {
                  ...FADE_TRANSITION,
                  delay: startDelay + index * REASON_STAGGER_S,
                }
          }
        >
          <Check
            weight="bold"
            className="text-primary mt-0.5 size-3.5 shrink-0"
          />
          <span>{reason}</span>
        </motion.li>
      ))}
    </ul>
  );
}

function SignalPanel({ panel, isRevealed, isInstant }: SignalPanelProps) {
  const { labelIcon: LabelIcon } = panel;
  const captionDelay = captionDelayOf(panel);

  return (
    <div
      className={cn(
        "bg-card flex h-full flex-col rounded-xl border p-6 shadow-sm",
        panel.cardClassName,
      )}
    >
      <span
        className={cn(
          "flex items-center gap-2 text-xs font-medium tracking-wide uppercase",
          panel.labelClassName,
        )}
      >
        <LabelIcon className="size-3.5" />
        {panel.label}
      </span>
      <p className="sr-only">{panel.srSummary}</p>

      <div className="mt-6">
        <ScoreHistogram
          panel={panel}
          isRevealed={isRevealed}
          isInstant={isInstant}
        />
      </div>

      <motion.p
        className="mt-5 text-base font-semibold tracking-tight"
        initial={{ opacity: 0 }}
        animate={{ opacity: isRevealed ? 1 : 0 }}
        transition={
          isInstant
            ? INSTANT_TRANSITION
            : { ...FADE_TRANSITION, delay: captionDelay }
        }
      >
        {panel.caption}
      </motion.p>

      <div className="mt-4">
        <ReasonList
          panel={panel}
          startDelay={captionDelay + REASON_STAGGER_S}
          isRevealed={isRevealed}
          isInstant={isInstant}
        />
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Shows traditional interview scores collapsing to 100 while Telos's process signal spreads candidates apart. */
export function ShiftSection() {
  const chartsRef = useRef<HTMLDivElement | null>(null);
  const isInView = useInView(chartsRef, { once: true, margin: "-120px" });
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <section id={LandingSectionId.Why} className="scroll-mt-14 px-6 py-24">
      <div className="mx-auto max-w-4xl">
        <BlurFade inView>
          <ShiftHeading />
        </BlurFade>

        <div ref={chartsRef} className="mt-12 grid gap-4 md:grid-cols-2">
          {SIGNAL_PANELS.map((panel) => (
            <SignalPanel
              key={panel.label}
              panel={panel}
              isRevealed={isInView || prefersReducedMotion}
              isInstant={prefersReducedMotion}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
