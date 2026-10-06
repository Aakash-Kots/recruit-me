"use client";

import type { ComponentProps } from "react";
import type { ExtraProps } from "react-markdown";
import { Streamdown, type StreamdownProps } from "streamdown";
import { CopilotAnswerLink } from "@/app/org/[orgSlug]/copilot/components/copilot-entity-link";
import { CopilotFocusChips } from "@/app/org/[orgSlug]/copilot/components/copilot-focus-chips";
import { useSmoothReveal } from "@/hooks/use-smooth-reveal";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
} from "@/lib/enums/copilot";
import { cn } from "@/lib/helpers/common/cn";
import { linkCompanyCitations } from "@/lib/helpers/company-context/build-company-citation-links";
import type {
  CopilotTextMessageView,
  CopilotUserMessageView,
} from "@/lib/types/copilot";
import { MARKDOWN_COMPONENTS } from "@/shared-components/markdown-components";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Tool rows render folded inside a turn's steps line, never as a message.
type CopilotMessageProps = {
  message: CopilotUserMessageView | CopilotTextMessageView;
  /** Company citation keys the turn's searches returned, mapped to where each opens. */
  citationLinks: ReadonlyMap<string, string>;
};

type UserMessageProps = {
  message: CopilotUserMessageView;
};

type AssistantMessageProps = {
  message: CopilotTextMessageView;
  citationLinks: ReadonlyMap<string, string>;
};

type AnswerTablePartProps = Pick<ComponentProps<"table">, "children"> &
  ExtraProps;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Streamdown's defaults parse raw HTML and harden links, which would strip relative
// citation links; like `MarkdownContent`, an answer renders no HTML at all.
const NO_REHYPE_PLUGINS: StreamdownProps["rehypePlugins"] = [];

// A module constant, since Streamdown's blocks re-render whenever a renderer changes.
const COPILOT_MARKDOWN_COMPONENTS: StreamdownProps["components"] = {
  ...MARKDOWN_COMPONENTS,
  a: CopilotAnswerLink,
  table: AnswerTable,
  thead: AnswerTableHead,
  tbody: AnswerTableBody,
  tr: AnswerTableRow,
  th: AnswerTableHeaderCell,
  td: AnswerTableCell,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Streamdown merges these over its own table renderers, so every part is set
// here; the first column is the row label, so it reads muted.
/** A comparison table in a rounded frame that scrolls sideways when wide. */
function AnswerTable({ children }: AnswerTablePartProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm [&_td:first-child]:text-muted-foreground">
          {children}
        </table>
      </div>
    </div>
  );
}

/** A table's tinted header band. */
function AnswerTableHead({ children }: AnswerTablePartProps) {
  return <thead className="bg-muted">{children}</thead>;
}

/** A table's body, striped by its rows instead of ruled. */
function AnswerTableBody({ children }: AnswerTablePartProps) {
  return <tbody>{children}</tbody>;
}

/** One table row, every second one faintly tinted. */
function AnswerTableRow({ children }: AnswerTablePartProps) {
  return <tr className="even:bg-muted/40">{children}</tr>;
}

/** One column heading. */
function AnswerTableHeaderCell({ children }: AnswerTablePartProps) {
  return <th className="px-3 py-2 font-medium">{children}</th>;
}

/** One table cell. */
function AnswerTableCell({ children }: AnswerTablePartProps) {
  return <td className="px-3 py-2 align-top">{children}</td>;
}

// Full strength while optimistic: the send is not in doubt until it fails.
/** A recruiter's prompt, right-aligned in a tinted bubble with its pinned chips beneath. */
function UserMessage({ message }: UserMessageProps) {
  const isFailed = message.status === CopilotMessageStatus.Failed;

  return (
    <div className="flex flex-col items-end gap-1.5">
      <p className="max-w-[75%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-sm text-accent-foreground">
        {message.text}
      </p>
      <CopilotFocusChips entities={message.focus} onRemove={null} />
      {isFailed && <p className="text-xs text-muted-foreground">Not sent.</p>}
    </div>
  );
}

// One row per model round: a round with no prose yet renders nothing, so the
// thread shows no blank gap between tool cards; the turn owns the live status
// line and the failure notice.
/** One round's Markdown answer, typed out while it streams. */
function AssistantMessage({ message, citationLinks }: AssistantMessageProps) {
  const { text, status } = message;
  const isStreaming = status === CopilotMessageStatus.Streaming;
  const visibleText = useSmoothReveal({ text, isStreaming });
  const isRevealing = isStreaming || visibleText.length < text.length;

  if (visibleText === "") return null;

  // Live and settled prose share this renderer, so nothing reflows at the end.
  return (
    <Streamdown
      className={cn(
        "flex flex-col gap-3 space-y-0 text-sm",
        isRevealing && "copilot-streaming-caret",
      )}
      components={COPILOT_MARKDOWN_COMPONENTS}
      rehypePlugins={NO_REHYPE_PLUGINS}
      parseIncompleteMarkdown={isRevealing}
      controls={false}
    >
      {linkCompanyCitations(visibleText, citationLinks)}
    </Streamdown>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One rendered prompt or answer round, dispatched on payload kind. */
export function CopilotMessage({
  message,
  citationLinks,
}: CopilotMessageProps) {
  switch (message.kind) {
    case CopilotMessagePayloadKind.User:
      return <UserMessage message={message} />;
    case CopilotMessagePayloadKind.Text:
      return (
        <AssistantMessage message={message} citationLinks={citationLinks} />
      );
  }
}
