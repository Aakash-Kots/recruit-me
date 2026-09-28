"use client";

import type { Icon } from "@phosphor-icons/react";
import {
  Code,
  Gear,
  House,
  Kanban,
  MagnifyingGlass,
  UsersThree,
} from "@phosphor-icons/react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Transition,
} from "motion/react";
import { useEffect, useId, useState, type ReactNode } from "react";
import {
  WORKSPACE_SETUP_STEP_MS,
  WORKSPACE_SETUP_STEPS,
} from "@/lib/constants/onboarding";
import { WorkspaceSetupStage } from "@/lib/enums/onboarding";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetupNavRow = {
  icon: Icon;
  /** The beat that lights this row up; rows no beat builds stay quiet. */
  stage: WorkspaceSetupStage | null;
};

type RiseProps = {
  /** Seconds after mount at which this piece lands. */
  at: number;
  /** Slide in from the left instead of from below. */
  fromLeft?: boolean;
  className?: string;
  children?: ReactNode;
};

type SetupStageProps = {
  stage: WorkspaceSetupStage;
};

type SetupBlockProps = {
  isFocused: boolean;
  className?: string;
  children: ReactNode;
};

type SetupStatusLineProps = {
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The same icons the real sidebar gives these routes, in its order.
const NAV_ROWS: readonly SetupNavRow[] = [
  { icon: House, stage: WorkspaceSetupStage.Overview },
  { icon: Kanban, stage: WorkspaceSetupStage.Roles },
  { icon: UsersThree, stage: WorkspaceSetupStage.Candidates },
  { icon: Code, stage: WorkspaceSetupStage.Assessments },
  { icon: MagnifyingGlass, stage: null },
  { icon: Gear, stage: null },
];

const CANDIDATE_ROW_COUNT = 4;

// One piece lands at a time, sidebar then header then page, done by ~2.2s so it
// is whole before the create form's minimum hold ends.
const BUILD_AT = {
  card: 0.08,
  workspaceChip: 0.25,
  firstNavRow: 0.35,
  navRowGap: 0.06,
  breadcrumb: 0.75,
  avatar: 0.82,
  title: 0.92,
  firstMetric: 1.02,
  metricGap: 0.06,
  roleCard: 1.28,
  assessmentStrip: 1.45,
  progressFill: 1.6,
  firstCandidate: 1.6,
  candidateGap: 0.08,
};

const RISE_TRANSITION: Transition = { duration: 0.3, ease: "easeOut" };

const HIGHLIGHT_TRANSITION: Transition = {
  type: "spring",
  bounce: 0.15,
  duration: 0.45,
};

const REDUCED_MOTION_TRANSITION: Transition = { duration: 0 };

const STATUS_SWAP_TRANSITION: Transition = { duration: 0.25, ease: "easeOut" };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Opacity is not transform-based, so MotionConfig would not suppress it: the
// reduced-motion branch has to skip the entrance here.
function Rise({ at, fromLeft = false, className, children }: RiseProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      className={className}
      initial={
        prefersReducedMotion
          ? false
          : { opacity: 0, x: fromLeft ? -6 : 0, y: fromLeft ? 0 : 6 }
      }
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ ...RISE_TRANSITION, delay: at }}
    >
      {children}
    </motion.div>
  );
}

// Only the block matching the current beat pulses, so the scene never throbs as a whole.
function SetupBlock({ isFocused, className, children }: SetupBlockProps) {
  return (
    <div
      className={cn(
        "border-border flex flex-col gap-1.5 rounded-lg border p-2 transition-colors duration-500",
        isFocused &&
          "border-primary/40 [&_[data-bar]]:animate-pulse motion-reduce:[&_[data-bar]]:animate-none",
        className,
      )}
    >
      {children}
    </div>
  );
}

function SetupSidebar({ stage }: SetupStageProps) {
  const prefersReducedMotion = useReducedMotion();
  const highlightLayoutId = useId();

  return (
    <div className="flex w-[26%] shrink-0 flex-col gap-3 p-2.5">
      <Rise at={BUILD_AT.workspaceChip} className="flex items-center gap-1.5 px-1">
        <span className="border-border bg-accent size-4 shrink-0 rounded-sm border" />
        <span className="bg-muted-foreground/25 h-2 w-3/5 rounded-full" />
      </Rise>
      <div className="flex flex-col gap-0.5">
        {NAV_ROWS.map((row, index) => {
          const NavIcon = row.icon;
          return (
            <Rise
              key={index}
              fromLeft
              at={BUILD_AT.firstNavRow + index * BUILD_AT.navRowGap}
              className="relative flex items-center gap-1.5 px-1.5 py-1"
            >
              {row.stage === stage && (
                <motion.span
                  layoutId={highlightLayoutId}
                  transition={
                    prefersReducedMotion
                      ? REDUCED_MOTION_TRANSITION
                      : HIGHLIGHT_TRANSITION
                  }
                  className="bg-sidebar-accent absolute inset-0 rounded-md"
                />
              )}
              <NavIcon
                weight={row.stage === stage ? "fill" : "regular"}
                className={cn(
                  "relative size-3 shrink-0",
                  row.stage === stage ? "text-primary" : "text-muted-foreground",
                )}
              />
              <span className="bg-muted-foreground/20 relative h-1.5 w-1/2 rounded-full" />
            </Rise>
          );
        })}
      </div>
    </div>
  );
}

