import type { Part, ToolPart } from "@opencode-ai/sdk/v2";
import { CODE_REVIEW_EVENT_TARGET_MAX_CHARS } from "@/lib/constants/code-review";
import { EvalRunEventKind } from "@/lib/enums/assessment-evals";
import { CodeReviewToolCallStatus, CodeReviewToolKind } from "@/lib/enums/code-review";
import type { RunnerEvalRunEventPayload } from "@/lib/schemas";
import type { SessionMessage } from "./session-message.ts";
import { toRepoPath } from "./to-repo-path.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToProgressEventsInput = {
  /** One turn's messages so far, oldest first. */
  messages: readonly SessionMessage[];
  /** Parts already reported, so each poll reports only what is new. */
  emittedPartIds: ReadonlySet<string>;
  /** The repo's real path, which OpenCode resolves read paths against. */
  repo: string;
  maxSteps: number;
};

/** The progress events a poll's new parts read as, and every part reported so far. */
export type ProgressEvents = {
  payloads: RunnerEvalRunEventPayload[];
  emittedPartIds: Set<string>;
};

type ToReadTargetInput = {
  part: ToolPart;
  repo: string;
};

type ToPartEventInput = {
  part: Part;
  /** The one-based model step a step-finish part closes within its turn. */
  step: number;
  repo: string;
  maxSteps: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TOOL_KINDS: Record<string, CodeReviewToolKind> = {
  read: CodeReviewToolKind.Read,
  grep: CodeReviewToolKind.Search,
  glob: CodeReviewToolKind.Search,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Keeps the tail, which names the file, when a path is too long to send whole.
/** The repo path a read opened, clipped to what the ingest accepts, or null outside the repo. */
function toReadTarget({ part, repo }: ToReadTargetInput): string | null {
  if (part.state.status === "pending" || part.state.status === "running") return null;
  const path = toRepoPath(repo, part.state.input.filePath);
  if (path === null || path.length <= CODE_REVIEW_EVENT_TARGET_MAX_CHARS) return path;
  return `…${path.slice(-(CODE_REVIEW_EVENT_TARGET_MAX_CHARS - 1))}`;
}

// Only a part's final state is reported, and only its enum-typed facts: tool
// output, search patterns and model text never leave the VM.
/** The progress event one final part reads as, or null for a part still running or never reported. */
function toPartEvent({
  part,
  step,
  repo,
  maxSteps,
}: ToPartEventInput): RunnerEvalRunEventPayload | null {
  switch (part.type) {
    case "step-finish":
      return {
        kind: EvalRunEventKind.ModelStep,
        step,
        maxSteps,
        inputTokens: Math.max(0, Math.round(part.tokens.input)),
        outputTokens: Math.max(0, Math.round(part.tokens.output)),
      };
    case "retry":
      return { kind: EvalRunEventKind.ModelRetry, attempt: Math.max(0, part.attempt) };
    case "tool": {
      const { state } = part;
      if (state.status !== "completed" && state.status !== "error") return null;
      const tool = TOOL_KINDS[part.tool] ?? CodeReviewToolKind.Other;
      return {
        kind: EvalRunEventKind.ToolCall,
        tool,
        target: tool === CodeReviewToolKind.Read ? toReadTarget({ part, repo }) : null,
        status:
          state.status === "completed"
            ? CodeReviewToolCallStatus.Completed
            : CodeReviewToolCallStatus.Failed,
        durationMs: Math.max(0, Math.round(state.time.end - state.time.start)),
      };
    }
    default:
      return null;
  }
}

/** The progress events a turn's newly final parts read as, each part reported once. */
export function toProgressEvents({
  messages,
  emittedPartIds,
  repo,
  maxSteps,
}: ToProgressEventsInput): ProgressEvents {
  const parts = messages.flatMap((message) => message.parts);
  const stepByPartId = new Map(
    parts
      .filter((part) => part.type === "step-finish")
      .map((part, index) => [part.id, index + 1]),
  );
  const reported = parts.flatMap((part) => {
    if (emittedPartIds.has(part.id)) return [];
    const payload = toPartEvent({
      part,
      step: stepByPartId.get(part.id) ?? 0,
      repo,
      maxSteps,
    });
    return payload === null ? [] : [{ partId: part.id, payload }];
  });
  return {
    payloads: reported.map(({ payload }) => payload),
    emittedPartIds: new Set([...emittedPartIds, ...reported.map(({ partId }) => partId)]),
  };
}
