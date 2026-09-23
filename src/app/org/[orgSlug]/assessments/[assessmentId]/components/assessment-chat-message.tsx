"use client";

import { useState } from "react";
import { Brain, CaretDown, CaretRight } from "@phosphor-icons/react";
import {
  AssessmentChatMessagePayloadKind,
  AssessmentChatMessageRole,
  AssessmentChatMessageStatus,
} from "@/lib/enums/recruiter-chat";
import type {
  AssessmentChatMessageView,
  AssessmentChatTextMessageView,
} from "@/lib/types/recruiter-chat";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { AssessmentChatToolCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-chat-tool-card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentChatMessageProps = {
  message: AssessmentChatMessageView;
};

type UserMessageProps = {
  text: string;
};

type AssistantMessageProps = {
  message: AssessmentChatTextMessageView;
};

type ReasoningBlockProps = {
  reasoning: string;
  isThinking: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** A recruiter's prompt, right-aligned in a filled bubble. */
function UserMessage({ text }: UserMessageProps) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[80%] whitespace-pre-wrap rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">
        {text}
      </p>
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
  const isStreaming = status === AssessmentChatMessageStatus.Streaming;
  const isFailed = status === AssessmentChatMessageStatus.Failed;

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
          The assistant could not answer. Try asking again.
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

/** One rendered chat row, dispatched on payload kind and author. */
export function AssessmentChatMessage({ message }: AssessmentChatMessageProps) {
  if (message.kind === AssessmentChatMessagePayloadKind.Tool) {
    return <AssessmentChatToolCard message={message} />;
  }
  if (message.role === AssessmentChatMessageRole.User) {
    return <UserMessage text={message.text} />;
  }
  return <AssistantMessage message={message} />;
}