function SetupHeader() {
  return (
    <div className="flex items-center justify-between px-3 pt-2.5">
      <Rise at={BUILD_AT.breadcrumb} className="flex items-center gap-1.5">
        <span className="bg-accent size-3 rounded-sm" />
        <span className="bg-muted-foreground/20 h-1.5 w-10 rounded-full" />
        <span className="bg-muted-foreground/20 h-1.5 w-14 rounded-full" />
      </Rise>
      <Rise at={BUILD_AT.avatar}>
        <span className="bg-accent block size-4 rounded-full" />
      </Rise>
    </div>
  );
}

function SetupMainCard({ stage }: SetupStageProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 p-3">
      <Rise at={BUILD_AT.title} className="flex flex-col gap-1">
        <span className="bg-muted-foreground/30 h-2.5 w-1/4 rounded-full" />
        <span className="bg-muted-foreground/15 h-1.5 w-2/5 rounded-full" />
      </Rise>
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }, (_, index) => (
          <Rise key={index} at={BUILD_AT.firstMetric + index * BUILD_AT.metricGap}>
            <SetupBlock isFocused={stage === WorkspaceSetupStage.Overview}>
              <span data-bar className="bg-muted-foreground/15 h-1.5 w-1/2 rounded-full" />
              <span data-bar className="bg-accent h-3 w-1/3 rounded-sm" />
            </SetupBlock>
          </Rise>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-5 gap-2">
        <Rise at={BUILD_AT.firstCandidate} className="col-span-3 min-h-0">
          <SetupBlock
            isFocused={stage === WorkspaceSetupStage.Candidates}
            className="h-full gap-0 p-0"
          >
            {Array.from({ length: CANDIDATE_ROW_COUNT }, (_, index) => (
              <Rise
                key={index}
                at={BUILD_AT.firstCandidate + index * BUILD_AT.candidateGap}
                className="border-border flex items-center gap-2 border-b px-2 py-1.5 last:border-b-0"
              >
                <span data-bar className="bg-accent size-4 shrink-0 rounded-full" />
                <span data-bar className="bg-muted-foreground/20 h-1.5 w-2/5 rounded-full" />
                <span
                  className={cn(
                    "ml-auto size-1.5 shrink-0 rounded-full",
                    index === 0 ? "bg-primary/70" : "bg-muted-foreground/30",
                  )}
                />
              </Rise>
            ))}
          </SetupBlock>
        </Rise>
        <div className="col-span-2 flex flex-col gap-2">
          <Rise at={BUILD_AT.roleCard}>
            <SetupBlock isFocused={stage === WorkspaceSetupStage.Roles}>
              <div className="flex items-center gap-1.5">
                <span className="bg-primary/10 size-5 shrink-0 rounded-md" />
                <div className="flex flex-1 flex-col gap-1">
                  <span data-bar className="bg-muted-foreground/25 h-1.5 w-3/4 rounded-full" />
                  <span data-bar className="bg-muted-foreground/15 h-1.5 w-1/2 rounded-full" />
                </div>
              </div>
              <span className="bg-primary/15 h-2.5 w-10 rounded-full" />
            </SetupBlock>
          </Rise>
          <Rise at={BUILD_AT.assessmentStrip}>
            <SetupBlock isFocused={stage === WorkspaceSetupStage.Assessments}>
              <div className="flex items-center gap-1.5">
                <Code className="text-muted-foreground size-3 shrink-0" />
                <span data-bar className="bg-muted-foreground/20 h-1.5 w-2/3 rounded-full" />
              </div>
              <div className="bg-muted h-1 overflow-hidden rounded-full">
                <SetupProgressFill />
              </div>
            </SetupBlock>
          </Rise>
        </div>
      </div>
    </div>
  );
}

function SetupProgressFill() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      className="bg-primary h-full w-[70%] origin-left rounded-full"
      initial={prefersReducedMotion ? false : { scaleX: 0 }}
      animate={{ scaleX: 1 }}
      transition={{ duration: 0.6, ease: "easeOut", delay: BUILD_AT.progressFill }}
    />
  );
}

function SetupStatusLine({ label }: SetupStatusLineProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      role="status"
      aria-live="polite"
      className="text-muted-foreground flex h-6 items-center justify-center gap-2 overflow-hidden text-sm"
    >
      <span
        aria-hidden
        className="bg-primary size-1.5 shrink-0 animate-pulse rounded-full motion-reduce:animate-none"
      />
      {prefersReducedMotion ? (
        <span>{label}</span>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={STATUS_SWAP_TRANSITION}
          >
            {label}
          </motion.span>
        </AnimatePresence>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A miniature workspace that assembles itself from skeletons while a new workspace is being set up. */
export function WorkspaceSetupScene() {
  const prefersReducedMotion = useReducedMotion();
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(
      () => setStepIndex((index) => (index + 1) % WORKSPACE_SETUP_STEPS.length),
      WORKSPACE_SETUP_STEP_MS,
    );
    return () => window.clearInterval(interval);
  }, []);

  const step = WORKSPACE_SETUP_STEPS[stepIndex];
  if (!step) return null;

  return (
    <div className="flex w-full max-w-3xl flex-col items-center gap-5">
      <motion.div
        aria-hidden
        className="bg-sidebar border-border flex aspect-[16/10] w-full overflow-hidden rounded-2xl border p-1.5 shadow-sm"
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={RISE_TRANSITION}
      >
        <SetupSidebar stage={step.stage} />
        <motion.div
          className="border-border bg-background flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border"
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...RISE_TRANSITION, delay: BUILD_AT.card }}
        >
          <SetupHeader />
          <SetupMainCard stage={step.stage} />
        </motion.div>
      </motion.div>
      <SetupStatusLine label={step.label} />
    </div>
  );
}
