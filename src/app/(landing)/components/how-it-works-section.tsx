"use client";

import {
  CaretDown,
  Check,
  FileText,
  GitCommit,
  GithubLogo,
  type Icon,
  Microphone,
  Record,
  Robot,
} from "@phosphor-icons/react";
import { motion, type Transition, useInView } from "motion/react";
import {
  type ComponentType,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/helpers/common/cn";
import { LandingSectionId } from "@/lib/enums/landing";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StepVisualProps = {
  /** True while this card is the live beat, so its micro-animation plays. */
  isPlaying: boolean;
};

type HowItWorksStep = {
  title: string;
  body: string;
  visual: ComponentType<StepVisualProps>;
};

type ProcessedSource = {
  Icon: Icon;
  name: string;
  detail: string;
};

type ProcessedSourceCardProps = StepVisualProps & {
  source: ProcessedSource;
  index: number;
};

type StepCardProps = {
  step: HowItWorksStep;
  stepNumber: number;
  isActive: boolean;
  isPlaying: boolean;
};

type RevealProps = {
  isPlaying: boolean;
  delay: number;
  className: string;
  children: ReactNode;
};

type ProgressTrackProps = {
  /** The live beat, or null when every step shows at once (reduced motion). */
  activeStep: number | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REVIEW_BARS = [
  { label: "Code quality", share: 80 },
  { label: "AI collaboration", share: 100 },
  { label: "Process", share: 60 },
];

/** The captures processed after submit, in the order the pipeline reads them. */
const PROCESSED_SOURCES: ProcessedSource[] = [
  { Icon: GitCommit, name: "GitHub commits", detail: "14 commits" },
  { Icon: Record, name: "Screen recording", detail: "42:18 with mic" },
  { Icon: Robot, name: "Agent prompts", detail: "38 prompts · 1.2M tokens" },
];

/** Seconds between each processed source card appearing. */
const PROCESSED_SOURCE_STAGGER_S = 0.6;

/** Commits that land on the new repo once it's provisioned. */
const REPO_COMMIT_COUNT = 4;

/** Column centres of the four-up grid, where the progress track's nodes sit. */
const TRACK_NODE_OFFSETS = ["12.5%", "37.5%", "62.5%", "87.5%"];

/** How long each step stays the live beat before the dot moves on. */
const BEAT_MS = 2800;

const REVEAL_TRANSITION: Transition = { duration: 0.35, ease: "easeOut" };

const TRACK_TRANSITION: Transition = { duration: 0.6, ease: "easeInOut" };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Visuals remount when their beat starts, so the entrance replays each loop;
// when not playing they render their finished state.
function Reveal({ isPlaying, delay, className, children }: RevealProps) {
  return (
    <motion.div
      className={className}
      initial={isPlaying ? { opacity: 0, y: 4 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...REVEAL_TRANSITION, delay }}
    >
      {children}
    </motion.div>
  );
}

function TaskToRepoVisual({ isPlaying }: StepVisualProps) {
  return (
    <div className="flex flex-col items-stretch">
      <Reveal
        isPlaying={isPlaying}
        delay={0.2}
        className="border-border bg-background space-y-2 rounded-lg border px-3 py-2.5"
      >
        <span className="flex items-center gap-1.5 text-xs font-medium">
          <FileText className="text-primary size-4 shrink-0" />
          Task
        </span>
        <span className="bg-muted block h-1.5 w-full rounded-full" />
        <span className="bg-muted block h-1.5 w-2/3 rounded-full" />
      </Reveal>

      <span className="flex flex-col items-center py-1">
        <span className="bg-border relative h-5 w-px overflow-hidden">
          <motion.span
            className="bg-primary absolute inset-0 origin-top"
            initial={isPlaying ? { scaleY: 0 } : false}
            animate={{ scaleY: 1 }}
            transition={{ ...REVEAL_TRANSITION, delay: 0.6 }}
          />
        </span>
        <CaretDown weight="bold" className="text-primary -mt-1.5 size-3" />
      </span>

      <Reveal
        isPlaying={isPlaying}
        delay={0.9}
        className="border-primary/30 bg-background space-y-2 rounded-lg border px-3 py-2.5"
      >
        <span className="flex items-center gap-1.5 text-xs font-medium">
          <GithubLogo className="text-primary size-4 shrink-0" />
          <span className="truncate font-mono">acme/assess-priya</span>
        </span>
        <span className="flex items-center gap-1.5">
          {Array.from({ length: REPO_COMMIT_COUNT }, (_, index) => (
            <motion.span
              key={index}
              className="bg-chart-1 size-2 rounded-full"
              initial={isPlaying ? { opacity: 0, scale: 0 } : false}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ ...REVEAL_TRANSITION, delay: 1.3 + index * 0.25 }}
            />
          ))}
          <span className="text-muted-foreground ml-1 font-mono text-[11px]">
            commits
          </span>
        </span>
      </Reveal>
    </div>
  );
}

