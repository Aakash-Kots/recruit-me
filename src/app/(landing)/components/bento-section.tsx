import {
  Browsers,
  FileText,
  GitBranch,
  ListChecks,
  ShieldCheck,
  UsersThree,
} from "@phosphor-icons/react/ssr";
import {
  CONTRIBUTION_GRAPH_SEED,
  CONTRIBUTION_LEVEL_CLASS,
} from "@/lib/constants/contributions";
import { LandingSectionId } from "@/lib/enums/landing";
import { cn } from "@/lib/helpers/common/cn";
import { generateContributionGraph } from "@/lib/helpers/contributions/generate-contribution-graph";
import { AnimatedList } from "@/shadcn-components/animated-list";
import { BentoCard, BentoGrid } from "@/shadcn-components/bento-grid";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Terminal, TypingAnimation } from "@/shadcn-components/terminal";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LANGUAGE_BREAKDOWN = [
  { name: "TypeScript", share: 58 },
  { name: "Go", share: 24 },
  { name: "Rust", share: 12 },
];

const SHORTLIST_CANDIDATES = [
  { initials: "AK", summary: "Go · 47 commits · 2 demos" },
  { initials: "RM", summary: "TypeScript · 132 commits · 4 demos" },
  { initials: "JP", summary: "Rust · 61 commits · 1 demo" },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function GithubSignalBackground() {
  // Reuses the hero generator so the strip shows the same authored arc.
  const recentDays = generateContributionGraph({
    anchorDate: "2026-08-29",
    seed: CONTRIBUTION_GRAPH_SEED,
  }).days.slice(-119);

  return (
    <div className="pointer-events-none absolute inset-x-6 top-6 flex flex-col gap-4 opacity-70">
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
        {recentDays.map((day) => (
          <div
            key={day.date}
            className={cn(
              "size-[9px] rounded-[2px]",
              CONTRIBUTION_LEVEL_CLASS[day.level],
            )}
          />
        ))}
      </div>

      <div className="flex flex-col gap-1.5">
        {LANGUAGE_BREAKDOWN.map(({ name, share }) => (
          <div key={name} className="flex items-center gap-2">
            <span className="text-muted-foreground w-20 font-mono text-[10px]">
              {name}
            </span>
            <span className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
              <span
                className="bg-primary block h-full rounded-full"
                style={{ width: `${share}%` }}
              />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResumeParsingBackground() {
  return (
    <div className="pointer-events-none absolute inset-x-6 top-6 opacity-80">
      <Terminal className="h-[9rem] w-full min-w-0 border-none bg-transparent text-[10px]">
        <TypingAnimation duration={40}>&gt; parsing resume.pdf</TypingAnimation>
        <TypingAnimation duration={40} delay={900} className="text-primary">
          ✓ 4 roles · 11 skills
        </TypingAnimation>
        <TypingAnimation duration={40} delay={1800} className="text-primary">
          ✓ reconciled with GitHub
        </TypingAnimation>
      </Terminal>
    </div>
  );
}

function ShortlistBackground() {
  return (
    <div className="pointer-events-none absolute inset-x-6 top-6 opacity-90">
      <AnimatedList delay={1400}>
        {SHORTLIST_CANDIDATES.map(({ initials, summary }) => (
          <div
            key={initials}
            className="border-border bg-background flex items-center gap-3 rounded-lg border px-3 py-2"
          >
            <span className="bg-accent text-accent-foreground flex size-7 items-center justify-center rounded-full font-mono text-[10px] font-semibold">
              {initials}
            </span>
            <span className="text-muted-foreground font-mono text-[10px]">
              {summary}
            </span>
          </div>
        ))}
      </AnimatedList>
    </div>
  );
}

function GradientBackground() {
  return (
    <div className="from-accent/60 pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent" />
  );
}

function BentoHeading() {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <span className="text-primary font-mono text-xs tracking-widest uppercase">
        How it works
      </span>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        A profile assembled from what already exists.
      </h2>
      <p className="text-muted-foreground mt-4 text-pretty">
        Nothing here asks a candidate to rewrite their history. It reads the
        artifacts they have already produced.
      </p>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Bento layout describing the product one capability per cell. */
export function BentoSection() {
  const bentoCards = [
    {
      Icon: GitBranch,
      name: "GitHub signal",
      description:
        "Repos, languages, commit cadence, and contribution history, read straight from the source.",
      className: "lg:col-span-2",
      background: <GithubSignalBackground />,
    },
    {
      Icon: FileText,
      name: "Résumé parsing",
      description: "Roles, dates, and skills extracted as a durable job.",
      className: "lg:col-span-1",
      background: <ResumeParsingBackground />,
    },
    {
      Icon: ShieldCheck,
      name: "Reconciliation",
      description: "Every claim matched against the evidence behind it.",
      className: "lg:col-span-1",
      background: <GradientBackground />,
    },
    {
      Icon: Browsers,
      name: "Live demo capture",
      description:
        "An agent visits each link a candidate ships, drives the app, and records what it finds.",
      className: "lg:col-span-2",
      background: <GradientBackground />,
    },
    {
      Icon: ListChecks,
      name: "Recruiter shortlist",
      description:
        "Compare candidates on evidence, then shortlist the ones worth a conversation.",
      className: "lg:col-span-2",
      background: <ShortlistBackground />,
    },
    {
      Icon: UsersThree,
      name: "Role-aware",
      description: "One app, two experiences, branching on your role.",
      className: "lg:col-span-1",
      background: <GradientBackground />,
    },
  ];

  return (
    <section
      id={LandingSectionId.Features}
      className="bg-muted/30 border-border scroll-mt-14 border-y px-6 py-24"
    >
      <div className="mx-auto max-w-6xl">
        <BlurFade inView>
          <BentoHeading />
        </BlurFade>

        <BlurFade inView delay={0.15}>
          <BentoGrid className="mt-14 auto-rows-[18rem] grid-cols-1 lg:grid-cols-3">
            {bentoCards.map((card) => (
              <BentoCard
                key={card.name}
                name={card.name}
                description={card.description}
                Icon={card.Icon}
                className={card.className}
                background={card.background}
                href={`#${LandingSectionId.Audiences}`}
                cta="Learn more"
              />
            ))}
          </BentoGrid>
        </BlurFade>
      </div>
    </section>
  );
}
