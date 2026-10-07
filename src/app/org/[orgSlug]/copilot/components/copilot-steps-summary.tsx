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
};

type StepLineProps = {
  step: CopilotToolMessageView;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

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

// Folded by default and never opened for the recruiter, so the prose leads; while
// live, the label counts up as calls return. Bad-argument calls leave no trace.
/** A turn's tool calls as one collapsible line that expands to an activity log. */
export function CopilotStepsSummary({
  steps,
  durationMs,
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
        <span className="truncate">{label}</span>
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