function EnvironmentToggleVisual({ isPlaying }: StepVisualProps) {
  return (
    <div className="border-border bg-background relative grid grid-cols-2 rounded-full border p-1 text-center text-[11px]">
      <motion.span
        aria-hidden
        className="bg-accent border-primary/30 absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full border"
        initial={isPlaying ? { x: "0%" } : false}
        animate={{ x: "100%" }}
        transition={{ duration: 0.5, ease: "easeInOut", delay: 0.9 }}
      />
      <span className="relative px-3 py-1.5 whitespace-nowrap">
        Your editor
      </span>
      <span className="relative px-3 py-1.5 whitespace-nowrap">
        Claude Code
      </span>
    </div>
  );
}

// A monitor whose screen is being recorded, with the mic on.
function RecordingMonitor({ isPlaying }: StepVisualProps) {
  return (
    <div className="flex flex-col items-center">
      <div className="border-border bg-background flex h-24 w-44 items-center justify-center gap-4 rounded-lg border-2">
        <Reveal
          isPlaying={isPlaying}
          delay={1.5}
          className="border-status-red flex size-10 items-center justify-center rounded-full border-2"
        >
          <span className="bg-status-red size-6 animate-pulse rounded-full motion-reduce:animate-none" />
        </Reveal>
        <span className="border-border bg-muted flex size-10 items-center justify-center rounded-full border">
          <Microphone weight="fill" className="text-foreground size-5" />
        </span>
      </div>
      <span className="bg-border h-3 w-5" />
      <span className="bg-border h-1.5 w-16 rounded-full" />
    </div>
  );
}

function WorkOnRecordVisual({ isPlaying }: StepVisualProps) {
  return (
    <div className="space-y-3">
      <EnvironmentToggleVisual isPlaying={isPlaying} />
      <RecordingMonitor isPlaying={isPlaying} />
    </div>
  );
}

function ProcessedSourceCard({
  source,
  index,
  isPlaying,
}: ProcessedSourceCardProps) {
  const appearDelay = 0.2 + index * PROCESSED_SOURCE_STAGGER_S;

  return (
    <Reveal
      isPlaying={isPlaying}
      delay={appearDelay}
      className="border-border bg-background flex items-center gap-2.5 rounded-lg border px-3 py-2"
    >
      <source.Icon className="text-primary size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium">
          {source.name}
        </span>
        <span className="text-muted-foreground block truncate font-mono text-[10px]">
          {source.detail}
        </span>
      </span>
      <motion.span
        className="bg-accent text-accent-foreground flex size-4 shrink-0 items-center justify-center rounded-full"
        initial={isPlaying ? { opacity: 0, scale: 0.5 } : false}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ ...REVEAL_TRANSITION, delay: appearDelay + 0.35 }}
      >
        <Check weight="bold" className="size-2.5" />
      </motion.span>
    </Reveal>
  );
}

function ProcessingVisual({ isPlaying }: StepVisualProps) {
  return (
    <div className="flex flex-col">
      {PROCESSED_SOURCES.map((source, index) => (
        <div key={source.name} className="flex flex-col">
          {index > 0 && (
            <span className="bg-border relative mx-auto h-3 w-px overflow-hidden">
              <motion.span
                className="bg-primary absolute inset-0 origin-top"
                initial={isPlaying ? { scaleY: 0 } : false}
                animate={{ scaleY: 1 }}
                transition={{
                  ...REVEAL_TRANSITION,
                  delay: index * PROCESSED_SOURCE_STAGGER_S,
                }}
              />
            </span>
          )}
          <ProcessedSourceCard
            source={source}
            index={index}
            isPlaying={isPlaying}
          />
        </div>
      ))}
    </div>
  );
}

function ReviewVisual({ isPlaying }: StepVisualProps) {
  return (
    <div className="space-y-3">
      {REVIEW_BARS.map(({ label, share }, index) => (
        <div key={label} className="space-y-1.5">
          <span className="text-muted-foreground block font-mono text-xs">
            {label}
          </span>
          <span className="bg-muted block h-2.5 overflow-hidden rounded-full">
            <motion.span
              className="bg-primary block h-full origin-left rounded-full"
              style={{ width: `${share}%` }}
              initial={isPlaying ? { scaleX: 0 } : false}
              animate={{ scaleX: 1 }}
              transition={{
                duration: 0.6,
                ease: "easeOut",
                delay: 0.3 + index * 0.15,
              }}
            />
          </span>
        </div>
      ))}
    </div>
  );
}

