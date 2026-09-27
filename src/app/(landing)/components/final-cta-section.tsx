import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/ssr";
import { LandingSectionId } from "@/lib/enums/landing";
import { AppRoute } from "@/lib/enums/routes";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Button } from "@/shadcn-components/button";
import { Ripple } from "@/shadcn-components/ripple";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Closing call to action mirroring the hero. */
export function FinalCtaSection() {
  return (
    <section className="relative overflow-hidden px-6 py-32">
      <Ripple mainCircleSize={180} numCircles={6} />

      <BlurFade inView className="relative">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Hire on evidence.
          </h2>
          <p className="text-muted-foreground mt-5 text-lg text-pretty">
            Build a profile that stays current on its own, or start evaluating
            candidates on what they actually shipped.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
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
        </div>
      </BlurFade>
    </section>
  );
}
