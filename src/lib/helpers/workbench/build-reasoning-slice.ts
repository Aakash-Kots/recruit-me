import {
  WORKBENCH_REASONING_ASSISTANT_MAX_CHARS,
  WORKBENCH_REASONING_CHUNK_MAX_CHARS,
  WORKBENCH_REASONING_FULL_ASSISTANT_MAX_CHARS,
  WORKBENCH_REASONING_FULL_PROMPT_MAX_CHARS,
  WORKBENCH_REASONING_FULL_TOOL_INPUT_MAX_CHARS,
  WORKBENCH_REASONING_FULL_TOOL_OUTPUT_MAX_CHARS,
  WORKBENCH_REASONING_GAP_MIN_MS,
  WORKBENCH_REASONING_PROMPT_MAX_CHARS,
} from "@/lib/constants/workbench";
import {
  AgentTranscriptEntryKind,
  AssessmentSessionEventKind,
  ReasoningEvidenceKind,
  ReasoningSliceDetail,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { toReasoningEvidenceKey } from "@/lib/helpers/workbench/to-reasoning-evidence-key";
import type { AgentTranscriptEntry, ToolUseDetail } from "@/lib/schemas";
import type {
  BuildReasoningSliceInput,
  ReasoningSlice,
  ReasoningSliceChunk,
  ReasoningSliceEvent,
  ReasoningSliceMessage,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// One item before the collapse pass. A tool item carries `toolName` and is folded
// into a run-length line; every other item carries its already-rendered `body`.
type SliceItem = {
  time: number;
  iso: string;
  key: string;
  isPrompt: boolean;
  toolName: string | null;
  body: string | null;
};

type RenderedLine = {
  time: number;
  iso: string;
  key: string;
  isPrompt: boolean;
  text: string;
};

type SliceTextLimits = {
  promptMaxChars: number;
  assistantMaxChars: number;
};

type ToolResultEntry = Extract<
  AgentTranscriptEntry,
  { kind: AgentTranscriptEntryKind.ToolResult }
>;

type RenderMessageBodyInput = {
  message: ReasoningSliceMessage;
  isFull: boolean;
  limits: SliceTextLimits;
  toolResults: Map<string, ToolResultEntry>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SLICE_TEXT_LIMITS: Record<ReasoningSliceDetail, SliceTextLimits> = {
  [ReasoningSliceDetail.Compact]: {
    promptMaxChars: WORKBENCH_REASONING_PROMPT_MAX_CHARS,
    assistantMaxChars: WORKBENCH_REASONING_ASSISTANT_MAX_CHARS,
  },
  [ReasoningSliceDetail.Full]: {
    promptMaxChars: WORKBENCH_REASONING_FULL_PROMPT_MAX_CHARS,
    assistantMaxChars: WORKBENCH_REASONING_FULL_ASSISTANT_MAX_CHARS,
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Collapse whitespace so one recorded item stays one keyed line. */
function flatten(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Clip to a budget, marking the cut so the judge knows the text was longer. */
function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

/** Clip to a budget by keeping the head and the tail, marking the cut between them. */
function clipMiddle(text: string, max: number): string {
  if (text.length <= max) return text;
  const half = Math.floor(max / 2);
  return `${text.slice(0, half)} … ${text.slice(text.length - half)}`;
}

/** How many lines a tool's before or after text spans. */
function countLines(text: string): number {
  return text === "" ? 0 : text.split("\n").length;
}

/** What one tool call acted on: its file, command or pattern, never a file's contents. */
function renderToolTarget(detail: ToolUseDetail): string {
  switch (detail.toolKind) {
    case WorkbenchToolKind.FileEdit:
      return `${detail.path} (−${countLines(detail.oldText)}/+${countLines(detail.newText)} lines)`;
    case WorkbenchToolKind.FileWrite:
      return `${detail.path} (${detail.lineCount} lines)`;
    case WorkbenchToolKind.FileRead:
      return detail.path;
    case WorkbenchToolKind.Bash:
      return clip(detail.command, WORKBENCH_REASONING_FULL_TOOL_INPUT_MAX_CHARS);
    case WorkbenchToolKind.Search:
      return `${clip(detail.pattern, WORKBENCH_REASONING_FULL_TOOL_INPUT_MAX_CHARS)}${detail.path === null ? "" : ` in ${detail.path}`}`;
    case WorkbenchToolKind.Other:
      return clip(detail.inputJson, WORKBENCH_REASONING_FULL_TOOL_INPUT_MAX_CHARS);
  }
}

// A shell run's output is how the agent saw tests pass or fail, and a failure's
// output is why it changed course; any other success is just its target.
/** How one tool call ended, or nothing when its output says little. */
function renderToolOutcome(
  detail: ToolUseDetail,
  result: ToolResultEntry | undefined,
): string {
  if (result === undefined) return "";
  const output = clipMiddle(flatten(result.output.text), WORKBENCH_REASONING_FULL_TOOL_OUTPUT_MAX_CHARS);
  if (result.isError) return output === "" ? " → failed" : ` → failed: ${output}`;
  if (detail.toolKind === WorkbenchToolKind.Bash && output !== "") return ` → ${output}`;
  return "";
}

/** The tool results in a set of transcript rows, by the tool call they answer. */
function indexToolResults(
  messages: ReasoningSliceMessage[],
): Map<string, ToolResultEntry> {
  return new Map(
    messages.flatMap(({ agentSessionId, entry }) =>
      entry.kind === AgentTranscriptEntryKind.ToolResult
        ? [[`${agentSessionId}:${entry.toolUseId}`, entry] as const]
        : [],
    ),
  );
}

/** The body a transcript row contributes, or null when the slice's detail drops it. */
function renderMessageBody(input: RenderMessageBodyInput): string | null {
  const { entry, agentSessionId } = input.message;
  switch (entry.kind) {
    case AgentTranscriptEntryKind.AssistantText:
      return entry.isPartial
        ? null
        : `agent: ${clip(flatten(entry.text), input.limits.assistantMaxChars)}`;
    case AgentTranscriptEntryKind.ToolUse: {
      if (!input.isFull) return null;
      const result = input.toolResults.get(`${agentSessionId}:${entry.toolUseId}`);
      return `agent ran ${flatten(`${entry.toolName}: ${renderToolTarget(entry.detail)}`)}${renderToolOutcome(entry.detail, result)}`;
    }
    case AgentTranscriptEntryKind.SystemNote:
      // A compaction's summary is the agent's own account of the work so far.
      return input.isFull && entry.detail !== undefined
        ? `context compacted: ${clip(flatten(entry.detail), input.limits.assistantMaxChars)}`
        : null;
    default:
      return null;
  }
}

/** The body a session event contributes, or null when it is dropped as noise. */
function renderEventBody(
  event: ReasoningSliceEvent,
  limits: SliceTextLimits,
): string | null {
  switch (event.kind) {
    case AssessmentSessionEventKind.PromptSubmitted:
      return `prompt: ${clip(flatten(event.payload.text), limits.promptMaxChars)}`;
    case AssessmentSessionEventKind.FileSaved:
      return `saved ${event.payload.path} (+${event.payload.linesAdded}/−${event.payload.linesRemoved})`;
    case AssessmentSessionEventKind.TerminalCommandExecuted:
      return `ran: ${clip(flatten(event.payload.command), limits.promptMaxChars)}`;
    case AssessmentSessionEventKind.BranchPushed:
      return `pushed ${event.payload.branch} (${event.payload.pushedShas.length} commit(s))`;
    case AssessmentSessionEventKind.WorktreeCreated:
      return `created worktree ${event.payload.slug}`;
    case AssessmentSessionEventKind.AgentTurnInterrupted:
      return "interrupted the agent";
    case AssessmentSessionEventKind.AgentTurnFailed:
      return `agent turn failed (${event.payload.errorKind})`;
    case AssessmentSessionEventKind.DiffFileViewed:
      return `viewed diff ${event.payload.path}`;
    case AssessmentSessionEventKind.DiffPanelDwell:
      return `reviewed diff (${Math.round(event.payload.ms / 1000)}s)`;
    case AssessmentSessionEventKind.IdleEnded:
      // Only a real pause reads as a gap; a short idle is dropped as noise.
      return event.payload.idleMs >= WORKBENCH_REASONING_GAP_MIN_MS
        ? `… idle ${Math.round(event.payload.idleMs / 60_000)}m …`
        : null;
    default:
      return null;
  }
}

/** Turn one session event into a slice item, or null when it is dropped. */
function toEventItem(
  event: ReasoningSliceEvent,
  limits: SliceTextLimits,
): SliceItem | null {
  const key = toReasoningEvidenceKey({
    kind: ReasoningEvidenceKind.SessionEvent,
    eventId: event.id,
  });
  const time = event.occurredAt.getTime();
  const iso = event.occurredAt.toISOString();

  if (event.kind === AssessmentSessionEventKind.AgentToolUsed) {
    return { time, iso, key, isPrompt: false, toolName: event.payload.toolName, body: null };
  }

  const body = renderEventBody(event, limits);
  if (body === null) return null;
  return {
    time,
    iso,
    key,
    isPrompt: event.kind === AssessmentSessionEventKind.PromptSubmitted,
    toolName: null,
    body,
  };
}

/** The sorted, collapsed lines the slice renders, before chunking. */
function buildRenderedLines(
  input: BuildReasoningSliceInput,
): RenderedLine[] {
  const detail = input.detail ?? ReasoningSliceDetail.Compact;
  const limits = SLICE_TEXT_LIMITS[detail];
  const isFull = detail === ReasoningSliceDetail.Full;

  // A full slice renders tool calls from the transcript, which carries their
  // targets and results; the name-only tool events would repeat each one.
  const toolTranscriptSessionIds = new Set(
    isFull
      ? input.messages.flatMap(({ agentSessionId, entry }) =>
          entry.kind === AgentTranscriptEntryKind.ToolUse ? [agentSessionId] : [],
        )
      : [],
  );
  const toolResults = isFull ? indexToolResults(input.messages) : new Map<string, ToolResultEntry>();

  const eventItems = input.events
    .filter(
      (event) =>
        event.kind !== AssessmentSessionEventKind.AgentToolUsed ||
        !toolTranscriptSessionIds.has(event.agentSessionId),
    )
    .map((event) => toEventItem(event, limits))
    .filter((item): item is SliceItem => item !== null);

  const messageItems = input.messages.flatMap<SliceItem>((message) => {
    const body = renderMessageBody({ message, isFull, limits, toolResults });
    if (body === null) return [];
    return [
      {
        time: message.occurredAt.getTime(),
        iso: message.occurredAt.toISOString(),
        key: toReasoningEvidenceKey({
          kind: ReasoningEvidenceKind.AgentMessage,
          agentSessionId: message.agentSessionId,
          ordinal: message.ordinal,
        }),
        isPrompt: false,
        toolName: null,
        body,
      },
    ];
  });

  const commitItems = input.commits.map<SliceItem>((commit) => ({
    time: commit.committedAt.getTime(),
    iso: commit.committedAt.toISOString(),
    key: toReasoningEvidenceKey({
      kind: ReasoningEvidenceKind.Commit,
      sha: commit.sha,
    }),
    isPrompt: false,
    toolName: null,
    body: `commit ${flatten(clip(commit.message, WORKBENCH_REASONING_ASSISTANT_MAX_CHARS))}`,
  }));

  // A total order — time then key — keeps the same input byte-identical across
  // retries, since every key is unique within its run.
  const items = [...eventItems, ...messageItems, ...commitItems].sort(
    (left, right) =>
      left.time !== right.time
        ? left.time - right.time
        : left.key < right.key
          ? -1
          : 1,
  );

  const cutoff =
    input.priorLastNodeEndedAt === null
      ? null
      : Date.parse(input.priorLastNodeEndedAt);

  const lines: RenderedLine[] = [];
  let runToolName: string | null = null;
  let runCount = 0;
  let runItem: SliceItem | null = null;

  const flushRun = () => {
    if (runItem === null) return;
    const late = cutoff !== null && runItem.time < cutoff ? " (late)" : "";
    const suffix = runCount > 1 ? ` ×${runCount}` : "";
    lines.push({
      time: runItem.time,
      iso: runItem.iso,
      key: runItem.key,
      isPrompt: false,
      text: `[${runItem.key}] agent ran ${runToolName}${suffix}${late}`,
    });
    runToolName = null;
    runCount = 0;
    runItem = null;
  };

  for (const item of items) {
    if (item.toolName !== null) {
      if (runToolName === item.toolName) {
        runCount += 1;
      } else {
        flushRun();
        runToolName = item.toolName;
        runCount = 1;
        runItem = item;
      }
      continue;
    }

    flushRun();
    const late = cutoff !== null && item.time < cutoff ? " (late)" : "";
    lines.push({
      time: item.time,
      iso: item.iso,
      key: item.key,
      isPrompt: item.isPrompt,
      text: `[${item.key}] ${item.body}${late}`,
    });
  }
  flushRun();

  return lines;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Deterministic and evidence-keyed: every line names the record it came from, the
// model may cite only those keys, and the chunk boundaries fall on prompts so a
// split never lands inside one intent.
/** Compact recorded activity into keyed, prompt-bounded chunks under the size cap. */
export function buildReasoningSlice(
  input: BuildReasoningSliceInput,
): ReasoningSlice {
  const lines = buildRenderedLines(input);
  const chunkMaxChars = input.chunkMaxChars ?? WORKBENCH_REASONING_CHUNK_MAX_CHARS;
  const refIndex = new Map<string, string>();
  const chunks: ReasoningSliceChunk[] = [];

  let currentLines: RenderedLine[] = [];
  let currentLength = 0;

  const flushChunk = () => {
    const first = currentLines[0];
    if (first === undefined) return;
    chunks.push({
      key: first.key,
      text: currentLines.map((line) => line.text).join("\n"),
      refKeys: new Set(currentLines.map((line) => line.key)),
      promptKeys: new Set(
        currentLines.filter((line) => line.isPrompt).map((line) => line.key),
      ),
    });
    currentLines = [];
    currentLength = 0;
  };

  for (const line of lines) {
    refIndex.set(line.key, line.iso);
    // Split only at a prompt, and only once the running chunk is already large,
    // so one intent's activity is never severed mid-stream.
    if (
      line.isPrompt &&
      currentLines.length > 0 &&
      currentLength >= chunkMaxChars
    ) {
      flushChunk();
    }
    currentLines.push(line);
    currentLength += line.text.length + 1;
  }
  flushChunk();

  return { chunks, refIndex };
}
