import { AppRoute } from "@/lib/enums/routes";
import { buildAppUrl } from "@/lib/helpers/routes/build-app-url";
import { AnimatedGridPattern } from "@/shadcn-components/animated-grid-pattern";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Button } from "@/shadcn-components/button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Closing call to action mirroring the hero. */
export function FinalCtaSection() {
  return (
    <section className="relative overflow-hidden px-6 py-32">
      <AnimatedGridPattern
        numSquares={30}
        maxOpacity={0.06}
        duration={3}
        className="[mask-image:radial-gradient(480px_circle_at_center,white,transparent)] inset-x-0 -top-1/4 h-[150%] -skew-y-6"
      />

      <BlurFade inView className="relative">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Hire on evidence.
          </h2>
          <p className="text-muted-foreground mt-5 text-lg text-pretty">
            Send your first assessment today and see how your candidates
            actually work.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <PrimaryCtaButton size="lg" asChild>
              <a href={buildAppUrl(AppRoute.Signup)}>Start hiring</a>
            </PrimaryCtaButton>
            <Button size="lg" variant="outline" asChild>
              <a href={buildAppUrl(AppRoute.Login)}>Sign in</a>
            </Button>
          </div>
        </div>
      </BlurFade>
    </section>
  );
}
