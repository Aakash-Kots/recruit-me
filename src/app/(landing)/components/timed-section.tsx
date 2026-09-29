"use client";

import {
  ChatCircleText,
  type Icon,
  Record as RecordIcon,
  Timer,
  VideoCamera,
} from "@phosphor-icons/react";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { LandingSectionId } from "@/lib/enums/landing";
import { cn } from "@/lib/helpers/common/cn";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum RecordingMarkerKind {
  Prompt = "prompt",
  Commit = "commit",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimedFeatureCardProps = {
  Icon: Icon;
  title: string;
  body: string;
  visual: ReactNode;
};

type RecordingMarker = {
  position: string;
  kind: RecordingMarkerKind;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Seconds for the countdown ring to drain once; it then loops. */
const COUNTDOWN_LOOP_SECONDS = 12;

const RECORDING_MARKERS: RecordingMarker[] = [
  { position: "12%", kind: RecordingMarkerKind.Prompt },
  { position: "28%", kind: RecordingMarkerKind.Prompt },
  { position: "41%", kind: RecordingMarkerKind.Commit },
  { position: "57%", kind: RecordingMarkerKind.Prompt },
  { position: "74%", kind: RecordingMarkerKind.Commit },
  { position: "88%", kind: RecordingMarkerKind.Commit },
];

const FOLLOW_UP_QUESTIONS = ["Q1", "Q2", "Q3"];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CountdownVisual() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="relative mx-auto size-28">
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
          animate={prefersReducedMotion ? undefined : { pathLength: [1, 0.05] }}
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
  );
}

function RecordingVisual() {
  return (
    <div className="space-y-3">
      <div className="border-border bg-background flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
        <span className="bg-status-red size-2 animate-pulse rounded-full motion-reduce:animate-none" />
        Recording screen and mic
        <span className="text-muted-foreground ml-auto font-mono">42:10</span>
      </div>
      <div className="relative h-6">
        <span className="bg-muted absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full" />
        <span className="bg-primary absolute top-1/2 left-0 h-1 w-3/5 -translate-y-1/2 rounded-full" />
        {RECORDING_MARKERS.map(({ position, kind }) => (
          <span
            key={position}
            className={cn(
              "ring-background absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2",
              kind === RecordingMarkerKind.Commit
                ? "bg-chart-1"
                : "bg-chart-4",
            )}
            style={{ left: position }}
          />
        ))}
      </div>
      <div className="text-muted-foreground flex gap-4 font-mono text-[10px]">
        <span className="flex items-center gap-1.5">
          <span className="bg-chart-4 size-1.5 rounded-full" />
          prompt
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-chart-1 size-1.5 rounded-full" />
          commit
        </span>
      </div>
    </div>
  );
}

function FollowUpVisual() {
  return (
    <div className="flex items-center justify-center gap-3">
      <div className="border-border bg-muted/60 flex aspect-video w-28 shrink-0 items-center justify-center rounded-lg border">
        <VideoCamera className="text-muted-foreground size-6" />
      </div>
      <div className="flex flex-col gap-1.5">
        {FOLLOW_UP_QUESTIONS.map((question, index) => (
          <span
            key={question}
            className={cn(
              "flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px]",
              index === 0
                ? "border-primary/30 bg-accent/60 text-accent-foreground"
                : "border-border text-muted-foreground",
            )}
          >
            <ChatCircleText className="size-3" />
            {question}
          </span>
        ))}
      </div>
    </div>
  );
}

function TimedFeatureCard({ Icon, title, body, visual }: TimedFeatureCardProps) {
  return (
    <div className="border-border bg-card flex h-full flex-col rounded-xl border p-6 shadow-sm">
      <div className="flex h-32 items-center">
        <div className="w-full">{visual}</div>
      </div>
      <div className="mt-6 flex items-center gap-2">
        <Icon className="text-primary size-5" />
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
      </div>
      <p className="text-muted-foreground mt-2 text-sm text-pretty">{body}</p>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Timed assessments, screen recording and the recorded follow-up. */
export function TimedSection() {
  const features: TimedFeatureCardProps[] = [
    {
      Icon: Timer,
      title: "Timed assessments",
      body: "The clock starts when they press Start, not when they accept. When time's up, the work is collected automatically.",
      visual: <CountdownVisual />,
    },
    {
      Icon: RecordIcon,
      title: "Screen recording",
      body: "Whole screen and microphone from Start to submit, with a pre-flight check and alerts if the recording drops.",
      visual: <RecordingVisual />,
    },
    {
      Icon: VideoCamera,
      title: "Recorded follow-up",
      body: "After they submit, they reopen their own code and walk you through it, one question at a time.",
      visual: <FollowUpVisual />,
    },
  ];

  return (
    <section
      id={LandingSectionId.Timed}
      className="bg-muted/30 border-border scroll-mt-14 border-y px-6 py-24"
    >
      <div className="mx-auto max-w-6xl">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-primary font-mono text-xs tracking-widest uppercase">
              Timed &amp; recorded
            </span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Timed when it matters. Recorded when you need it.
            </h2>
            <p className="text-muted-foreground mt-4 text-pretty">
              Each is a per-assessment setting, and candidates see which ones
              are on before they accept.
            </p>
          </div>
        </BlurFade>

        <div className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-3">
          {features.map((feature, index) => (
            <BlurFade key={feature.title} inView delay={0.1 + index * 0.1}>
              <TimedFeatureCard {...feature} />
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}
