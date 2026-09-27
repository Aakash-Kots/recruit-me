import Link from "next/link";
import { ArrowRight, Sparkle } from "@phosphor-icons/react/ssr";
import { CONTRIBUTION_GRAPH_SEED } from "@/lib/constants/contributions";
import { LANDING_HERO_STATS } from "@/lib/constants/landing";
import { LandingSectionId } from "@/lib/enums/landing";
import { AppRoute } from "@/lib/enums/routes";
import { cn } from "@/lib/helpers/common/cn";
import { generateContributionGraph } from "@/lib/helpers/contributions/generate-contribution-graph";
import { AnimatedGridPattern } from "@/shadcn-components/animated-grid-pattern";
import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { BorderBeam } from "@/shadcn-components/border-beam";
import { Button } from "@/shadcn-components/button";
import { NumberTicker } from "@/shadcn-components/number-ticker";
import { ContributionGraph } from "@/app/(landing)/components/contribution-graph";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HeroGraphAnnotationProps = {
  label: string;
  delay: number;
  className: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function HeroEyebrow() {
  return (
    <div className="border-border bg-muted/40 group flex items-center gap-1 rounded-full border px-4 py-1.5 text-xs">
      <Sparkle weight="fill" className="text-primary size-3" />
      <AnimatedShinyText className="mx-0 inline-flex items-center">
        Phase 2 · agentic demo capture
        <ArrowRight className="ms-1 size-3 transition-transform duration-300 group-hover:translate-x-0.5" />
      </AnimatedShinyText>
    </div>
  );
}

function HeroStats() {
  return (
    <div className="text-muted-foreground mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm">
      {LANDING_HERO_STATS.map(({ value, label, suffix }) => (
        <span key={label} className="flex items-baseline gap-1.5">
          <NumberTicker
            value={value}
            className="text-foreground font-mono text-base font-semibold tracking-tight"
          />
          {suffix}
          {label}
        </span>
      ))}
    </div>
  );
}

function HeroGraphAnnotation({
  label,
  delay,
  className,
}: HeroGraphAnnotationProps) {
  return (
    <BlurFade
      delay={delay}
      className={cn(
        "pointer-events-none absolute z-20 hidden lg:block",
        className,
      )}
    >
      <span className="border-primary/40 bg-background/90 text-foreground rounded-full border px-2.5 py-1 font-mono text-[10px] whitespace-nowrap shadow-sm backdrop-blur-sm">
        {label}
      </span>
    </BlurFade>
  );
}

// Each callout points at a different cluster, so positions stay at the usage site.
function HeroGraphAnnotations() {
  return (
    <>
      <HeroGraphAnnotation
        label="maintains 2 OSS repos"
        delay={1.6}
        className="top-[18%] left-[17%]"
      />
      <HeroGraphAnnotation
        label="shipped 4 live demos"
        delay={1.8}
        className="top-[6%] left-[58%]"
      />
      <HeroGraphAnnotation
        label="8-month contribution streak"
        delay={2}
        className="top-[72%] left-[72%]"
      />
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Opening screen: the thesis headline over a live-looking contribution graph. */
export function HeroSection() {
  // The single wall-clock read in the feature; the client only ever sees the
  // serialized result, so a day-boundary straddle cannot desync hydration.
  const contributionData = generateContributionGraph({
    anchorDate: new Date().toISOString().slice(0, 10),
    seed: CONTRIBUTION_GRAPH_SEED,
  });

  return (
    <section className="relative overflow-hidden px-6 pt-20 pb-24">
      <AnimatedGridPattern
        numSquares={40}
        maxOpacity={0.06}
        duration={3}
        className="[mask-image:radial-gradient(560px_circle_at_center,white,transparent)] inset-x-0 -top-1/4 h-[150%] skew-y-6"
      />

      <div className="relative mx-auto flex max-w-5xl flex-col items-center text-center">
        <BlurFade delay={0.05}>
          <HeroEyebrow />
        </BlurFade>

        <BlurFade delay={0.15}>
          <h1 className="mt-6 max-w-3xl text-5xl font-semibold tracking-tight text-balance sm:text-6xl lg:text-7xl">
            Software recruitment,{" "}
            <span className="text-primary">the right way.</span>
          </h1>
        </BlurFade>

        <BlurFade delay={0.25}>
          <p className="text-muted-foreground mt-6 max-w-xl text-lg text-pretty">
            A résumé is a claim. This is the evidence. recruit-me builds a
            living profile from GitHub, a résumé, and demos of what a candidate
            actually shipped.
          </p>
        </BlurFade>

        <BlurFade delay={0.35}>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <PrimaryCtaButton size="lg" asChild>
              <Link href={AppRoute.Signup}>Build my profile</Link>
            </PrimaryCtaButton>
            <Button size="lg" variant="outline" asChild>
              <a href={`#${LandingSectionId.Audiences}`}>
                Browse candidates
                <ArrowRight className="size-4" />
              </a>
            </Button>
          </div>
        </BlurFade>

        <HeroStats />

        <BlurFade delay={0.45} className="mt-14 w-full">
          <div className="relative mx-auto w-fit max-w-full">
            <HeroGraphAnnotations />
            <ContributionGraph data={contributionData} />
            <BorderBeam
              size={220}
              duration={10}
              className="from-primary/0 via-primary to-primary/0"
            />
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
