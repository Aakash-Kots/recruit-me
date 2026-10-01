"use client";

import { House, type Icon, PhoneCall, Timer } from "@phosphor-icons/react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { LandingSectionId } from "@/lib/enums/landing";
import { cn } from "@/lib/helpers/common/cn";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentTypeCardProps = {
  Icon: Icon;
  title: string;
  body: string;
  chips: string[];
  /** Shows a "Next up" pill for a format that isn't generally available yet. */
  isNextUp: boolean;
  visual: ReactNode;
};

type TakeHomeDay = {
  label: string;
  commitCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Seconds for the countdown ring to drain once; it then loops. */
const COUNTDOWN_LOOP_SECONDS = 12;

const TAKE_HOME_DAYS: TakeHomeDay[] = [
  { label: "Mon", commitCount: 1 },
  { label: "Tue", commitCount: 0 },
  { label: "Wed", commitCount: 3 },
  { label: "Thu", commitCount: 2 },
  { label: "Fri", commitCount: 1 },
];

/** Resting bar heights of the call waveform, as a share of its full height. */
const WAVEFORM_BAR_HEIGHTS = [
  35, 60, 85, 50, 95, 70, 40, 80, 55, 90, 45, 65, 30, 75, 50, 35,
];

/** Seconds between neighbouring waveform bars starting their pulse. */
const WAVEFORM_STAGGER_S = 0.07;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function TakeHomeVisual() {
  const lastDayIndex = TAKE_HOME_DAYS.length - 1;

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        {TAKE_HOME_DAYS.map(({ label, commitCount }, dayIndex) => (
          <div key={label} className="flex flex-1 flex-col items-center gap-2">
            <div className="flex h-12 flex-col-reverse items-center gap-1">
              {Array.from({ length: commitCount }, (_, commitIndex) => (
                <span
                  key={commitIndex}
                  className="bg-chart-1 ring-background size-2 rounded-full ring-2"
                />
              ))}
            </div>
            <span
              className={cn(
                "w-full rounded-md border py-1 text-center font-mono text-[10px]",
                dayIndex === lastDayIndex
                  ? "border-primary/30 bg-accent/60 text-accent-foreground"
                  : "border-border text-muted-foreground",
              )}
            >
              {label}
            </span>
          </div>
        ))}
      </div>
      <span className="border-border text-muted-foreground mx-auto flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
        Due Fri 17:00
      </span>
    </div>
  );
}

function CountdownVisual() {
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative size-24">
        <svg viewBox="0 0 80 80" className="size-full -rotate-90">
          <circle
            cx="40"
            cy="40"
            r="34"
            className="stroke-muted fill-none"
            strokeWidth="5"
          />
          <motion.circle
            cx="40"
            cy="40"
            r="34"
            className="stroke-primary fill-none"
            strokeWidth="5"
            strokeLinecap="round"
            initial={{ pathLength: 0.72 }}
            animate={
              prefersReducedMotion ? undefined : { pathLength: [1, 0.05] }
            }
            transition={{
              duration: COUNTDOWN_LOOP_SECONDS,
              ease: "linear",
              repeat: Infinity,
            }}
          />
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-semibold tracking-tight">
            1:24
          </span>
          <span className="text-muted-foreground text-[10px]">left</span>
        </span>
      </div>
      <span className="border-border flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px]">
        <span className="bg-status-red size-1.5 animate-pulse rounded-full motion-reduce:animate-none" />
        REC
      </span>
    </div>
  );
}

function VoiceCallVisual() {
  const prefersReducedMotion = usePrefersReducedMotion();

  return (
    <div className="border-border bg-background space-y-3 rounded-xl border p-3">
      <div className="flex items-center gap-2.5">
        <span className="bg-accent text-accent-foreground flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-medium">
          D
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            Frustrated customer
          </span>
          <span className="text-muted-foreground block truncate text-xs">
            Double charge
          </span>
        </span>
        <span className="text-muted-foreground font-mono text-xs">02:14</span>
      </div>
      <div aria-hidden className="flex h-8 items-center gap-1">
        {WAVEFORM_BAR_HEIGHTS.map((height, index) => (
          <motion.span
            key={index}
            className="bg-primary flex-1 rounded-full"
            style={{ height: `${height}%` }}
            animate={
              prefersReducedMotion ? undefined : { scaleY: [1, 0.35, 1] }
            }
            transition={{
              duration: 1.1,
              ease: "easeInOut",
              repeat: Infinity,
              delay: index * WAVEFORM_STAGGER_S,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function AssessmentTypeCard({
  Icon,
  title,
  body,
  chips,
  isNextUp,
  visual,
}: AssessmentTypeCardProps) {
  return (
    <div className="border-border bg-card flex h-full flex-col rounded-xl border p-6 shadow-sm">
      <div className="flex h-36 items-center">
        <div className="w-full">{visual}</div>
      </div>
      <div className="mt-6 flex items-center gap-2">
        <Icon className="text-primary size-5" />
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
        {isNextUp && (
          <span className="border-primary/30 bg-accent/60 text-accent-foreground ml-auto rounded-full border px-2.5 py-0.5 font-mono text-[11px] whitespace-nowrap">
            Next up
          </span>
        )}
      </div>
      <p className="text-muted-foreground mt-2 flex-1 text-sm text-pretty">
        {body}
      </p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {chips.map((chip) => (
          <span
            key={chip}
            className="border-border text-muted-foreground rounded-full border px-2.5 py-0.5 font-mono text-[11px]"
          >
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The assessment formats on offer: take-home, timed and recorded, and the upcoming job simulation. */
export function AssessmentTypesSection() {
  const assessmentTypes: AssessmentTypeCardProps[] = [
    {
      Icon: House,
      title: "Take-home",
      body: "Their own pace, up to your deadline. They work in a private repo and submit when it's ready.",
      chips: ["own pace", "deadline", "private repo"],
      isNextUp: false,
      visual: <TakeHomeVisual />,
    },
    {
      Icon: Timer,
      title: "Timed",
      body: "The clock starts when they press Start, not when they accept. Screen and mic are recorded throughout, and the work is collected the moment time's up.",
      chips: ["starts on Start", "auto-collected", "always recorded"],
      isNextUp: false,
      visual: <CountdownVisual />,
    },
    {
      Icon: PhoneCall,
      title: "Job simulation",
      body: "Put them on a live call with an AI customer: a double charge, a late delivery, an outage. See how they handle it.",
      chips: ["AI voice caller", "scenario + persona"],
      isNextUp: true,
      visual: <VoiceCallVisual />,
    },
  ];

  return (
    <section
      id={LandingSectionId.AssessmentTypes}
      className="bg-muted/30 border-border scroll-mt-14 border-y px-6 py-24"
    >
      <div className="mx-auto max-w-6xl">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-primary font-mono text-xs tracking-widest uppercase">
              Assessment types
            </span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Pick the format that fits the role.
            </h2>
            <p className="text-muted-foreground mt-4 text-pretty">
              Each format is set per assessment, and candidates see what&apos;s
              on before they accept.
            </p>
          </div>
        </BlurFade>

        <div className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-3">
          {assessmentTypes.map((assessmentType, index) => (
            <BlurFade
              key={assessmentType.title}
              inView
              delay={0.1 + index * 0.1}
            >
              <AssessmentTypeCard {...assessmentType} />
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}
