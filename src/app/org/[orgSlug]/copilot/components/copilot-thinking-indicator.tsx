"use client";

import { Brain } from "@phosphor-icons/react";
import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The model's raw reasoning is never shown: it is scratch work, often wrong or
// half-formed, so the recruiter sees only that the copilot is still thinking.
/** A shimmering "Thinking…" line, styled like the steps line's "Working…". */
export function CopilotThinkingIndicator() {
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground">
      <Brain className="shrink-0" />
      <AnimatedShinyText className="mx-0">Thinking…</AnimatedShinyText>
    </p>
  );
}
