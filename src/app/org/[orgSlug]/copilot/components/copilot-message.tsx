"use client";

import { Brain } from "@phosphor-icons/react";
import { CopilotFocusChips } from "@/app/org/[orgSlug]/copilot/components/copilot-focus-chips";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
} from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import type {
  CopilotTextMessageView,
  CopilotUserMessageView,
} from "@/lib/types/copilot";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Tool rows render folded inside a turn's steps line, never as a message.
type CopilotMessageProps = {
  message: CopilotUserMessageView | CopilotTextMessageView;
};

type UserMessageProps = {
  message: CopilotUserMessageView;
};

type AssistantMessageProps = {
  message: CopilotTextMessageView;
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

// The model's raw reasoning is never shown: it is scratch work, often wrong or
// half-formed, so the recruiter sees only that the round is still thinking.
/** A pulsing "Thinking…" line for a round that has streamed no answer yet. */
function ThinkingIndicator() {
  return (
    <p className="flex animate-pulse items-center gap-2 text-xs text-muted-foreground">
      <Brain />
      Thinking…
    </p>
  );
}

// One row per model round: a settled round that streamed no prose renders nothing,
// so the thread shows no blank gap between tool cards.
/** One round's Markdown answer, with thinking, streaming and failed affordances. */
function AssistantMessage({ message }: AssistantMessageProps) {
  const { text, status } = message;
  const isStreaming = status === CopilotMessageStatus.Streaming;
  const isFailed = status === CopilotMessageStatus.Failed;

  if (!isStreaming && !isFailed && text === "") return null;

  return (
    <div className="flex flex-col gap-2">
      {isStreaming && text === "" && <ThinkingIndicator />}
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

/** One rendered prompt or answer round, dispatched on payload kind. */
export function CopilotMessage({ message }: CopilotMessageProps) {
  switch (message.kind) {
    case CopilotMessagePayloadKind.User:
      return <UserMessage message={message} />;
    case CopilotMessagePayloadKind.Text:
      return <AssistantMessage message={message} />;
  }
}
