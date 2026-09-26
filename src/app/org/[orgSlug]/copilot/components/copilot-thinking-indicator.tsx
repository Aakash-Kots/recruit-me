"use client";

import { Brain } from "@phosphor-icons/react";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The model's raw reasoning is never shown: it is scratch work, often wrong or
// half-formed, so the recruiter sees only that the copilot is still thinking.
/** A pulsing "Thinking…" line for an answer that has streamed nothing yet. */
export function CopilotThinkingIndicator() {
  return (
    <p className="flex animate-pulse items-center gap-2 text-xs text-muted-foreground">
      <Brain />
      Thinking…
    </p>
  );
}
