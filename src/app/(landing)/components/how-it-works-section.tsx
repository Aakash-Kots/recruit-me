"use client";

import { Check, EnvelopeSimple, GitBranch } from "@phosphor-icons/react";
import {
  motion,
  useReducedMotion,
  useScroll,
  type Transition,
} from "motion/react";
import { useRef, type ReactNode } from "react";
import { LandingSectionId } from "@/lib/enums/landing";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HowItWorksStep = {
  title: string;
  body: string;
  visual: ReactNode;
};

type StepCardProps = {
  step: HowItWorksStep;
  stepNumber: number;
};

type RevealProps = {
  delay: number;
  className: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WIZARD_STEPS = [
  "Name",
  "Format",
  "Timing",
  "Environment",
  "Evals",
  "AI keys",
  "Follow-up",
];

const REVIEW_BARS = [
  { label: "Code quality", share: 80 },
  { label: "AI collaboration", share: 100 },
  { label: "Process", share: 60 },
];

/** Column centres of the four-up grid, where the progress track's nodes sit. */
const TRACK_NODE_OFFSETS = ["12.5%", "37.5%", "62.5%", "87.5%"];

const REVEAL_TRANSITION: Transition = { duration: 0.35, ease: "easeOut" };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Opacity is not transform-based, so MotionConfig would not suppress it: the
// reduced-motion branch has to skip the entrance here.
function Reveal({ delay, className, children }: RevealProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      className={className}
      initial={prefersReducedMotion ? false : { opacity: 0.3, y: 4 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ ...REVEAL_TRANSITION, delay }}
    >
      {children}
    </motion.div>
  );
}

function WizardStepsVisual() {
  return (
    <div className="flex flex-wrap gap-1.5">
      {WIZARD_STEPS.map((label, index) => (
        <Reveal
          key={label}
          delay={0.2 + index * 0.18}
          className="border-primary/30 bg-accent/60 text-accent-foreground rounded-full border px-2 py-0.5 font-mono text-[11px]"
        >
          {label}
        </Reveal>
      ))}
    </div>
  );
}

function InviteVisual() {
  return (
    <div className="space-y-2">
      <Reveal
        delay={0.2}
        className="border-border bg-background flex items-center gap-2 rounded-lg border px-3 py-2 text-xs"
      >
        <EnvelopeSimple className="text-primary size-4 shrink-0" />
        <span className="truncate">Assessment · Backend Engineer</span>
      </Reveal>
      <Reveal
        delay={0.7}
        className="border-primary/30 bg-accent/60 text-accent-foreground flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px]"
      >
        <GitBranch className="size-3.5" />
        acme/assess-priya
        <Check weight="bold" className="size-3" />
      </Reveal>
    </div>
  );
}

function EnvironmentToggleVisual() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="border-border bg-background relative grid grid-cols-2 rounded-full border p-1 text-center text-xs">
      <motion.span
        aria-hidden
        className="bg-accent border-primary/30 absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full border"
        animate={prefersReducedMotion ? undefined : { x: ["0%", "0%", "100%", "100%"] }}
        transition={{
          duration: 5,
          times: [0, 0.4, 0.5, 0.9],
          ease: "easeInOut",
          repeat: Infinity,
          repeatType: "reverse",
        }}
      />
      <span className="relative py-1">Cursor · VS Code</span>
      <span className="relative py-1 font-mono">claude</span>
    </div>
  );
}

function ReviewVisual() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="space-y-2">
      {REVIEW_BARS.map(({ label, share }, index) => (
        <div key={label} className="flex items-center gap-2">
          <span className="text-muted-foreground w-24 shrink-0 font-mono text-[10px]">
            {label}
          </span>
          <span className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
            <motion.span
              className="bg-primary block h-full origin-left rounded-full"
              style={{ width: `${share}%` }}
              initial={prefersReducedMotion ? false : { scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6, ease: "easeOut", delay: 0.3 + index * 0.15 }}
            />
          </span>
        </div>
      ))}
    </div>
  );
}

function StepCard({ step, stepNumber }: StepCardProps) {
  return (
    <div className="border-border bg-card flex h-full flex-col rounded-xl border p-6 shadow-sm">
      <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-full font-mono text-xs font-semibold">
        {stepNumber}
      </span>
      <h3 className="mt-5 text-lg font-semibold tracking-tight">{step.title}</h3>
      <p className="text-muted-foreground mt-2 flex-1 text-sm text-pretty">
        {step.body}
      </p>
      <div className="mt-6">{step.visual}</div>
    </div>
  );
}

function ProgressTrack() {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ["start 85%", "start 35%"],
  });

  return (
    <div ref={trackRef} aria-hidden className="relative mb-6 hidden h-3 lg:block">
      <div className="bg-border absolute inset-x-[12.5%] top-1/2 h-px -translate-y-1/2">
        <motion.div
          className="bg-primary h-full origin-left"
          style={{ scaleX: scrollYProgress }}
        />
      </div>
      {TRACK_NODE_OFFSETS.map((offset) => (
        <span
          key={offset}
          className="bg-primary ring-background absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-4"
          style={{ left: offset }}
        />
      ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The four-step loop from creating an assessment to reviewing its evidence. */
export function HowItWorksSection() {
  const steps: HowItWorksStep[] = [
    {
      title: "Create a role and an assessment.",
      body: "Write the brief, then choose take-home or timed, where they work, what gets scored, and whether there's a follow-up.",
      visual: <WizardStepsVisual />,
    },
    {
      title: "Invite by email.",
      body: "Each candidate gets a private repo made from your template through your GitHub App.",
      visual: <InviteVisual />,
    },
    {
      title: "They work the way they work.",
      body: "In their own editor and Claude Code. Capture ships inside the repo.",
      visual: <EnvironmentToggleVisual />,
    },
    {
      title: "Review the evidence.",
      body: "At submit or deadline the repo locks and the evals run. One answer board per candidate, Insights across the cohort.",
      visual: <ReviewVisual />,
    },
  ];

  return (
    <section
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
              From role to decision in four steps.
            </h2>
          </div>
        </BlurFade>

        <div className="mt-14">
          <ProgressTrack />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <BlurFade key={step.title} inView delay={0.1 + index * 0.1}>
              <StepCard step={step} stepNumber={index + 1} />
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}
