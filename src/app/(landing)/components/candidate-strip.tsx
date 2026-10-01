import { ArrowRight, EnvelopeOpen } from "@phosphor-icons/react/ssr";
import { GLASS_SURFACE_CLASSES } from "@/lib/constants/glass";
import { AppRoute } from "@/lib/enums/routes";
import { buildAppUrl } from "@/lib/helpers/routes/build-app-url";
import { cn } from "@/lib/helpers/common/cn";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Slim banner that sends invited candidates straight to their assessments. */
export function CandidateStrip() {
  return (
    <section className="px-6 pt-24">
      <BlurFade inView>
        <div
          className={cn(
            GLASS_SURFACE_CLASSES,
            "border-glass-border bg-glass mx-auto flex max-w-4xl flex-col items-start gap-4 rounded-xl p-6 shadow-sm sm:flex-row sm:items-center",
          )}
        >
          <span className="bg-accent text-accent-foreground flex size-10 shrink-0 items-center justify-center rounded-full">
            <EnvelopeOpen className="size-5" />
          </span>
          <div className="flex-1">
            <h2 className="font-semibold tracking-tight">
              Got an assessment invite?
            </h2>
            <p className="text-muted-foreground mt-1 text-sm text-pretty">
              Sign in with the email it was sent to. Work in your own editor
              and Claude Code, and see exactly what&apos;s shared before you
              start.
            </p>
          </div>
          <Button variant="outline" asChild>
            <a href={buildAppUrl(AppRoute.Assessments)}>
              Open my assessments
              <ArrowRight className="size-4" />
            </a>
          </Button>
        </div>
      </BlurFade>
    </section>
  );
}
