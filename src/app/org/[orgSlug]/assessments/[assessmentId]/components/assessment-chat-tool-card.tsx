"use client";

import { useState } from "react";
import { CaretDown, CaretRight, Wrench } from "@phosphor-icons/react";
import { RecruiterChatToolName } from "@/lib/enums/recruiter-chat";
import type { AssessmentChatToolMessageView } from "@/lib/types/recruiter-chat";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentChatToolCardProps = {
  message: AssessmentChatToolMessageView;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The wire enum values are snake_case tool ids; recruiters read a plain label.
const TOOL_LABELS: Record<RecruiterChatToolName, string> = {
  [RecruiterChatToolName.GetAssessmentOverview]: "Read the assessment overview",
  [RecruiterChatToolName.ListCommits]: "List commits",
  [RecruiterChatToolName.GetPullRequests]: "Read pull requests",
  [RecruiterChatToolName.GetHumanReview]: "Read the human review",
  [RecruiterChatToolName.ListPrompts]: "List prompts",
  [RecruiterChatToolName.ListAgentSessions]: "List agent sessions",
  [RecruiterChatToolName.GetTranscriptWindow]: "Read a transcript window",
  [RecruiterChatToolName.ListTerminalCommands]: "List terminal commands",
  [RecruiterChatToolName.GetReasoningGraph]: "Read the reasoning graph",
  [RecruiterChatToolName.ResolveEvidence]: "Resolve evidence",
  [RecruiterChatToolName.SearchActivity]: "Search activity",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A one-line, pretty-printed rendering of a tool's arguments. */
function toArgsPreview(args: unknown): string {
  if (args === null || args === undefined) return "";
  try {
    return JSON.stringify(args);
  } catch {
    return "";
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered as data, never Markdown: tool output is untrusted record text the model
// read, so it is shown verbatim in a monospace block, not interpreted.
/** One tool call and its truncated result, collapsed by default. */
export function AssessmentChatToolCard({ message }: AssessmentChatToolCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const argsPreview = toArgsPreview(message.args);

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="rounded-md border border-border bg-muted/40"
    >
      <CollapsibleTrigger className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs font-medium text-muted-foreground">
        {isOpen ? <CaretDown /> : <CaretRight />}
        <Wrench className="text-primary" />
        <span className="text-foreground">{TOOL_LABELS[message.name]}</span>
        {message.result === null && (
          <span className="ml-auto text-muted-foreground">running…</span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2 px-3 pb-3">
        {argsPreview !== "" && (
          <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-xs text-muted-foreground">
            {argsPreview}
          </pre>
        )}
        {message.result !== null && (
          <pre className="max-h-64 overflow-auto rounded bg-background p-2 font-mono text-xs text-foreground">
            {message.result}
          </pre>
        )}
        {message.truncated && (
          <p className="text-xs text-muted-foreground">
            Result truncated to fit the model&apos;s context.
          </p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
