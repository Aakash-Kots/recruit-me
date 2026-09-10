"use client";
import { useReducedMotion } from "motion/react";
import { Sparkle } from "@phosphor-icons/react";
import { RESUME_REVISION_BEAM_DURATION_SECONDS } from "@/lib/constants/resume-revision";
import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";
import { BorderBeam } from "@/shadcn-components/border-beam";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/**
 * The scanning treatment over the document while an analysis runs. Rendered only
 * while the action promise is pending, so the motion tracks real work.
 */
export function RevisionAnalyseOverlay() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="bg-background/70 absolute inset-0 flex items-center justify-center rounded-[inherit] backdrop-blur-sm">
      {prefersReducedMotion ? null : (
        <>
          <BorderBeam
            size={140}
            duration={RESUME_REVISION_BEAM_DURATION_SECONDS}
          />
          <BorderBeam
            size={140}
            duration={RESUME_REVISION_BEAM_DURATION_SECONDS}
            initialOffset={50}
          />
        </>
      )}

      <div className="flex items-center gap-2">
        <Sparkle weight="fill" className="text-muted-foreground size-4" />
        <AnimatedShinyText className="text-sm">
          Reading your resume and finding what to improve…
        </AnimatedShinyText>
      </div>
    </div>
  );
}
