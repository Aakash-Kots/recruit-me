import Link from "next/link";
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
            Send your first assessment today and see how your candidates
            actually work.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <PrimaryCtaButton size="lg" asChild>
              <Link href={AppRoute.Signup}>Start hiring</Link>
            </PrimaryCtaButton>
            <Button size="lg" variant="outline" asChild>
              <Link href={AppRoute.Login}>Sign in</Link>
            </Button>
          </div>
        </div>
      </BlurFade>
    </section>
  );
}
