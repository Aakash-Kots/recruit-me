"use client";

import {
  ChatText,
  GitCommit,
  type Icon,
  Robot,
  TerminalWindow,
  User,
} from "@phosphor-icons/react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { BorderBeam } from "@/shadcn-components/border-beam";
import { NumberTicker } from "@/shadcn-components/number-ticker";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum SessionSource {
  Prompt = "prompt",
  Agent = "agent",
  You = "you",
  Terminal = "terminal",
  Commit = "commit",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SessionRow = {
  time: string;
  source: SessionSource;
  detail: string;
};

type EvalRow = {
  name: string;
  level: number;
  citation: string;
  citesRowIndex: number;
};

type FrameChipProps = {
  label: string;
};

type SessionRowItemProps = {
  row: SessionRow;
  delay: number;
  /** When the eval citing this row lands; null for rows no eval cites. */
  citedAtDelay: number | null;
  isVisible: boolean;
};

type EvalCardProps = {
  row: EvalRow;
  delay: number;
  isVisible: boolean;
};

type LevelPipsProps = {
  level: number;
  delay: number;
  isVisible: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SESSION_SOURCE_ICONS: Record<SessionSource, Icon> = {
  [SessionSource.Prompt]: ChatText,
  [SessionSource.Agent]: Robot,
  [SessionSource.You]: User,
  [SessionSource.Terminal]: TerminalWindow,
  [SessionSource.Commit]: GitCommit,
};

const SESSION_ROWS: SessionRow[] = [
  {
    time: "00:04",
    source: SessionSource.Prompt,
    detail: "“Add pagination to /orders, keep the cursor API”",
  },
  {
    time: "00:05",
    source: SessionSource.Agent,
    detail: "edited 3 files · +84 −12",
  },
  {
    time: "00:07",
    source: SessionSource.You,
    detail: "rejected edit in orders.ts",
  },
  {
    time: "00:09",
    source: SessionSource.Terminal,
    detail: "bun test ✓ 14 passed",
  },
  {
    time: "00:11",
    source: SessionSource.Commit,
    detail: "feat: cursor pagination",
  },
];

const EVAL_ROWS: EvalRow[] = [
  {
    name: "Code quality",
    level: 4,
    citation: "orders.ts:42–61",
    citesRowIndex: 1,
  },
  {
    name: "AI collaboration",
    level: 5,
    citation: "rejected edit · 00:07",
    citesRowIndex: 2,
  },
  {
    name: "Engineering process",
    level: 4,
    citation: "commit a1f3c09 · 00:11",
    citesRowIndex: 4,
  },
];

const LEVEL_MAX = 5;

/** Seconds between session rows landing. */
const ROW_STEP_SECONDS = 0.55;

/** The scores start once the last session row has landed. */
const EVALS_START_SECONDS = 0.4 + SESSION_ROWS.length * ROW_STEP_SECONDS;

const EVAL_STEP_SECONDS = 0.35;

/** Seconds after an eval card appears that its citation chip pulses and lights up the cited row. */
const CITATION_LAND_SECONDS = 0.6;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function FrameChip({ label }: FrameChipProps) {
  return (
    <span className="border-border bg-muted/40 text-muted-foreground rounded-full border px-2.5 py-0.5 font-mono text-[10px] whitespace-nowrap">
      {label}
    </span>
  );
}

function SessionRowItem({
  row,
  delay,
  citedAtDelay,
  isVisible,
}: SessionRowItemProps) {
  const SourceIcon = SESSION_SOURCE_ICONS[row.source];

  return (
    <motion.li
      initial={{ opacity: 0, y: 6 }}
      animate={isVisible ? { opacity: 1, y: 0 } : undefined}
      transition={{ duration: 0.35, ease: "easeOut", delay }}
      className="border-border bg-background relative flex items-center gap-3 rounded-lg border px-3 py-2"
    >
      <span className="border-primary/30 bg-accent/60 text-accent-foreground flex size-7 shrink-0 items-center justify-center rounded-md border">
        <SourceIcon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="text-primary block font-mono text-[10px]">
          {row.source}
        </span>
        <span className="block truncate text-xs">{row.detail}</span>
      </span>
      <span className="text-muted-foreground shrink-0 font-mono text-[10px] tabular-nums">
        {row.time}
      </span>
      {citedAtDelay !== null && (
        <motion.span
          aria-hidden
          initial={{ opacity: 0 }}
          animate={isVisible ? { opacity: 1 } : undefined}
          transition={{ duration: 0.4, ease: "easeOut", delay: citedAtDelay }}
          className="border-primary/60 bg-primary/5 pointer-events-none absolute -inset-px rounded-lg border"
        />
      )}
    </motion.li>
  );
}

function LevelPips({ level, delay, isVisible }: LevelPipsProps) {
  return (
    <span className="flex gap-1">
      {Array.from({ length: LEVEL_MAX }, (_, index) => (
        <span
          key={index}
          className="bg-muted relative h-1.5 flex-1 overflow-hidden rounded-full"
        >
          {index < level && (
            <motion.span
              initial={{ scaleX: 0 }}
              animate={isVisible ? { scaleX: 1 } : undefined}
              transition={{
                duration: 0.25,
                ease: "easeOut",
                delay: delay + index * 0.08,
              }}
              className="bg-primary absolute inset-0 origin-left rounded-full"
            />
          )}
        </span>
      ))}
    </span>
  );
}

function EvalCard({ row, delay, isVisible }: EvalCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={isVisible ? { opacity: 1, y: 0 } : undefined}
      transition={{ duration: 0.35, ease: "easeOut", delay }}
      className="border-border bg-background space-y-2.5 rounded-lg border p-3"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{row.name}</span>
        <span className="text-muted-foreground font-mono text-[11px]">
          Level{" "}
          <NumberTicker
            value={row.level}
            delay={delay}
            className="text-foreground font-semibold tracking-normal"
          />
          /{LEVEL_MAX}
        </span>
      </div>
      <LevelPips level={row.level} delay={delay} isVisible={isVisible} />
      <motion.span
        initial={{ scale: 1 }}
        animate={isVisible ? { scale: [1, 1.08, 1] } : undefined}
        transition={{ duration: 0.5, delay: delay + CITATION_LAND_SECONDS }}
        className="border-primary/30 bg-accent/60 text-accent-foreground inline-flex origin-left rounded-full border px-2 py-0.5 font-mono text-[10px]"
      >
        {row.citation}
      </motion.span>
    </motion.div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The hero's product frame: a captured session whose rows light up as the evals cite them. */
export function HeroSessionFrame() {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const isInView = useInView(frameRef, { once: true, margin: "-40px" });
  const prefersReducedMotion = useReducedMotion();
  // Reduced motion shows the finished scene at once instead of scripting it.
  const timeScale = prefersReducedMotion ? 0 : 1;

  return (
    <div
      ref={frameRef}
      className="border-border bg-card/80 relative overflow-hidden rounded-xl border text-left shadow-sm backdrop-blur-sm"
    >
      <div className="border-border flex items-center justify-between gap-3 border-b px-5 py-3">
        <span className="text-muted-foreground flex items-center gap-2 text-xs">
          <span className="bg-primary size-1.5 animate-pulse rounded-full motion-reduce:animate-none" />
          assess-priya · Backend Engineer
        </span>
        <FrameChip label="candidate's own Claude Code" />
      </div>

      <div className="grid md:grid-cols-[1.35fr_1fr]">
        <div className="border-border border-b p-5 md:border-r md:border-b-0">
          <span className="text-muted-foreground mb-3 block text-xs">
            Session
          </span>
          <ul className="space-y-2">
            {SESSION_ROWS.map((row, index) => {
              const citingEvalIndex = EVAL_ROWS.findIndex(
                (evalRow) => evalRow.citesRowIndex === index,
              );

              return (
                <SessionRowItem
                  key={row.time}
                  row={row}
                  delay={(0.4 + index * ROW_STEP_SECONDS) * timeScale}
                  citedAtDelay={
                    citingEvalIndex === -1
                      ? null
                      : (EVALS_START_SECONDS +
                          citingEvalIndex * EVAL_STEP_SECONDS +
                          CITATION_LAND_SECONDS) *
                        timeScale
                  }
                  isVisible={isInView}
                />
              );
            })}
          </ul>
        </div>

        <div className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="text-muted-foreground text-xs">Evals</span>
            <FrameChip label="every score cited" />
          </div>
          <div className="space-y-2">
            {EVAL_ROWS.map((row, index) => (
              <EvalCard
                key={row.name}
                row={row}
                delay={
                  (EVALS_START_SECONDS + index * EVAL_STEP_SECONDS) * timeScale
                }
                isVisible={isInView}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="border-border text-muted-foreground flex items-center justify-between gap-3 border-t px-5 py-3 text-xs">
        <FrameChip label="consented, versioned disclosure" />
        <span className="font-mono text-[10px]">repo locked at submit</span>
      </div>

      <BorderBeam
        size={220}
        duration={10}
        className="from-primary/0 via-primary to-primary/0"
      />
    </div>
  );
}
