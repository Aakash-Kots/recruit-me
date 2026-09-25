"use client";

import { useState } from "react";
import {
  CaretDown,
  CaretRight,
  WarningCircle,
  Wrench,
} from "@phosphor-icons/react";
import { CopilotMessageStatus, CopilotToolName } from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import type { CopilotToolMessageView } from "@/lib/types/copilot";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotToolCardProps = {
  message: CopilotToolMessageView;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The wire enum values are snake_case tool ids; recruiters read a plain label.
const TOOL_LABELS: Record<CopilotToolName, string> = {
  [CopilotToolName.SearchWorkspace]: "Search the workspace",
  [CopilotToolName.GetAssessmentOverview]: "Read the assessment overview",
  [CopilotToolName.ListCommits]: "List commits",
  [CopilotToolName.GetPullRequests]: "Read pull requests",
  [CopilotToolName.GetHumanReview]: "Read the human review",
  [CopilotToolName.ListPrompts]: "List prompts",
  [CopilotToolName.ListAgentSessions]: "List agent sessions",
  [CopilotToolName.GetTranscriptWindow]: "Read a transcript window",
  [CopilotToolName.ListTerminalCommands]: "List terminal commands",
  [CopilotToolName.GetReasoningGraph]: "Read the reasoning graph",
  [CopilotToolName.ResolveEvidence]: "Resolve evidence",
  [CopilotToolName.SearchActivity]: "Search activity",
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
export function CopilotToolCard({ message }: CopilotToolCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const argsPreview = toArgsPreview(message.args);
  const isRunning = message.status === CopilotMessageStatus.Streaming;
  // The turn died before this call returned, so no result will ever arrive.
  const isInterrupted =
    message.status === CopilotMessageStatus.Failed && message.result === null;

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="rounded-md border border-border bg-muted/40"
    >
      <CollapsibleTrigger className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs font-medium text-muted-foreground">
        {isOpen ? <CaretDown /> : <CaretRight />}
        {message.isError ? (
          <WarningCircle className="text-destructive" />
        ) : (
          <Wrench className="text-primary" />
        )}
        <span className="text-foreground">{TOOL_LABELS[message.name]}</span>
        {message.isError && <span className="ml-auto text-destructive">failed</span>}
        {isRunning && (
          <span className="ml-auto text-muted-foreground">running…</span>
        )}
        {isInterrupted && (
          <span className="ml-auto text-muted-foreground">interrupted</span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-2 px-3 pb-3">
        {argsPreview !== "" && (
          <pre className="overflow-x-auto rounded bg-background p-2 font-mono text-xs text-muted-foreground">
            {argsPreview}
          </pre>
        )}
        {message.result !== null && (
          <pre
            className={cn(
              "max-h-64 overflow-auto rounded bg-background p-2 font-mono text-xs",
              message.isError ? "text-destructive" : "text-foreground",
            )}
          >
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
