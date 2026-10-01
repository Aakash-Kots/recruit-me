import { ArrowRight, Sparkle } from "@phosphor-icons/react/ssr";
import { HeroSessionFrame } from "@/app/(landing)/components/hero-session-frame";
import { LANDING_HERO_STATS } from "@/lib/constants/landing";
import { LandingSectionId } from "@/lib/enums/landing";
import { AppRoute } from "@/lib/enums/routes";
import { buildAppUrl } from "@/lib/helpers/routes/build-app-url";
import { AnimatedGridPattern } from "@/shadcn-components/animated-grid-pattern";
import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Button } from "@/shadcn-components/button";
import { NumberTicker } from "@/shadcn-components/number-ticker";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function HeroEyebrow() {
  return (
    <a
      href={`#${LandingSectionId.Why}`}
      className="border-border bg-muted/40 group flex cursor-pointer items-center gap-1 rounded-full border px-4 py-1.5 text-xs"
    >
      <Sparkle weight="fill" className="text-primary size-3" />
      <AnimatedShinyText className="mx-0 inline-flex items-center">
        Assessments for the AI era
        <ArrowRight className="ms-1 size-3 transition-transform duration-300 group-hover:translate-x-0.5" />
      </AnimatedShinyText>
    </a>
  );
}

function HeroStats() {
  return (
    <div className="text-muted-foreground mt-8 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm">
      {LANDING_HERO_STATS.map(({ value, label }) => (
        <span key={label} className="flex items-baseline gap-1.5">
          <NumberTicker
            value={value}
            className="text-foreground font-mono text-base font-semibold tracking-tight"
          />
          {label}
        </span>
      ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Opening screen: the thesis headline over a session that turns into cited evals. */
export function HeroSection() {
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
            See how engineers{" "}
            <span className="text-primary">work with AI.</span>
          </h1>
        </BlurFade>

        <BlurFade delay={0.25}>
          <p className="text-muted-foreground mt-6 max-w-2xl text-lg text-pretty">
            Every candidate uses an agent now. Telos sends a real
            assessment in a private repo, captures how they drive the agent
            (prompts, edits, commits), and returns evals where every score
            cites the lines it rests on.
          </p>
        </BlurFade>

        <BlurFade delay={0.35}>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <PrimaryCtaButton size="lg" asChild>
              <a href={buildAppUrl(AppRoute.Signup)}>Start hiring</a>
            </PrimaryCtaButton>
            <Button size="lg" variant="outline" asChild>
              <a href={buildAppUrl(AppRoute.Assessments)}>
                Invited to an assessment?
                <ArrowRight className="size-4" />
              </a>
            </Button>
          </div>
        </BlurFade>

        <HeroStats />

        <BlurFade delay={0.45} className="mt-14 w-full">
          <div className="mx-auto max-w-4xl">
            <HeroSessionFrame />
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
