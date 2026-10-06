"use client";

import { useState } from "react";
import {
  CaretDown,
  CaretRight,
  Check,
  CircleDashed,
  CircleNotch,
} from "@phosphor-icons/react";
import {
  COPILOT_TOOL_DONE_LABELS,
  COPILOT_TOOL_FAILED_LABELS,
  COPILOT_TOOL_LIVE_LABELS,
} from "@/lib/constants/copilot";
import { CopilotMessageStatus, CopilotStepFailure } from "@/lib/enums/copilot";
import { summarizeCopilotSteps } from "@/lib/helpers/copilot/summarize-copilot-steps";
import { toCopilotStepFailure } from "@/lib/helpers/copilot/to-copilot-step-failure";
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

type StepLineProps = {
  step: CopilotToolMessageView;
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
          {COPILOT_TOOL_LIVE_LABELS[newestStep.name]}
        </span>
      )}
    </span>
  );
}

// Tool output is untrusted record text the model read, and its arguments are ids,
// so neither is shown: the line says what kind of thing the copilot looked at.
/** One tool call as a status glyph and a plain-English line. */
function StepLine({ step }: StepLineProps) {
  if (step.status === CopilotMessageStatus.Streaming) {
    return (
      <li className="flex items-center gap-2">
        <CircleNotch className="shrink-0 motion-safe:animate-spin" />
        <span className="truncate">{COPILOT_TOOL_LIVE_LABELS[step.name]}</span>
      </li>
    );
  }
  if (toCopilotStepFailure(step) === CopilotStepFailure.Domain) {
    return (
      <li className="flex items-center gap-2">
        <CircleDashed className="shrink-0" />
        <span className="truncate">
          {COPILOT_TOOL_FAILED_LABELS[step.name]}
        </span>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-2">
      <Check className="shrink-0" />
      <span className="truncate">{COPILOT_TOOL_DONE_LABELS[step.name]}</span>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Folded by default and never opened for the recruiter, so the prose leads. Calls
// the model made with bad arguments are its own retries, so they leave no trace.
/** A turn's tool calls as one collapsible line that expands to an activity log. */
export function CopilotStepsSummary({
  steps,
  durationMs,
  isStreaming,
}: CopilotStepsSummaryProps) {
  const [isOpen, setIsOpen] = useState(false);
  const visibleSteps = steps.filter(
    (step) => toCopilotStepFailure(step) !== CopilotStepFailure.SelfCorrected,
  );
  if (visibleSteps.length === 0) return null;
  const label = summarizeCopilotSteps({ steps: visibleSteps, durationMs });

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <CollapsibleTrigger className="flex max-w-full cursor-pointer items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
        {isOpen ? (
          <CaretDown className="shrink-0" />
        ) : (
          <CaretRight className="shrink-0" />
        )}
        {isStreaming ? (
          <LiveStepsLabel steps={visibleSteps} />
        ) : (
          <span className="truncate">{label}</span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-2 flex flex-col gap-1.5 pl-5 text-xs text-muted-foreground">
          {visibleSteps.map((step) => (
            <StepLine key={step.ordinal} step={step} />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
