import {
  ArrowRight,
  Books,
  ChartBar,
  Check,
  Code,
  GitCommit,
  MagnifyingGlass,
  Robot,
  SquaresFour,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { LandingSectionId } from "@/lib/enums/landing";
import { AppRoute } from "@/lib/enums/routes";
import { cn } from "@/lib/helpers/common/cn";
import { BentoCard, BentoGrid } from "@/shadcn-components/bento-grid";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvaluationCard = {
  Icon: Icon;
  name: string;
  description: string;
  className: string;
  background: ReactNode;
  href: string;
  cta: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DIFF_LINES = [
  { number: 41, text: "export async function listOrders(cursor?: string) {" },
  {
    number: 42,
    text: "  if (cursor && !isCursor(cursor)) throw new BadCursor();",
  },
  {
    number: 43,
    text: "  const page = await db.orders.after(cursor).take(50);",
  },
  { number: 44, text: "  return { items: page, next: page.at(-1)?.id };" },
  { number: 45, text: "}" },
];

const CITED_DIFF_LINES = new Set([42, 43, 44]);

/** Prompt indices on the AI-collaboration strip whose output the candidate checked. */
const VERIFIED_PROMPTS = new Set([1, 2, 4, 6]);

const PROMPT_COUNT = 7;

/** Commits per hour across a timed assessment, as bar heights in percent. */
const COMMIT_CADENCE = [20, 45, 30, 60, 35, 70, 50, 85, 40, 65, 55, 90];

const ANSWER_BOARD_PANELS = [
  "Evals",
  "What was delivered",
  "Working with AI",
  "Recording & follow-up",
];

/** Candidates per level (1 to 5) for each eval, drawn as small histograms. */
const COHORT_DISTRIBUTIONS = [
  { label: "Code", counts: [1, 2, 5, 4, 2] },
  { label: "AI", counts: [2, 3, 4, 3, 1] },
  { label: "Process", counts: [0, 2, 3, 6, 3] },
];

const COHORT_MAX_COUNT = 6;

const CONTEXT_SOURCES = [
  "engineering-handbook.pdf",
  "docs.acme.dev/style-guide",
  "review-checklist.md",
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CodeBackground() {
  return (
    <div className="pointer-events-none absolute inset-x-6 top-6">
      <div className="border-border bg-background overflow-hidden rounded-lg border font-mono text-[10px] leading-relaxed">
        {DIFF_LINES.map(({ number, text }) => (
          <div
            key={number}
            className={cn(
              "flex gap-3 border-l-2 px-3 whitespace-pre",
              CITED_DIFF_LINES.has(number)
                ? "border-primary bg-accent/50"
                : "border-transparent",
            )}
          >
            <span className="text-muted-foreground/60 w-4 text-right">
              {number}
            </span>
            <span className="truncate">{text}</span>
          </div>
        ))}
      </div>
      <BlurFade inView delay={0.4} className="mt-2 flex justify-end">
        <span className="border-primary/30 bg-accent/60 text-accent-foreground rounded-full border px-2 py-0.5 font-mono text-[10px]">
          cited · orders.ts:42–44 · error handling
        </span>
      </BlurFade>
    </div>
  );
}

function AiCollaborationBackground() {
  return (
    <div className="pointer-events-none absolute inset-x-6 top-10">
      <div className="relative flex items-center justify-between">
        <span className="bg-border absolute inset-x-0 top-1/2 h-px" />
        {Array.from({ length: PROMPT_COUNT }, (_, index) => (
          <BlurFade
            key={index}
            inView
            delay={0.1 + index * 0.12}
            className="relative"
          >
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border",
                VERIFIED_PROMPTS.has(index)
                  ? "border-primary/40 bg-accent text-accent-foreground"
                  : "border-border bg-background text-muted-foreground",
              )}
            >
              {VERIFIED_PROMPTS.has(index) ? (
                <Check weight="bold" className="size-3" />
              ) : (
                <span className="font-mono text-[9px]">{index + 1}</span>
              )}
            </span>
          </BlurFade>
        ))}
      </div>
      <span className="text-muted-foreground mt-3 block font-mono text-[10px]">
        4 of 7 prompts checked before moving on
      </span>
    </div>
  );
}

function EngineeringProcessBackground() {
  return (
    <div className="pointer-events-none absolute inset-x-6 top-6">
      <div className="flex h-20 items-end gap-1">
        {COMMIT_CADENCE.map((height, index) => (
          <BlurFade
            key={index}
            inView
            delay={0.05 + index * 0.05}
            className="flex h-full flex-1 items-end"
          >
            <span
              className="bg-chart-3 block w-full rounded-sm"
              style={{ height: `${height}%` }}
            />
          </BlurFade>
        ))}
      </div>
      <span className="text-muted-foreground mt-2 flex items-center gap-1.5 font-mono text-[10px]">
        <GitCommit className="size-3" />
        commits per hour · small, steady steps
      </span>
    </div>
  );
}

function AnswerBoardBackground() {
  return (
    <div className="pointer-events-none absolute inset-x-6 top-6 grid grid-cols-2 gap-2">
      {ANSWER_BOARD_PANELS.map((panel, index) => (
        <BlurFade
          key={panel}
          inView
          delay={0.1 + index * 0.12}
          className="border-border bg-background space-y-1.5 rounded-lg border p-2.5"
        >
          <span className="text-muted-foreground block text-[10px]">
            {panel}
          </span>
          <span className="bg-muted block h-1.5 w-4/5 rounded-full" />
          <span className="bg-muted block h-1.5 w-3/5 rounded-full" />
        </BlurFade>
      ))}
    </div>
  );
}

function InsightsBackground() {
  return (
    <div className="pointer-events-none absolute inset-x-6 top-6 grid grid-cols-3 gap-3">
      {COHORT_DISTRIBUTIONS.map(({ label, counts }, index) => (
        <BlurFade key={label} inView delay={0.1 + index * 0.12}>
          <div className="flex h-16 items-end gap-0.5">
            {counts.map((count, level) => (
              <span
                key={level}
                className="bg-chart-2 flex-1 rounded-sm"
                style={{
                  height: `${Math.max(count / COHORT_MAX_COUNT, 0.05) * 100}%`,
                }}
              />
            ))}
          </div>
          <span className="text-muted-foreground mt-1 block text-center font-mono text-[10px]">
            {label}
          </span>
        </BlurFade>
      ))}
    </div>
  );
}

function CompanyContextBackground() {
  return (
    <div className="pointer-events-none absolute inset-x-6 top-6 flex items-center gap-3">
      <div className="flex flex-col gap-1.5">
        {CONTEXT_SOURCES.map((source, index) => (
          <BlurFade key={source} inView delay={0.1 + index * 0.12}>
            <span className="border-border bg-background text-muted-foreground block rounded-full border px-2.5 py-0.5 font-mono text-[10px] whitespace-nowrap">
              {source}
            </span>
          </BlurFade>
        ))}
      </div>
      <ArrowRight className="text-primary size-4 shrink-0" />
      <BlurFade inView delay={0.5} className="min-w-0 flex-1">
        <span className="border-primary/30 bg-background flex items-center gap-2 rounded-lg border px-3 py-2 text-xs">
          <MagnifyingGlass className="text-primary size-3.5 shrink-0" />
          <span className="truncate">How do we review pull requests?</span>
        </span>
      </BlurFade>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** What a recruiter gets back: three cited evals, the answer board, Insights, and company context. */
export function EvaluationSection() {
  const evaluationCards: EvaluationCard[] = [
    {
      Icon: Code,
      name: "Code",
      description:
        "How good is the code they wrote? An overall judgement across structure, readability, error handling and tests, reviewed by an agent that reads the repo.",
      className: "lg:col-span-2",
      background: <CodeBackground />,
      href: `#${LandingSectionId.HowItWorks}`,
      cta: "How it runs",
    },
    {
      Icon: Robot,
      name: "AI collaboration",
      description:
        "How well did they work with AI? Context given, how they split the task, how they checked the output, how they recovered.",
      className: "lg:col-span-1",
      background: <AiCollaborationBackground />,
      href: `#${LandingSectionId.Environments}`,
      cta: "What's captured",
    },
    {
      Icon: GitCommit,
      name: "Engineering process",
      description:
        "How did they run the work? Small steps, commit hygiene, priorities.",
      className: "lg:col-span-1",
      background: <EngineeringProcessBackground />,
      href: `#${LandingSectionId.Trust}`,
      cta: "What candidates see",
    },
    {
      Icon: SquaresFour,
      name: "Answer board",
      description:
        "One page per candidate: evals, what they delivered, how they worked with AI, recording and follow-up.",
      className: "lg:col-span-2",
      background: <AnswerBoardBackground />,
      href: `#${LandingSectionId.HowItWorks}`,
      cta: "Recording and follow-up",
    },
    {
      Icon: ChartBar,
      name: "Insights",
      description:
        "Compare everyone who took the same assessment: spreads, not anecdotes.",
      className: "lg:col-span-1",
      background: <InsightsBackground />,
      href: AppRoute.Signup,
      cta: "Start hiring",
    },
    {
      Icon: Books,
      name: "Your company context",
      description:
        "Upload docs or add URLs. The copilot searches them, so its answers reflect how your team actually works.",
      className: "lg:col-span-2",
      background: <CompanyContextBackground />,
      href: `#${LandingSectionId.Copilot}`,
      cta: "Meet the copilot",
    },
  ];

  return (
    <section
      id={LandingSectionId.Evaluation}
      className="scroll-mt-14 px-6 py-24"
    >
      <div className="mx-auto max-w-6xl">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-primary font-mono text-xs tracking-widest uppercase">
              Evaluation
            </span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Every score cites its evidence.
            </h2>
            <p className="text-muted-foreground mt-4 text-pretty">
              Three evals run on every submission. Each claim links to the
              lines, prompt or commit it came from. A score with no evidence
              doesn&apos;t ship.
            </p>
          </div>
        </BlurFade>

        <BlurFade inView delay={0.15}>
          <BentoGrid className="mt-14 auto-rows-[19rem] grid-cols-1 lg:grid-cols-3">
            {evaluationCards.map((card) => (
              <BentoCard key={card.name} {...card} />
            ))}
          </BentoGrid>
        </BlurFade>
      </div>
    </section>
  );
}
