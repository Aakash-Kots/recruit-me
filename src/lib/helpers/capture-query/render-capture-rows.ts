import {
  CAPTURE_QUERY_PREVIEW_CHARS,
  CAPTURE_QUERY_WINDOW_MAX_ROWS,
} from "@/lib/constants/capture";
import {
  AgentSpanKind,
  AgentTurnOutcome,
  HumanActionKind,
} from "@/lib/enums/capture";
import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import { toCaptureWindowRowKey } from "@/lib/helpers/capture-query/to-capture-window-row-key";
import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";
import { quoteUntrustedText } from "@/lib/helpers/common/quote-untrusted-text";
import type {
  AgentSpanRow,
  AgentTurnRow,
  CaptureBodyContents,
  CodeChangeRow,
  HumanActionRow,
} from "@/lib/types/capture";
import type {
  CaptureWindowRow,
  RenderedCaptureRows,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RenderCaptureRowsInput = {
  rows: readonly CaptureWindowRow[];
  /** The bodies the rows' sha256 columns name; a missing one renders as unavailable. */
  bodies: CaptureBodyContents;
  budgetChars: number;
  toTimeLabel: (at: Date) => string;
};

type ToPreviewInput = {
  sha256: string | null;
  bodies: CaptureBodyContents;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INDENT = "  ";

const UNAVAILABLE_TEXT = "(text unavailable)";

// A completed or still-open turn reads as the normal case, so it carries no note.
const TURN_OUTCOME_NOTES: Readonly<Partial<Record<AgentTurnOutcome, string>>> =
  {
    [AgentTurnOutcome.Interrupted]: " (interrupted)",
    [AgentTurnOutcome.Failed]: " (failed)",
    [AgentTurnOutcome.Blocked]: " (blocked before the agent saw it)",
  };

const HUMAN_ACTION_LABELS: Readonly<Record<HumanActionKind, string>> = {
  [HumanActionKind.FileSaved]: "candidate saved",
  [HumanActionKind.TerminalCommand]: "candidate ran",
  [HumanActionKind.DiffViewed]: "candidate viewed diff",
  [HumanActionKind.Idle]: "candidate idle",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Untrusted free text as one quoted line, cut to the preview length. */
function quoteClipped(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return quoteUntrustedText(
    flat.length <= CAPTURE_QUERY_PREVIEW_CHARS
      ? flat
      : `${flat.slice(0, CAPTURE_QUERY_PREVIEW_CHARS)}…`,
  );
}

/** A path, tool or command name on one line, unable to open or close a tag. */
function toLabel(text: string): string {
  return escapeTagDelimiters(text.replace(/\s+/g, " ").trim());
}

/** A stored body as a clipped quote, or a note when the body wasn't loaded. */
function toPreview({ sha256, bodies }: ToPreviewInput): string {
  const text = sha256 === null ? undefined : bodies.get(sha256);
  return text === undefined ? UNAVAILABLE_TEXT : quoteClipped(text);
}

/** A turn's prompt line, then its plan and final reply. */
function toTurnLines(
  turn: AgentTurnRow,
  bodies: CaptureBodyContents,
): string[] {
  const note = TURN_OUTCOME_NOTES[turn.outcome] ?? "";
  return [
    `prompt ${toPreview({ sha256: turn.promptSha256, bodies })}${note}`,
    ...(turn.planSha256 === null
      ? []
      : [`plan ${toPreview({ sha256: turn.planSha256, bodies })}`]),
    ...(turn.finalReplySha256 === null
      ? []
      : [`reply ${toPreview({ sha256: turn.finalReplySha256, bodies })}`]),
  ];
}

/** What one agent span did, on one line. */
function toSpanLine(span: AgentSpanRow, bodies: CaptureBodyContents): string {
  const tool = span.toolName === null ? "" : ` ${toLabel(span.toolName)}`;
  const targets =
    span.targetPaths.length === 0
      ? ""
      : ` ${span.targetPaths.map(toLabel).join(", ")}`;
  const check =
    span.verificationCategory === null ? "" : ` [${span.verificationCategory}]`;
  const outcome = span.outcome === null ? "" : ` → ${span.outcome}`;
  switch (span.detail.kind) {
    case AgentSpanKind.AssistantMessage:
      return `agent said ${toPreview({ sha256: span.detail.textSha256, bodies })}`;
    case AgentSpanKind.Subagent:
      return `agent started sub-agent ${toLabel(span.detail.agentType ?? span.detail.agentId)}`;
    case AgentSpanKind.Permission:
      return `agent asked permission${tool}${targets}${outcome}`;
    case AgentSpanKind.ToolCall:
      return `agent used${tool}${targets}${check}${outcome}`;
    default:
      return `agent ${span.kind.replaceAll("_", " ")}${tool}`;
  }
}

/** One file change with its origin, status and size, on one line. */
function toCodeChangeLine(change: CodeChangeRow): string {
  return `change ${toLabel(change.path)} +${change.linesAdded} -${change.linesRemoved} (${change.origin}, ${change.status})`;
}

/** One thing the candidate did in their editor, on one line. */
function toHumanActionLine(action: HumanActionRow): string {
  const subject =
    action.command !== null
      ? ` ${quoteClipped(action.command)}`
      : action.path !== null
        ? ` ${toLabel(action.path)}`
        : "";
  const exit = action.exitCode === null ? "" : ` (exit ${action.exitCode})`;
  return `${HUMAN_ACTION_LABELS[action.kind]}${subject}${exit}`;
}

/** What one window row says, as lines below its time and key. */
function toRowLines(
  windowRow: CaptureWindowRow,
  bodies: CaptureBodyContents,
): string[] {
  switch (windowRow.kind) {
    case CaptureWindowRowKind.Turn:
      return toTurnLines(windowRow.row, bodies);
    case CaptureWindowRowKind.Span:
      return [toSpanLine(windowRow.row, bodies)];
    case CaptureWindowRowKind.CodeChange:
      return [toCodeChangeLine(windowRow.row)];
    case CaptureWindowRowKind.HumanAction:
      return [toHumanActionLine(windowRow.row)];
    case CaptureWindowRowKind.Commit:
      return [`commit ${quoteClipped(windowRow.row.message)}`];
    case CaptureWindowRowKind.MediaCoverage: {
      const { stream, covered, gapReason } = windowRow.row;
      return [
        covered
          ? `${stream} recording covered`
          : `${stream} recording gap${gapReason === null ? "" : ` (${gapReason})`}`,
      ];
    }
  }
}

/** How many leading blocks fit a budget and the row cap, each counted with its newline. */
function countLeadingFitting(
  blocks: readonly string[],
  budgetChars: number,
): number {
  let usedChars = 0;
  const overflowAt = blocks.findIndex((block, index) => {
    usedChars += block.length + 1;
    return usedChars > budgetChars || index >= CAPTURE_QUERY_WINDOW_MAX_ROWS;
  });
  return overflowAt === -1 ? blocks.length : overflowAt;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A row is kept or dropped whole, never cut mid-text, so a later reader never sees
// half a prompt; the omission note is budgeted only once something is dropped.
/** Capture window rows as keyed, indented prompt text within a budget. */
export function renderCaptureRows({
  rows,
  bodies,
  budgetChars,
  toTimeLabel,
}: RenderCaptureRowsInput): RenderedCaptureRows {
  const blocks = rows.map((windowRow) => {
    const indent = INDENT.repeat(windowRow.depth);
    const [first = "", ...rest] = toRowLines(windowRow, bodies);
    return [
      `${toTimeLabel(windowRow.startedAt)}  ${indent}${toCaptureWindowRowKey(windowRow)}  ${first}`,
      ...rest.map((line) => `${indent}${INDENT}${INDENT}${line}`),
    ].join("\n");
  });

  if (countLeadingFitting(blocks, budgetChars) === blocks.length) {
    return {
      text: blocks.join("\n"),
      truncated: false,
      keptRowCount: blocks.length,
    };
  }

  const noteChars = `(${blocks.length} later rows omitted)`.length + 1;
  const keptCount = countLeadingFitting(blocks, budgetChars - noteChars);
  return {
    text: [
      ...blocks.slice(0, keptCount),
      `(${blocks.length - keptCount} later rows omitted)`,
    ].join("\n"),
    truncated: true,
    keptRowCount: keptCount,
  };
}
