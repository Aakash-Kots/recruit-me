import {
  CAPTURE_QUERY_NOT_WATCHED_SENTENCES,
  CAPTURE_QUERY_PREVIEW_CHARS,
} from "@/lib/constants/capture";
import {
  AgentSpanKind,
  AgentTurnOutcome,
  HumanActionKind,
} from "@/lib/enums/capture";
import { CaptureWindowRowKind } from "@/lib/enums/capture-query";
import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";
import { quoteUntrustedText } from "@/lib/helpers/common/quote-untrusted-text";
import type {
  AgentSpanRow,
  AgentTurnRow,
  CaptureBodyContents,
  CodeChangeRow,
  HumanActionRow,
  PromptIntentLabel,
} from "@/lib/types/capture";
import type {
  CaptureNotWatchedStretch,
  CaptureRenderInclude,
  CaptureWindowRow,
} from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCaptureRowLinesInput = {
  windowRow: CaptureWindowRow;
  /** The bodies the row's sha256 columns name; a missing one renders as unavailable. */
  bodies: CaptureBodyContents;
  include: CaptureRenderInclude;
  /** Each labelled turn's intent by turn id; null when the view has no labels. */
  intents: ReadonlyMap<string, PromptIntentLabel> | null;
};

type ToPreviewInput = {
  sha256: string | null;
  bodies: CaptureBodyContents;
};

type ToTurnLinesInput = {
  turn: AgentTurnRow;
  bodies: CaptureBodyContents;
  intent: PromptIntentLabel | null;
};

type ToSpanLinesInput = {
  span: AgentSpanRow;
  bodies: CaptureBodyContents;
  include: CaptureRenderInclude;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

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

const SECONDS_SHOWN_BELOW_MS = 120_000;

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

/** A turn's prompt line with its intent, then its plan and final reply. */
function toTurnLines({ turn, bodies, intent }: ToTurnLinesInput): string[] {
  const note = TURN_OUTCOME_NOTES[turn.outcome] ?? "";
  const label = intent === null ? "" : ` [intent: ${intent.intent}]`;
  return [
    `prompt ${toPreview({ sha256: turn.promptSha256, bodies })}${note}${label}`,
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

// A check's verdict sits at the end of its output, so the tail keeps the end.
/** A span's line, then a check's output tail when asked for. */
function toSpanLines({ span, bodies, include }: ToSpanLinesInput): string[] {
  const tail =
    include.checkOutput &&
    span.verificationCategory !== null &&
    span.detail.kind === AgentSpanKind.ToolCall
      ? span.detail.outputTail
      : null;
  if (tail === null) return [toSpanLine(span, bodies)];
  const flat = tail.replace(/\s+/g, " ").trim();
  const clipped =
    flat.length <= CAPTURE_QUERY_PREVIEW_CHARS
      ? flat
      : `…${flat.slice(-CAPTURE_QUERY_PREVIEW_CHARS)}`;
  return [toSpanLine(span, bodies), `output ${quoteUntrustedText(clipped)}`];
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

/** How long a not-watched stretch lasted and why, on one line. */
function toNotWatchedLine(stretch: CaptureNotWatchedStretch): string {
  const durationMs = stretch.endedAt.getTime() - stretch.startedAt.getTime();
  const duration =
    durationMs < SECONDS_SHOWN_BELOW_MS
      ? `${Math.round(durationMs / 1_000)}s`
      : `${Math.round(durationMs / 60_000)} min`;
  return `not watched for ${duration} (${CAPTURE_QUERY_NOT_WATCHED_SENTENCES[stretch.reason]})`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** What one window row says, as lines below its time and key. */
export function toCaptureRowLines({
  windowRow,
  bodies,
  include,
  intents,
}: ToCaptureRowLinesInput): string[] {
  switch (windowRow.kind) {
    case CaptureWindowRowKind.Turn:
      return toTurnLines({
        turn: windowRow.row,
        bodies,
        intent: intents?.get(windowRow.row.id) ?? null,
      });
    case CaptureWindowRowKind.Span:
      return toSpanLines({ span: windowRow.row, bodies, include });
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
    case CaptureWindowRowKind.ObservationStep: {
      const { app, activity, description, subjectKey } = windowRow.row;
      const subject = subjectKey === null ? "" : ` (re ${toLabel(subjectKey)})`;
      return [
        `screen step ${app} · ${activity} ${quoteClipped(description)}${subject}`,
      ];
    }
    case CaptureWindowRowKind.ObservationUnhookedAgent:
      return [
        `screen AI outside the harness: ${toLabel(windowRow.row.tool)} ${quoteClipped(windowRow.row.description)}`,
      ];
    case CaptureWindowRowKind.ObservationSaidAloud:
      return [
        `said aloud ${windowRow.row.quote === null ? UNAVAILABLE_TEXT : quoteClipped(windowRow.row.quote)}`,
      ];
    case CaptureWindowRowKind.NotWatched:
      return [toNotWatchedLine(windowRow.row)];
  }
}
