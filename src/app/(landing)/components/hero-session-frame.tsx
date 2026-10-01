"use client";

import {
  ArrowRight,
  ChalkboardTeacher,
  Check,
  type Icon,
  Record,
  Robot,
  Sparkle,
} from "@phosphor-icons/react";
import { motion, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/helpers/common/cn";
import { BorderBeam } from "@/shadcn-components/border-beam";
import { NumberTicker } from "@/shadcn-components/number-ticker";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum HeroPhase {
  /** The candidate works; each evidence card types its status line. */
  Work = "work",
  /** The session pipes into the evals card. */
  Pipe = "pipe",
  /** The evals fill their meters and the score ticks up. */
  Score = "score",
  /** The scores resolve into the hiring decision, held as the final frame. */
  Hire = "hire",
  /** A beat where every stage dims before the loop replays. */
  Reset = "reset",
}

enum PipeShape {
  /** Three curves from the evidence cards meeting at the evals card. */
  Converge = "converge",
  /** One straight line from the evals card to the hire card. */
  Straight = "straight",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvidenceSource = {
  Icon: Icon;
  name: string;
  status: string;
};

type HeroEval = {
  name: string;
  level: number;
};

type PipelineStep = {
  label: string;
  /** The phase that lights this step on the rail. */
  phase: HeroPhase;
};

type HeroScene = {
  phase: HeroPhase;
  /** Bumped on every replay, so one-shot animations remount. */
  loop: number;
};

type StageProps = {
  phase: HeroPhase;
  isAnimated: boolean;
};

type StepRailProps = {
  phase: HeroPhase;
};

type EvidenceCardProps = StageProps & {
  source: EvidenceSource;
  index: number;
};

type PipeConnectorProps = {
  shape: PipeShape;
  /** The phase during which packets travel this connector. */
  flowPhase: HeroPhase;
  phase: HeroPhase;
};

type EvalMeterProps = StageProps & {
  level: number;
  rowIndex: number;
};

type EvalsCardProps = StageProps & {
  loop: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PHASE_SEQUENCE: HeroPhase[] = [
  HeroPhase.Work,
  HeroPhase.Pipe,
  HeroPhase.Score,
  HeroPhase.Hire,
  HeroPhase.Reset,
];

const PHASE_DURATIONS_MS: Record<HeroPhase, number> = {
  [HeroPhase.Work]: 2600,
  [HeroPhase.Pipe]: 1200,
  [HeroPhase.Score]: 2000,
  [HeroPhase.Hire]: 3200,
  [HeroPhase.Reset]: 500,
};

const PIPELINE_STEPS: PipelineStep[] = [
  { label: "Candidate works", phase: HeroPhase.Work },
  { label: "Evals score", phase: HeroPhase.Pipe },
  { label: "You hire", phase: HeroPhase.Hire },
];

/** The three captures every assessment pipes into the evals. */
const EVIDENCE_SOURCES: EvidenceSource[] = [
  { Icon: Robot, name: "Claude Code", status: "Rejected the agent's edit" },
  { Icon: Record, name: "Screen recording", status: "42:18 of real work" },
  {
    Icon: ChalkboardTeacher,
    name: "Code walkthrough",
    status: "Explained the paging fix",
  },
];

const HERO_EVALS: HeroEval[] = [
  { name: "Code quality", level: 4 },
  { name: "AI collaboration", level: 5 },
  { name: "Process", level: 4 },
];

const HERO_SCORE_TOTAL = 4.3;

const LEVEL_MAX = 5;

/** Seconds between each evidence card starting to type. */
const TYPING_STAGGER_S = 0.35;

/** Seconds between each eval row starting to fill its meter. */
const METER_ROW_STAGGER_S = 0.35;

/** Paths in a 64 × 240 box, matching the desktop gutter so nothing stretches. */
const PIPE_PATHS: Record<PipeShape, string[]> = {
  [PipeShape.Converge]: [
    "M0 40 C32 40 32 120 64 120",
    "M0 120 L64 120",
    "M0 200 C32 200 32 120 64 120",
  ],
  [PipeShape.Straight]: ["M0 120 L64 120"],
};

/** A dash a fifth of the path long, with a gap wide enough that only one shows. */
const PACKET_DASH_ARRAY = "0.2 1.4";

const INITIAL_SCENE: HeroScene = { phase: HeroPhase.Work, loop: 0 };

/** Reduced motion shows only this finished scene. */
const FINAL_SCENE: HeroScene = { phase: HeroPhase.Hire, loop: 0 };

const DIMMED_OPACITY = 0.4;

const STAGE_FADE = { duration: 0.4, ease: "easeOut" } as const;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether the loop has reached a phase; the reset beat counts as reaching none. */
function isPhaseReached(phase: HeroPhase, target: HeroPhase): boolean {
  if (phase === HeroPhase.Reset) return false;
  return PHASE_SEQUENCE.indexOf(phase) >= PHASE_SEQUENCE.indexOf(target);
}

/** The scene that follows, wrapping the reset round to a fresh loop. */
function getNextScene(scene: HeroScene): HeroScene {
  if (scene.phase === HeroPhase.Reset) {
    return { phase: HeroPhase.Work, loop: scene.loop + 1 };
  }
  const nextPhase =
    PHASE_SEQUENCE[PHASE_SEQUENCE.indexOf(scene.phase) + 1] ?? HeroPhase.Reset;
  return { ...scene, phase: nextPhase };
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function StepRail({ phase }: StepRailProps) {
  return (
    <ol className="border-border flex items-center gap-3 border-b px-5 py-3 text-xs">
      {PIPELINE_STEPS.map((step, index) => {
        const nextStep = PIPELINE_STEPS[index + 1];

        return (
          <li
            key={step.label}
            className="flex flex-1 items-center gap-3 last:flex-none"
          >
            <span
              className={cn(
                "flex items-center gap-2 whitespace-nowrap transition-colors duration-300",
                isPhaseReached(phase, step.phase)
                  ? "text-foreground"
                  : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full border font-mono text-[10px] transition-colors duration-300",
                  isPhaseReached(phase, step.phase)
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border",
                )}
              >
                {index + 1}
              </span>
              {step.label}
            </span>
            {nextStep && (
              <span className="bg-border relative hidden h-px flex-1 overflow-hidden sm:block">
                <motion.span
                  className="bg-primary absolute inset-0 origin-left"
                  initial={false}
                  animate={{
                    scaleX: isPhaseReached(phase, nextStep.phase) ? 1 : 0,
                  }}
                  transition={{ duration: 0.5, ease: "easeInOut" }}
                />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function EvidenceCard({ source, index, phase, isAnimated }: EvidenceCardProps) {
  const isTyping = isPhaseReached(phase, HeroPhase.Work);

  return (
    <div className="border-border bg-background flex h-full flex-col justify-center gap-1.5 rounded-xl border px-3 py-2.5">
      <div className="flex items-center gap-2 text-xs font-medium">
        <source.Icon className="text-muted-foreground size-3.5" />
        <span className="flex-1 truncate">{source.name}</span>
        {isPhaseReached(phase, HeroPhase.Pipe) ? (
          <Check weight="bold" className="text-primary size-3" />
        ) : (
          <span className="bg-primary size-1.5 animate-pulse rounded-full motion-reduce:animate-none" />
        )}
      </div>
      <motion.p
        className="text-muted-foreground truncate font-mono text-[11px]"
        initial={isAnimated ? { clipPath: "inset(0 100% 0 0)" } : false}
        animate={{
          clipPath: isTyping ? "inset(0 0% 0 0)" : "inset(0 100% 0 0)",
        }}
        transition={
          isTyping
            ? { duration: 0.9, ease: "linear", delay: index * TYPING_STAGGER_S }
            : { duration: 0.2 }
        }
      >
        {source.status}
      </motion.p>
    </div>
  );
}

function EvidenceStack({ phase, isAnimated }: StageProps) {
  return (
    <motion.div
      className="flex flex-col gap-2 md:grid md:h-full md:grid-rows-3 md:gap-0"
      initial={false}
      animate={{
        opacity: isPhaseReached(phase, HeroPhase.Work) ? 1 : DIMMED_OPACITY,
      }}
      transition={STAGE_FADE}
    >
      {EVIDENCE_SOURCES.map((source, index) => (
        <div key={source.name} className="md:py-1.5">
          <EvidenceCard
            source={source}
            index={index}
            phase={phase}
            isAnimated={isAnimated}
          />
        </div>
      ))}
    </motion.div>
  );
}

// Curves in the desktop gutter; stacked on mobile, a hairline with a falling dot.
function PipeConnector({ shape, flowPhase, phase }: PipeConnectorProps) {
  const isFlowing = phase === flowPhase;
  const isLit = isPhaseReached(phase, flowPhase);

  return (
    <>
      <svg
        aria-hidden
        viewBox="0 0 64 240"
        preserveAspectRatio="none"
        className="hidden h-full w-full md:block"
      >
        {PIPE_PATHS[shape].map((path, index) => (
          <g key={path}>
            <path
              d={path}
              fill="none"
              strokeWidth={1}
              className={cn(
                "transition-[stroke] duration-500",
                isLit ? "stroke-primary/40" : "stroke-border",
              )}
            />
            <motion.path
              d={path}
              fill="none"
              strokeWidth={1.5}
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray={PACKET_DASH_ARRAY}
              className="stroke-primary"
              initial={false}
              animate={
                isFlowing
                  ? { strokeDashoffset: [0.2, -1], opacity: 1 }
                  : { strokeDashoffset: 0.2, opacity: 0 }
              }
              transition={
                isFlowing
                  ? { duration: 0.8, ease: "easeInOut", delay: index * 0.15 }
                  : { duration: 0 }
              }
            />
          </g>
        ))}
      </svg>

      <span
        aria-hidden
        className={cn(
          "relative mx-auto block h-8 w-px transition-colors duration-500 md:hidden",
          isLit ? "bg-primary/40" : "bg-border",
        )}
      >
        <motion.span
          className="bg-primary absolute left-1/2 size-1.5 -translate-x-1/2 rounded-full"
          initial={false}
          animate={
            isFlowing
              ? { top: ["0%", "100%"], opacity: [0, 1, 0] }
              : { top: "0%", opacity: 0 }
          }
          transition={
            isFlowing ? { duration: 0.8, ease: "easeInOut" } : { duration: 0 }
          }
        />
      </span>
    </>
  );
}

function EvalMeter({ level, rowIndex, phase, isAnimated }: EvalMeterProps) {
  const isFilled = isPhaseReached(phase, HeroPhase.Score);

  return (
    <span className="flex w-20 shrink-0 gap-0.5">
      {Array.from({ length: LEVEL_MAX }, (_, index) => (
        <span
          key={index}
          className="bg-muted relative h-1.5 flex-1 overflow-hidden rounded-full"
        >
          {index < level && (
            <motion.span
              className="bg-primary absolute inset-0 origin-left rounded-full"
              initial={isAnimated ? { scaleX: 0 } : false}
              animate={{ scaleX: isFilled ? 1 : 0 }}
              transition={
                isFilled
                  ? {
                      duration: 0.2,
                      ease: "easeOut",
                      delay: rowIndex * METER_ROW_STAGGER_S + index * 0.06,
                    }
                  : { duration: 0.2 }
              }
            />
          )}
        </span>
      ))}
    </span>
  );
}

function EvalsCard({ phase, isAnimated, loop }: EvalsCardProps) {
  const isScored = isPhaseReached(phase, HeroPhase.Score);
  const isThinking = phase === HeroPhase.Pipe || phase === HeroPhase.Score;

  return (
    <motion.div
      className={cn(
        "border-border bg-background space-y-3 rounded-xl border p-4 transition-shadow duration-500",
        isThinking && "ring-primary/30 ring-4",
      )}
      initial={false}
      animate={{
        opacity: isPhaseReached(phase, HeroPhase.Pipe) ? 1 : DIMMED_OPACITY,
      }}
      transition={STAGE_FADE}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Sparkle weight="fill" className="text-primary size-3.5" />
          Telos evals
        </span>
        <span className="font-mono text-sm font-semibold tabular-nums">
          {!isScored && <span className="text-muted-foreground">–</span>}
          {isScored && !isAnimated && HERO_SCORE_TOTAL.toFixed(1)}
          {isScored && isAnimated && (
            <NumberTicker
              key={loop}
              value={HERO_SCORE_TOTAL}
              decimalPlaces={1}
              delay={0.3}
              className="tracking-normal"
            />
          )}
        </span>
      </div>

      <ul className="space-y-2">
        {HERO_EVALS.map((heroEval, rowIndex) => (
          <li
            key={heroEval.name}
            className="flex items-center justify-between gap-3 text-xs"
          >
            <span className="text-muted-foreground truncate">
              {heroEval.name}
            </span>
            <EvalMeter
              level={heroEval.level}
              rowIndex={rowIndex}
              phase={phase}
              isAnimated={isAnimated}
            />
          </li>
        ))}
      </ul>
    </motion.div>
  );
}

function HireCard({ phase, isAnimated }: StageProps) {
  const isHired = isPhaseReached(phase, HeroPhase.Hire);

  return (
    <motion.div
      className="border-border bg-background space-y-3 rounded-xl border p-4"
      initial={isAnimated ? { opacity: DIMMED_OPACITY, scale: 0.96 } : false}
      animate={{
        opacity: isHired ? 1 : DIMMED_OPACITY,
        scale: isHired ? 1 : 0.96,
      }}
      transition={STAGE_FADE}
    >
      <div className="flex items-center gap-2.5">
        <span className="bg-accent text-accent-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-medium">
          P
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">Priya</span>
          <span className="text-muted-foreground block truncate text-xs">
            Backend Engineer
          </span>
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <motion.span
          className="border-primary/30 bg-accent text-accent-foreground flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap"
          initial={isAnimated ? { opacity: 0, scale: 0.8 } : false}
          animate={{ opacity: isHired ? 1 : 0, scale: isHired ? 1 : 0.8 }}
          transition={
            isHired
              ? { type: "spring", stiffness: 400, damping: 20, delay: 0.25 }
              : { duration: 0.2 }
          }
        >
          <Check weight="bold" className="size-3" />
          Strong hire
        </motion.span>
        <motion.span
          className="text-muted-foreground flex items-center gap-1 text-xs"
          initial={isAnimated ? { opacity: 0 } : false}
          animate={{ opacity: isHired ? 1 : 0 }}
          transition={{ duration: 0.3, delay: isHired ? 0.5 : 0 }}
        >
          Onsite
          <ArrowRight className="size-3" />
        </motion.span>
      </div>
    </motion.div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The hero's product frame: a candidate's captured work piped into evals that resolve into a hire, on a loop. */
export function HeroSessionFrame() {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const isInView = useInView(frameRef, { margin: "-40px" });
  const prefersReducedMotion = usePrefersReducedMotion();
  const [loopScene, setLoopScene] = useState<HeroScene>(INITIAL_SCENE);
  const scene = prefersReducedMotion ? FINAL_SCENE : loopScene;
  const isAnimated = !prefersReducedMotion;

  // One timer per scene; leaving the viewport clears it, which pauses the loop.
  useEffect(() => {
    if (!isInView || prefersReducedMotion) return;
    const timeout = setTimeout(
      () => setLoopScene(getNextScene(loopScene)),
      PHASE_DURATIONS_MS[loopScene.phase],
    );
    return () => clearTimeout(timeout);
  }, [isInView, prefersReducedMotion, loopScene]);

  return (
    <div
      ref={frameRef}
      className="border-border bg-card/80 relative overflow-hidden rounded-xl border text-left shadow-sm backdrop-blur-sm"
    >
      <StepRail phase={scene.phase} />

      <div className="flex flex-col p-5 md:grid md:h-72 md:grid-cols-[1fr_4rem_1fr_4rem_1fr] md:items-center md:px-6 md:py-6">
        <EvidenceStack phase={scene.phase} isAnimated={isAnimated} />
        <PipeConnector
          shape={PipeShape.Converge}
          flowPhase={HeroPhase.Pipe}
          phase={scene.phase}
        />
        <EvalsCard
          phase={scene.phase}
          isAnimated={isAnimated}
          loop={scene.loop}
        />
        <PipeConnector
          shape={PipeShape.Straight}
          flowPhase={HeroPhase.Score}
          phase={scene.phase}
        />
        <HireCard phase={scene.phase} isAnimated={isAnimated} />
      </div>

      <BorderBeam
        size={220}
        duration={10}
        className="from-primary/0 via-primary to-primary/0"
      />
    </div>
  );
}
