"use client";

import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { useState } from "react";
import { WORKBENCH_PROMPT_ANCHOR_PREFIX } from "@/lib/constants/workbench";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { WorkbenchPromptView } from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { LocalDateTime } from "@/shared-components/local-date-time";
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

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The text is shown exactly as typed, never through Markdown: a candidate's
// backticks and headings are part of what they sent.
function PromptTimelineItem({ prompt }: PromptTimelineItemProps) {
  const [isOpen, setIsOpen] = useState(false);
  const CaretIcon = isOpen ? CaretUp : CaretDown;

  // Zero width with a full min-width: the item wraps to the box instead of
  // stretching the log out to the longest unbroken prompt line.
  return (
    <li
      id={`${WORKBENCH_PROMPT_ANCHOR_PREFIX}${prompt.sessionEventId}`}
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
      </div>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every prompt the candidate sent, in order, with its timing, as a log. */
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
          <PromptTimelineItem key={prompt.sessionEventId} prompt={prompt} />
        ))
      )}
    </TerminalLogBox>
  );
}
