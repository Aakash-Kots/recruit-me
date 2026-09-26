"use client";

import { useState } from "react";
import { CaretDown, CaretRight } from "@phosphor-icons/react";
import { CopilotToolCard } from "@/app/org/[orgSlug]/copilot/components/copilot-tool-card";
import { COPILOT_TOOL_LABELS } from "@/lib/constants/copilot";
import { summarizeCopilotSteps } from "@/lib/helpers/copilot/summarize-copilot-steps";
import type { CopilotToolMessageView } from "@/lib/types/copilot";
import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotStepsSummaryProps = {
  steps: CopilotToolMessageView[];
  /** The turn's wall time; null while it streams or after it failed. */
  durationMs: number | null;
  isStreaming: boolean;
};

type LiveStepsLabelProps = {
  steps: CopilotToolMessageView[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** "Working… · 3 lookups" beside the step the copilot is on now. */
function LiveStepsLabel({ steps }: LiveStepsLabelProps) {
  const newestStep = steps.at(-1);

  return (
    <span className="flex min-w-0 items-center gap-2">
      <AnimatedShinyText className="mx-0 shrink-0">
        Working… · {steps.length} {steps.length === 1 ? "lookup" : "lookups"}
      </AnimatedShinyText>
      {newestStep !== undefined && (
        <span className="truncate text-muted-foreground/70">
          {COPILOT_TOOL_LABELS[newestStep.name]}
        </span>
      )}
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Folded by default so the prose leads; a failed lookup opens it, even one that
// fails mid-stream, because it explains why an answer is thin. A recruiter's own
// toggle wins from then on.
/** A turn's tool calls as one collapsible line that expands to the tool cards. */
export function CopilotStepsSummary({
  steps,
  durationMs,
  isStreaming,
}: CopilotStepsSummaryProps) {
  const [chosenOpen, setChosenOpen] = useState<boolean | null>(null);
  const { label, failedCount } = summarizeCopilotSteps({ steps, durationMs });
  const isOpen = chosenOpen ?? failedCount > 0;

  return (
    <Collapsible open={isOpen} onOpenChange={setChosenOpen}>
      <CollapsibleTrigger className="flex max-w-full cursor-pointer items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
        {isOpen ? <CaretDown className="shrink-0" /> : <CaretRight className="shrink-0" />}
        {isStreaming ? (
          <LiveStepsLabel steps={steps} />
        ) : (
          <span className="truncate">{label}</span>
        )}
        {failedCount > 0 && (
          <span className="shrink-0 text-destructive">· {failedCount} failed</span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-2 flex flex-col gap-2">
          {steps.map((step) => (
            <CopilotToolCard key={step.ordinal} message={step} />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