function StepCard({ step, stepNumber, isActive, isPlaying }: StepCardProps) {
  const { visual: Visual } = step;

  return (
    <div
      className={cn(
        "bg-card flex h-full flex-col rounded-xl border p-6 shadow-sm transition-[border-color,box-shadow] duration-500",
        isActive ? "border-primary/40 ring-primary/15 ring-4" : "border-border",
      )}
    >
      <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-full font-mono text-xs font-semibold">
        {stepNumber}
      </span>
      <h3 className="mt-5 text-lg font-semibold tracking-tight">
        {step.title}
      </h3>
      <p className="text-muted-foreground mt-2 flex-1 text-sm text-pretty">
        {step.body}
      </p>
      <div
        className={cn(
          "mt-6 transition-opacity duration-500",
          !isActive && "opacity-50",
        )}
      >
        <Visual key={isPlaying ? "playing" : "still"} isPlaying={isPlaying} />
      </div>
    </div>
  );
}

function ProgressTrack({ activeStep }: ProgressTrackProps) {
  const lastStep = TRACK_NODE_OFFSETS.length - 1;
  const reachedStep = activeStep ?? lastStep;
  const dotOffset = activeStep === null ? null : TRACK_NODE_OFFSETS[activeStep];

  return (
    <div aria-hidden className="relative mb-6 hidden h-4 lg:block">
      <div className="bg-border absolute inset-x-[12.5%] top-1/2 h-px -translate-y-1/2">
        <motion.div
          className="bg-primary h-full origin-left"
          initial={false}
          animate={{ scaleX: reachedStep / lastStep }}
          transition={TRACK_TRANSITION}
        />
      </div>
      {TRACK_NODE_OFFSETS.map((offset, index) => (
        <span
          key={offset}
          className={cn(
            "ring-background absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-4 transition-colors duration-500",
            index <= reachedStep ? "bg-primary" : "bg-border",
          )}
          style={{ left: offset }}
        />
      ))}
      {dotOffset && (
        <motion.span
          className="bg-primary ring-primary/20 absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-4"
          initial={false}
          animate={{ left: dotOffset }}
          transition={TRACK_TRANSITION}
        />
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
  {
    title: "Send a real task.",
    body: "Write the brief and invite by email. Each candidate gets a private repo.",
    visual: TaskToRepoVisual,
  },
  {
    title: "They work with AI, on the record.",
    body: "Their own editor and Claude Code. Timed runs record screen and mic.",
    visual: WorkOnRecordVisual,
  },
  {
    title: "We process everything.",
    body: "Commits, the screen recording and every agent prompt, read in order.",
    visual: ProcessingVisual,
  },
  {
    title: "Get scores with receipts.",
    body: "The repo locks, the evals run, and every score cites its evidence.",
    visual: ReviewVisual,
  },
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The four-beat loop from sending a task to reviewing cited scores, auto-advancing while in view. */
export function HowItWorksSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const isInView = useInView(sectionRef, { margin: "-80px" });
  const prefersReducedMotion = usePrefersReducedMotion();
  const [activeStep, setActiveStep] = useState(0);

  // One timer per beat; leaving the viewport clears it, which pauses the loop.
  useEffect(() => {
    if (!isInView || prefersReducedMotion) return;
    const timeout = setTimeout(
      () => setActiveStep((activeStep + 1) % HOW_IT_WORKS_STEPS.length),
      BEAT_MS,
    );
    return () => clearTimeout(timeout);
  }, [isInView, prefersReducedMotion, activeStep]);

  return (
    <section
      ref={sectionRef}
      id={LandingSectionId.HowItWorks}
      className="bg-muted/30 border-border scroll-mt-14 border-y px-6 py-24"
    >
      <div className="mx-auto max-w-6xl">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-primary font-mono text-xs tracking-widest uppercase">
              How it works
            </span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              From invite to decision in four steps.
            </h2>
          </div>
        </BlurFade>

        <div className="mt-14">
          <ProgressTrack
            activeStep={prefersReducedMotion ? null : activeStep}
          />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS_STEPS.map((step, index) => {
              const isActive = prefersReducedMotion || index === activeStep;

              return (
                <BlurFade key={step.title} inView delay={0.1 + index * 0.1}>
                  <StepCard
                    step={step}
                    stepNumber={index + 1}
                    isActive={isActive}
                    isPlaying={isActive && isInView && !prefersReducedMotion}
                  />
                </BlurFade>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
