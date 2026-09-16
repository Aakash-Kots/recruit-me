"use client";

import {
  AssessmentChatMessagePayloadKind,
  AssessmentChatMessageRole,
  AssessmentChatMessageStatus,
} from "@/lib/enums/recruiter-chat";
import type { AssessmentChatMessageView } from "@/lib/types/recruiter-chat";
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
  text: string;
  status: AssessmentChatMessageStatus;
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

/** An assistant answer as rendered Markdown, with a streaming/failed affordance. */
function AssistantMessage({ text, status }: AssistantMessageProps) {
  if (status === AssessmentChatMessageStatus.Failed && text === "") {
    return (
      <p className="text-sm text-muted-foreground">
        The assistant could not answer. Try asking again.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <MarkdownContent content={text} />
      {status === AssessmentChatMessageStatus.Streaming && (
        <span className="inline-block h-4 w-2 animate-pulse rounded-sm bg-foreground/60" />
      )}
      {status === AssessmentChatMessageStatus.Failed && text !== "" && (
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
  return <AssistantMessage text={message.text} status={message.status} />;
}
