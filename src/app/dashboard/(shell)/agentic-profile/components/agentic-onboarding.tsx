"use client";

import { Lock } from "@phosphor-icons/react";
import { AgenticConnectFlow } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-connect-flow";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OnboardingHero() {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">
        Agentic profile
      </h1>
      <p className="text-muted-foreground flex items-center gap-1.5 text-sm text-pretty">
        <Lock aria-hidden weight="bold" className="size-3.5 shrink-0" />A
        private record of how you work with Claude Code. Only you can see it.
      </p>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shown until anything is captured, so a first visit is one card rather than
// three empty lists; the connected layout takes over once a machine reports in.
/** The first-run setup: a short hero over the consent-and-connect card. */
export function AgenticOnboarding() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 pt-6">
      <OnboardingHero />
      <section
        aria-label="Connect a machine"
        className="bg-card border-border rounded-xl border p-6 shadow-xs sm:p-10"
      >
        <AgenticConnectFlow />
      </section>
    </div>
  );
}
