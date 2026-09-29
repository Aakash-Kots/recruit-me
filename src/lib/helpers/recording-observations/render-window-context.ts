import {
  RECORDING_OBSERVATION_BRIEF_CHARS,
  RECORDING_OBSERVATION_COMMAND_CHARS,
  RECORDING_OBSERVATION_CONTEXT_CHARS,
  RECORDING_OBSERVATION_PROMPT_CHARS,
} from "@/lib/constants/recording-observations";
import { CodeEditStatus } from "@/lib/enums/harness";
import { DecisionPointSource } from "@/lib/enums/recording-observations";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { quoteUntrustedText } from "@/lib/helpers/common/quote-untrusted-text";
import { toClipTimeLabel } from "@/lib/helpers/recording-observations/to-clip-time-label";
import type { RecordingCommitView } from "@/lib/types/assessment-recordings";
import type {
  DecisionPoint,
  RecordingObservationBrief,
  RecordingObservationCodeEdit,
  RecordingObservationWindow,
} from "@/lib/types/recording-observations";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RenderWindowContextInput = {
  window: RecordingObservationWindow;
  decisionPoints: readonly DecisionPoint[];
  events: readonly ReasoningSliceEvent[];
  codeEdits: readonly RecordingObservationCodeEdit[];
  commits: readonly RecordingCommitView[];
  brief: RecordingObservationBrief;
};

