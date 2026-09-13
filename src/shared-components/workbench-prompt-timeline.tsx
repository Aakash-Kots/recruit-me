"use client";

import { CaretDown, CaretUp, Clock } from "@phosphor-icons/react";
import { useState } from "react";
import { WORKBENCH_PROMPT_SCORE_MAX } from "@/lib/constants/workbench";
import { PromptScoreStatus } from "@/lib/enums/workbench";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type {
  PromptQualityDimensions,
  WorkbenchPromptView,
} from "@/lib/types/workbench";
import { Badge } from "@/shadcn-components/badge";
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
    return <Badge variant="outline">Not yet scored</Badge>;
  }
  if (
    prompt.scoreStatus === PromptScoreStatus.Failed ||
    prompt.qualityScore === null ||
    prompt.qualityDimensions === null
  ) {
    return <Badge variant="outline">Could not be scored</Badge>;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Badge
          variant="secondary"
          className="cursor-pointer"
          role="button"
          tabIndex={0}
          aria-label={`Prompt quality ${prompt.qualityScore} of ${WORKBENCH_PROMPT_SCORE_MAX}, show dimensions`}
        >
          {prompt.qualityScore} / {WORKBENCH_PROMPT_SCORE_MAX}
        </Badge>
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

  return (
    <li
      id={`prompt-${prompt.sessionEventId}`}
      className="flex flex-col gap-2 border-l-2 pl-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-muted-foreground flex flex-wrap items-center gap-3 font-mono text-xs">
          <LocalDateTime value={prompt.occurredAt} />
          {prompt.msSincePreviousPrompt === null ? null : (
            <span className="flex items-center gap-1">
              <Clock aria-hidden className="size-3.5" />
              {formatDurationMs(prompt.msSincePreviousPrompt)} since last prompt
            </span>
          )}
          <span>{pluralize(prompt.charCount, "char")}</span>
        </div>
        <PromptScoreChip prompt={prompt} />
      </div>

      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 cursor-pointer px-2 text-xs"
          >
            <CaretIcon aria-hidden className="size-3.5" />
            {isOpen ? "Hide prompt" : "Show prompt"}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <p className="bg-muted mt-2 rounded-md px-3 py-2 text-sm whitespace-pre-wrap">
            {prompt.text}
            {prompt.textTruncated ? " …" : null}
          </p>
        </CollapsibleContent>
      </Collapsible>

      {prompt.qualityRationale === null ? null : (
        <p className="text-muted-foreground text-sm text-pretty">
          {prompt.qualityRationale}
        </p>
      )}
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every prompt the candidate sent, in order, with its timing and advisory score. */
export function WorkbenchPromptTimeline({
  prompts,
}: WorkbenchPromptTimelineProps) {
  if (prompts.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">No prompts were sent.</p>
    );
  }

  return (
    <ol className="flex flex-col gap-3">
      {prompts.map((prompt) => (
        <PromptTimelineItem key={prompt.id} prompt={prompt} />
      ))}
    </ol>
  );
}
