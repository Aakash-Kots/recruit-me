"use client";

import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { useState } from "react";
import { WORKBENCH_PROMPT_SCORE_MAX } from "@/lib/constants/workbench";
import { StatusTone } from "@/lib/enums/status";
import { PromptScoreStatus } from "@/lib/enums/workbench";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  PromptQualityDimensions,
  WorkbenchPromptView,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shadcn-components/popover";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { StatusLabel } from "@/shared-components/status-label";
import { TerminalLogBox } from "@/shared-components/terminal-log-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchPromptTimelineProps = {
  prompts: readonly WorkbenchPromptView[];
};

type PromptTimelineItemProps = {
  prompt: WorkbenchPromptView;
};

type PromptScoreChipProps = {
  prompt: WorkbenchPromptView;
};

type DimensionRow = {
  label: string;
  value: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Rendered in rubric order so a reader learns the four questions by repetition.
const DIMENSION_LABELS: Record<keyof PromptQualityDimensions, string> = {
  specificity: "Specificity",
  context: "Context",
  decomposition: "Decomposition",
  verification: "Verification",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The four dimensions as labelled rows, in rubric order. */
function toDimensionRows(dimensions: PromptQualityDimensions): DimensionRow[] {
  return [
    { label: DIMENSION_LABELS.specificity, value: dimensions.specificity },
    { label: DIMENSION_LABELS.context, value: dimensions.context },
    { label: DIMENSION_LABELS.decomposition, value: dimensions.decomposition },
    { label: DIMENSION_LABELS.verification, value: dimensions.verification },
  ];
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The chip is advisory and says so: the popover carries the four dimensions and
// the rationale beneath is always visible, so a parroted instruction in the
// prompt is legible to whoever reads the score.
function PromptScoreChip({ prompt }: PromptScoreChipProps) {
  if (prompt.scoreStatus === PromptScoreStatus.Pending) {
    return <StatusLabel tone={StatusTone.Gray} label="Not yet scored" />;
  }
  if (
    prompt.scoreStatus === PromptScoreStatus.Failed ||
    prompt.qualityScore === null ||
    prompt.qualityDimensions === null
  ) {
    return <StatusLabel tone={StatusTone.Gray} label="Could not be scored" />;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="focus-visible:ring-ring/50 cursor-pointer rounded-full outline-none focus-visible:ring-[3px]"
          aria-label={`Prompt quality ${prompt.qualityScore} of ${WORKBENCH_PROMPT_SCORE_MAX}, show dimensions`}
        >
          <StatusLabel
            tone={StatusTone.Gray}
            label={`${prompt.qualityScore} / ${WORKBENCH_PROMPT_SCORE_MAX}`}
            isFilled
          />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56">
        <dl className="flex flex-col gap-1.5 text-sm">
          {toDimensionRows(prompt.qualityDimensions).map((row) => (
            <div key={row.label} className="flex items-center justify-between">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="font-mono text-xs">
                {row.value} / {WORKBENCH_PROMPT_SCORE_MAX}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground mt-3 text-xs text-pretty">
          Advisory only. Overall is a holistic read, not an average.
        </p>
      </PopoverContent>
    </Popover>
  );
}

// The text is shown exactly as typed, never through Markdown: a candidate's
// backticks and headings are part of what is being judged.
function PromptTimelineItem({ prompt }: PromptTimelineItemProps) {
  const [isOpen, setIsOpen] = useState(false);
  const CaretIcon = isOpen ? CaretUp : CaretDown;

  // Zero width with a full min-width: the item wraps to the box instead of
  // stretching the log out to the longest unbroken prompt line.
  return (
    <li
      id={`prompt-${prompt.sessionEventId}`}
      className="border-border/60 flex w-0 min-w-full scroll-mt-16 flex-col border-b py-1.5 last:border-b-0"
    >
      <div className="flex flex-wrap items-center gap-x-3">
        <span className="text-muted-foreground">
          <LocalDateTime value={prompt.occurredAt} />
        </span>
        <span className="text-terminal-ansi-blue">prompt</span>
        {prompt.msSincePreviousPrompt === null ? null : (
          <span className="text-muted-foreground">
            +{formatDurationMs(prompt.msSincePreviousPrompt)} since last prompt
          </span>
        )}
        <span className="text-muted-foreground">
          {pluralize(prompt.charCount, "char")}
        </span>
        <PromptScoreChip prompt={prompt} />
      </div>

      <div className="flex flex-col gap-1 font-sans whitespace-normal">
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="text-muted-foreground -ml-2 cursor-pointer"
            >
              <CaretIcon aria-hidden />
              {isOpen ? "Hide prompt" : "Show prompt"}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p className="bg-background border-border mt-1 mb-1.5 rounded-sm border px-3 py-2 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
              {prompt.text}
              {prompt.textTruncated ? " …" : null}
            </p>
          </CollapsibleContent>
        </Collapsible>

        {prompt.qualityRationale === null ? null : (
          <p className="text-muted-foreground pb-1 text-xs leading-5 text-pretty">
            {prompt.qualityRationale}
          </p>
        )}
      </div>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every prompt the candidate sent, in order, with its timing and advisory score, as a log. */
export function WorkbenchPromptTimeline({
  prompts,
}: WorkbenchPromptTimelineProps) {
  return (
    <TerminalLogBox
      title="Prompts"
      headerAside={pluralize(prompts.length, "prompt")}
    >
      {prompts.length === 0 ? (
        <li className="text-muted-foreground">No prompts were sent.</li>
      ) : (
        prompts.map((prompt) => (
          <PromptTimelineItem key={prompt.id} prompt={prompt} />
        ))
      )}
    </TerminalLogBox>
  );
}