type TelemetryLine = {
  at: Date;
  text: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHORT_SHA_LENGTH = 7;

const NO_LINES = "none";

const LEDGER_RESOLUTION_LABELS: Readonly<Partial<Record<CodeEditStatus, string>>> = {
  [CodeEditStatus.Modified]: "candidate modified the agent's edit",
  [CodeEditStatus.Rejected]: "agent edit rejected",
  [CodeEditStatus.Failed]: "agent edit failed",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Untrusted free text as one quoted line, cut to a length. */
function quoteClipped(text: string, maxChars: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return quoteUntrustedText(flat.length <= maxChars ? flat : `${flat.slice(0, maxChars)}…`);
}

/** A path or tool name on one line, unable to open or close a tag. */
function toLabel(text: string): string {
  return escapeTagDelimiters(text.replace(/\s+/g, " ").trim());
}

/** One telemetry event as a context line, or null for a kind the context leaves out. */
function toEventLine(event: ReasoningSliceEvent): string | null {
  switch (event.kind) {
    case AssessmentSessionEventKind.PromptSubmitted:
      return `prompt: ${quoteClipped(event.payload.text, RECORDING_OBSERVATION_PROMPT_CHARS)}`;
    case AssessmentSessionEventKind.AgentPermissionRequested:
      return `agent asked permission: ${toLabel(event.payload.toolName)}`;
    case AssessmentSessionEventKind.AgentPermissionDenied:
      return `permission denied: ${toLabel(event.payload.toolName)}`;
    case AssessmentSessionEventKind.AgentToolUsed: {
      const { toolName, path, isError, isInterrupt } = event.payload;
      const target = path === null ? "" : `: ${toLabel(path)}`;
      const status = isInterrupt === true ? " (cancelled)" : isError ? " (error)" : "";
      return `agent used ${toLabel(toolName)}${target}${status}`;
    }
    case AssessmentSessionEventKind.AgentTurnCompleted:
      return `agent turn completed (${event.payload.toolUseCount} tool calls)`;
    case AssessmentSessionEventKind.AgentTurnInterrupted:
      return "agent turn interrupted";
    case AssessmentSessionEventKind.DiffFileViewed:
      return `viewed diff: ${toLabel(event.payload.path)} (${formatDurationMs(event.payload.ms)})`;
    case AssessmentSessionEventKind.FileOpened:
      return `opened file: ${toLabel(event.payload.path)}`;
    case AssessmentSessionEventKind.TerminalCommandExecuted: {
      const { command, exitCode } = event.payload;
      const exit = exitCode === null ? "" : ` (exit ${exitCode})`;
      return `terminal: ${quoteClipped(command, RECORDING_OBSERVATION_COMMAND_CHARS)}${exit}`;
    }
    case AssessmentSessionEventKind.IdleStarted:
      return "idle started";
    case AssessmentSessionEventKind.IdleEnded:
      return `idle ended after ${formatDurationMs(event.payload.idleMs)}`;
    default:
      return null;
  }
}

// An applied edit already reads as the agent's tool call, so the ledger adds only
// the proposal and the outcomes a tool call can't show.
/** The ledger's proposal and non-applied outcome for one agent edit, as context lines. */
function toCodeEditLines(edit: RecordingObservationCodeEdit): TelemetryLine[] {
  const path = toLabel(edit.path);
  const resolution = LEDGER_RESOLUTION_LABELS[edit.status];
  return [
    ...(edit.proposedAt === null
      ? []
      : [{ at: edit.proposedAt, text: `agent proposed edit: ${path}` }]),
    ...(resolution === undefined || edit.resolvedAt === null
      ? []
      : [{ at: edit.resolvedAt, text: `${resolution}: ${path}` }]),
  ];
}

/** What a decision point asked about and, for a prompt, how telemetry says it ended. */
function describeDecision(point: DecisionPoint): string {
  switch (point.source) {
    case DecisionPointSource.PostTurnReview: {
      const paths = point.paths.map(toLabel).join(", ");
      return `post-turn review after ${point.appliedEditCount} applied edit${point.appliedEditCount === 1 ? "" : "s"} (${paths})`;
    }
    case DecisionPointSource.Edit:
      return `edit ${point.path === null ? "(unknown file)" : toLabel(point.path)} via ${toLabel(point.toolName)} → ${point.outcome}`;
    case DecisionPointSource.Permission:
      return `permission ${toLabel(point.toolName)} → ${point.outcome}`;
  }
}

// Latency is telemetry's, so it is shown even when the answer falls past the window.
/** One `D<n>` line: asked and answered in clip time, the latency, and what it was. */
function toDecisionLine(
  point: DecisionPoint,
  window: RecordingObservationWindow,
): string {
  const asked = toClipTimeLabel({ clips: window.clips, at: point.askedAt });
  const answered = point.truncated
    ? "end of window"
    : toClipTimeLabel({ clips: window.clips, at: point.visibleUntil });
  const latency = point.latencyMs === null ? "" : ` (${formatDurationMs(point.latencyMs)})`;
  return `${point.key}  ${asked} → ${answered}${latency}  ${describeDecision(point)}`;
}

/** How many of the newest lines fit a budget, each counted with its newline. */
function countNewestFitting(lines: readonly string[], budgetChars: number): number {
  let usedChars = 0;
  const overflowAt = lines.toReversed().findIndex((line) => {
    usedChars += line.length + 1;
    return usedChars > budgetChars;
  });
  return overflowAt === -1 ? lines.length : overflowAt;
}

// The newest lines sit closest to the decisions they explain, so the oldest go
// first; room for the omission note is held back only once something is dropped.
/** The telemetry lines that fit a budget, with a note of how many were dropped. */
function fitTelemetryLines(lines: readonly string[], budgetChars: number): string[] {
  if (countNewestFitting(lines, budgetChars) === lines.length) return [...lines];

  const noteChars = `(${lines.length} earlier telemetry lines omitted)`.length + 1;
  const keptCount = countNewestFitting(lines, budgetChars - noteChars);
  return [
    `(${lines.length - keptCount} earlier telemetry lines omitted)`,
    ...lines.slice(lines.length - keptCount),
  ];
}

// Every time is clip-relative, so the model and the converter share one frame;
// the brief and every decision point survive the cap, and only telemetry is cut.
/** One window's brief, telemetry and decision points as the observation call reads them. */
export function renderWindowContext({
  window,
  decisionPoints,
  events,
  codeEdits,
  commits,
  brief,
}: RenderWindowContextInput): string {
  const startMs = window.startedAt.getTime();
  const endMs = window.endedAt.getTime();
  const isInWindow = (at: Date) => at.getTime() >= startMs && at.getTime() <= endMs;

  const telemetry = [
    ...events.flatMap((event): TelemetryLine[] => {
      const text = toEventLine(event);
      return text === null ? [] : [{ at: event.occurredAt, text }];
    }),
    ...codeEdits.flatMap(toCodeEditLines),
    ...commits.map((commit) => ({
      at: commit.committedAt,
      text: `commit ${commit.sha.slice(0, SHORT_SHA_LENGTH)}: ${quoteClipped(commit.summary, RECORDING_OBSERVATION_PROMPT_CHARS)}`,
    })),
  ]
    .filter((line) => isInWindow(line.at))
    .toSorted((left, right) => left.at.getTime() - right.at.getTime())
    .map((line) => `${toClipTimeLabel({ clips: window.clips, at: line.at })}  ${line.text}`);

  const body = brief.body.trim();
  const briefBlock = [
    "<brief>",
    escapeTagDelimiters(brief.title.trim()),
    escapeTagDelimiters(
      body.length <= RECORDING_OBSERVATION_BRIEF_CHARS
        ? body
        : `${body.slice(0, RECORDING_OBSERVATION_BRIEF_CHARS)}…`,
    ),
    "</brief>",
  ].join("\n");
  const decisionLines = decisionPoints
    .filter((point) => point.windowKey === window.key)
    .map((point) => toDecisionLine(point, window));
  const decisionBlock = [
    "<decision_points>",
    ...(decisionLines.length === 0 ? [NO_LINES] : decisionLines),
    "</decision_points>",
  ].join("\n");

  const fixedChars =
    briefBlock.length + decisionBlock.length + "<telemetry>\n\n</telemetry>\n\n".length;
  const telemetryLines = fitTelemetryLines(
    telemetry,
    RECORDING_OBSERVATION_CONTEXT_CHARS - fixedChars,
  );
  const telemetryBlock = [
    "<telemetry>",
    ...(telemetryLines.length === 0 ? [NO_LINES] : telemetryLines),
    "</telemetry>",
  ].join("\n");

  return [briefBlock, telemetryBlock, decisionBlock].join("\n");
}
