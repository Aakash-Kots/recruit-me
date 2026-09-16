"use client";

import {
  CaretRight,
  Check,
  CircleNotch,
  FilePlus,
  FileText,
  type Icon,
  MagnifyingGlass,
  PencilSimple,
  Prohibit,
  Terminal,
  Wrench,
  X,
} from "@phosphor-icons/react";
import { useState } from "react";
import { ToolUseStatus, WorkbenchToolKind } from "@/lib/enums/workbench";
import { cn } from "@/lib/helpers/common/cn";
import type { ToolUseDetail, TruncatedText } from "@/lib/schemas";
import type { AgentToolUseMessage } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgentToolCardProps = {
  message: AgentToolUseMessage;
};

type ToolStatusGlyphProps = {
  status: ToolUseStatus;
};

type ToolOutputProps = {
  output: TruncatedText;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TOOL_ICONS: Record<WorkbenchToolKind, Icon> = {
  [WorkbenchToolKind.FileEdit]: PencilSimple,
  [WorkbenchToolKind.FileWrite]: FilePlus,
  [WorkbenchToolKind.FileRead]: FileText,
  [WorkbenchToolKind.Bash]: Terminal,
  [WorkbenchToolKind.Search]: MagnifyingGlass,
  [WorkbenchToolKind.Other]: Wrench,
};

const CODE_BLOCK_CLASSES =
  "bg-muted/50 border-border rounded-sm border p-2 font-mono text-xs";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toToolTitle(detail: ToolUseDetail): string {
  switch (detail.toolKind) {
    case WorkbenchToolKind.FileEdit:
      return `Edit ${detail.path}`;
    case WorkbenchToolKind.FileWrite:
      return `Write ${detail.path}`;
    case WorkbenchToolKind.FileRead:
      return `Read ${detail.path}`;
    case WorkbenchToolKind.Bash:
      return detail.description ?? detail.command;
    case WorkbenchToolKind.Search:
      return `Search for ${detail.pattern}`;
    case WorkbenchToolKind.Other:
      return "Tool call";
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Only the glyph carries the failure, never the card: a red panel reads as
// "your work broke" when all that happened is one command exiting non-zero.
function ToolStatusGlyph({ status }: ToolStatusGlyphProps) {
  switch (status) {
    case ToolUseStatus.Running:
      return (
        <CircleNotch
          aria-hidden
          className="text-muted-foreground size-3.5 motion-safe:animate-spin"
        />
      );
    case ToolUseStatus.Succeeded:
      return <Check aria-hidden className="text-muted-foreground size-3.5" />;
    case ToolUseStatus.Failed:
      return <X aria-hidden className="text-status-red size-3.5" />;
    case ToolUseStatus.Interrupted:
      return (
        <Prohibit aria-hidden className="text-muted-foreground size-3.5" />
      );
  }
}

function ToolOutput({ output }: ToolOutputProps) {
  return (
    <pre
      className={cn(
        CODE_BLOCK_CLASSES,
        "text-muted-foreground max-h-64 overflow-auto whitespace-pre-wrap",
      )}
    >
      {output.text}
      {output.omittedChars > 0 ? (
        <span className="text-muted-foreground/70">{`\n… ${output.omittedChars} characters omitted`}</span>
      ) : null}
    </pre>
  );
}

function ToolDetailBody({ message }: AgentToolCardProps) {
  const { detail, output } = message;

  // A rewritten file is the one case where the output says nothing useful and
  // the arguments say everything: what the line used to be, and what it is now.
  if (detail.toolKind === WorkbenchToolKind.FileEdit) {
    return (
      <div className="flex flex-col gap-1">
        <pre
          className={cn(
            CODE_BLOCK_CLASSES,
            "text-muted-foreground max-h-48 overflow-auto whitespace-pre-wrap",
          )}
        >
          <span className="sr-only">Before: </span>
          {detail.oldText}
        </pre>
        <pre
          className={cn(
            CODE_BLOCK_CLASSES,
            "max-h-48 overflow-auto whitespace-pre-wrap",
          )}
        >
          <span className="sr-only">After: </span>
          {detail.newText}
        </pre>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {detail.toolKind === WorkbenchToolKind.Bash ? (
        <code className={cn(CODE_BLOCK_CLASSES, "break-all")}>
          {detail.command}
        </code>
      ) : null}
      {output === null ? null : <ToolOutput output={output} />}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Collapsed by default: a turn that edits eight files is a list of eight things
// the candidate can scan, not eight walls of diff between them and the answer.
/** One tool call, as a line that opens onto what it did. */
export function AgentToolCard({ message }: AgentToolCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const ToolIcon = TOOL_ICONS[message.toolKind];

  return (
    <div className="border-border rounded-md border">
      <button
        type="button"
        aria-expanded={isExpanded}
        className="hover:bg-muted/50 focus-visible:ring-ring/50 flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-[3px]"
        onClick={() => setIsExpanded((expanded) => !expanded)}
      >
        <CaretRight
          aria-hidden
          className={cn(
            "text-muted-foreground size-3 shrink-0 transition-transform",
            isExpanded && "rotate-90",
          )}
        />
        <ToolIcon
          aria-hidden
          className="text-muted-foreground size-3.5 shrink-0"
        />
        <span className="truncate font-mono text-xs">
          {toToolTitle(message.detail)}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {message.durationMs === null ? null : (
            <span className="text-muted-foreground/70 text-xs tabular-nums">
              {`${Math.round(message.durationMs / 100) / 10}s`}
            </span>
          )}
          <ToolStatusGlyph status={message.status} />
        </span>
      </button>

      {isExpanded ? (
        <div className="px-2 pb-2">
          <ToolDetailBody message={message} />
        </div>
      ) : null}
    </div>
  );
}
