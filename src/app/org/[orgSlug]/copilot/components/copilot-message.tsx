"use client";

import { useState } from "react";
import { Brain, CaretDown, CaretRight } from "@phosphor-icons/react";
import { CopilotFocusChips } from "@/app/org/[orgSlug]/copilot/components/copilot-focus-chips";
import { CopilotToolCard } from "@/app/org/[orgSlug]/copilot/components/copilot-tool-card";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
} from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import type {
  CopilotMessageView,
  CopilotTextMessageView,
  CopilotUserMessageView,
} from "@/lib/types/copilot";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotMessageProps = {
  message: CopilotMessageView;
};

type UserMessageProps = {
  message: CopilotUserMessageView;
};

type AssistantMessageProps = {
  message: CopilotTextMessageView;
};

type ReasoningBlockProps = {
  reasoning: string;
  isThinking: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Dimmed while optimistic, until `user_accepted` confirms the server stored it.
/** A recruiter's prompt with its pinned chips, right-aligned in a filled bubble. */
function UserMessage({ message }: UserMessageProps) {
  const isPending = message.status === CopilotMessageStatus.Streaming;
  const isFailed = message.status === CopilotMessageStatus.Failed;

  return (
    <div className="flex flex-col items-end gap-1.5">
      <CopilotFocusChips entities={message.focus} onRemove={null} />
      <p
        className={cn(
          "max-w-[80%] whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground",
          isPending && "opacity-70",
        )}
      >
        {message.text}
      </p>
      {isFailed && <p className="text-xs text-muted-foreground">Not sent.</p>}
    </div>
  );
}

/** A pulsing "Thinking…" line for a round that has streamed nothing yet. */
function ThinkingIndicator() {
  return (
    <p className="flex animate-pulse items-center gap-2 text-xs text-muted-foreground">
      <Brain />
      Thinking…
    </p>
  );
}

// Open while the round is still only thinking, then folded away once the answer
// starts; a recruiter's own toggle wins over that default from then on.
/** A round's streamed reasoning, shown muted and collapsible apart from the answer. */
function ReasoningBlock({ reasoning, isThinking }: ReasoningBlockProps) {
  const [chosenOpen, setChosenOpen] = useState<boolean | null>(null);
  const isOpen = chosenOpen ?? isThinking;

  return (
    <Collapsible open={isOpen} onOpenChange={setChosenOpen}>
      <CollapsibleTrigger className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
        {isOpen ? <CaretDown /> : <CaretRight />}
        <Brain className={isThinking ? "animate-pulse" : undefined} />
        {isThinking ? "Thinking…" : "Thought process"}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap border-l-2 border-border pl-3 text-xs text-muted-foreground">
          {reasoning}
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}

// One row per model round: a tool-only round that streamed neither prose nor
// reasoning renders nothing, so the thread shows no blank gap between tool cards.
/** One round's reasoning and Markdown answer, with streaming and failed affordances. */
function AssistantMessage({ message }: AssistantMessageProps) {
  const { text, reasoning, status } = message;
  const isStreaming = status === CopilotMessageStatus.Streaming;
  const isFailed = status === CopilotMessageStatus.Failed;

  if (!isStreaming && !isFailed && text === "" && reasoning === "") return null;

  return (
    <div className="flex flex-col gap-2">
      {reasoning !== "" && (
        <ReasoningBlock
          reasoning={reasoning}
          isThinking={isStreaming && text === ""}
        />
      )}
      {isStreaming && text === "" && reasoning === "" && <ThinkingIndicator />}
      {text !== "" && <MarkdownContent content={text} />}
      {isStreaming && text !== "" && (
        <span className="inline-block h-4 w-2 animate-pulse rounded-sm bg-foreground/60" />
      )}
      {isFailed && text === "" && (
        <p className="text-sm text-muted-foreground">
          Copilot could not answer. Try asking again.
        </p>
      )}
      {isFailed && text !== "" && (
        <p className="text-xs text-muted-foreground">The answer was interrupted.</p>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One rendered copilot row, dispatched on payload kind. */
export function CopilotMessage({ message }: CopilotMessageProps) {
  switch (message.kind) {
    case CopilotMessagePayloadKind.Tool:
      return <CopilotToolCard message={message} />;
    case CopilotMessagePayloadKind.User:
      return <UserMessage message={message} />;
    case CopilotMessagePayloadKind.Text:
      return <AssistantMessage message={message} />;
  }
}
