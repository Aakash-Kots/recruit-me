import {
  CAPTURE_MAX_SUBAGENT_DEPTH,
  CAPTURE_OUTPUT_TAIL_CHARS,
} from "@/lib/constants/capture";
import {
  EVAL_INCIDENT_COMMAND_MAX_CHARS,
  EVAL_INCIDENT_PATCH_EXCERPT_LINES,
  EVAL_INCIDENT_PATCH_LINE_MAX_CHARS,
  EVAL_INCIDENT_PROMPT_EXCERPT_CHARS,
} from "@/lib/constants/eval-incidents";
import { AgentSpanKind, AgentSpanOutcome } from "@/lib/enums/capture";
import { CaptureEvidenceKeyKind } from "@/lib/enums/capture-query";
import { toCaptureKey } from "@/lib/helpers/capture-query/capture-evidence-key";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { stripPromptWrappers } from "@/lib/helpers/harness/strip-prompt-wrappers";
import { toCappedText } from "@/lib/helpers/harness/to-capped-text";
import type { EvalIncidentVerifyFailure } from "@/lib/schemas";
import type {
  AgentSpanRow,
  AgentTurnRow,
  CodeChangeRow,
} from "@/lib/types/capture";
import type {
  BodyExcerptInput,
  IncidentTurnContext,
  IncidentTurnContextInput,
  ListTurnVerifySpansInput,
  PatchExcerptInput,
  RootTurnLookup,
  SteeringInputs,
  VerifyFailureResolvedInput,
} from "@/lib/types/eval-incidents";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClimbToRootTurnInput = RootTurnLookup & {
  hopsLeft: number;
};

type FindNextPromptInput = {
  turns: readonly AgentTurnRow[];
  sessionId: string;
  after: Date;
};

type RootSessionInput = {
  inputs: SteeringInputs;
  span: AgentSpanRow;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function climbToRootTurn({
  turnId,
  sessionId,
  nesting,
  hopsLeft,
}: ClimbToRootTurnInput): string | null {
  const ownSessionId =
    turnId === null
      ? sessionId
      : (nesting.turnById.get(turnId)?.sessionId ?? null);
  const parentSpanId =
    ownSessionId === null
      ? null
      : (nesting.sessionById.get(ownSessionId)?.parentSpanId ?? null);
  const parentSpan =
    parentSpanId === null ? undefined : nesting.spanById.get(parentSpanId);
  if (parentSpan === undefined || hopsLeft === 0) return turnId;
  return climbToRootTurn({
    turnId: parentSpan.turnId,
    sessionId: parentSpan.sessionId,
    nesting,
    hopsLeft: hopsLeft - 1,
  });
}

// Incidents are told against the candidate's own prompts, so a sub-agent's row
// belongs to the prompt whose turn launched it.
/** The top-level turn a row sits under, climbing sub-agent launches; null when it has none. */
export function toRootTurnId(lookup: RootTurnLookup): string | null {
  return climbToRootTurn({ ...lookup, hopsLeft: CAPTURE_MAX_SUBAGENT_DEPTH });
}

/** The record's turns the candidate prompted directly, not a sub-agent's. */
export function listTopLevelTurns(inputs: SteeringInputs): AgentTurnRow[] {
  return inputs.record.turns.filter(
    (turn) =>
      (inputs.nesting.sessionById.get(turn.sessionId)?.parentSpanId ?? null) ===
      null,
  );
}

// The record orders spans by start, then id, so the result is in run order.
/** A top-level turn's verify spans in run order, its sub-agents' included. */
export function listTurnVerifySpans({
  turnId,
  spans,
  nesting,
}: ListTurnVerifySpansInput): AgentSpanRow[] {
  return spans.filter(
    (span) =>
      span.verificationCategory !== null &&
      toRootTurnId({
        turnId: span.turnId,
        sessionId: span.sessionId,
        nesting,
      }) === turnId,
  );
}

/** When a code change happened: when it resolved, else when it was proposed; null when neither is known. */
export function toCodeChangeTime(change: CodeChangeRow): Date | null {
  return change.resolvedAt ?? change.proposedAt;
}

/** A loaded body redacted and capped for an incident's evidence; null when absent. */
export function toBodyExcerpt({
  bodies,
  sha256,
  maxChars,
}: BodyExcerptInput): string | null {
  const body = sha256 === null ? undefined : bodies.get(sha256);
  return body === undefined ? null : toCappedText({ value: body, maxChars });
}

// Capped by lines, then each line by characters, so one minified line can't
// spend the whole budget.
/** The head of a loaded patch, redacted, for an incident's evidence; null when absent or empty. */
export function toPatchExcerpt({
  bodies,
  sha256,
}: PatchExcerptInput): string | null {
  const patch = sha256 === null ? undefined : bodies.get(sha256);
  if (patch === undefined || patch.trim() === "") return null;
  return patch
    .split("\n")
    .slice(0, EVAL_INCIDENT_PATCH_EXCERPT_LINES)
    .map((line) =>
      toCappedText({
        value: line,
        maxChars: EVAL_INCIDENT_PATCH_LINE_MAX_CHARS,
      }),
    )
    .join("\n");
}

// Stripped before the cap, since a launcher's wrapper alone can outrun the
// budget and leave none of the candidate's own words.
function toPromptExcerpt({
  bodies,
  sha256,
}: Pick<BodyExcerptInput, "bodies" | "sha256">): string | null {
  const prompt = sha256 === null ? undefined : bodies.get(sha256);
  return prompt === undefined
    ? null
    : toCappedText({
        value: stripPromptWrappers(prompt),
        maxChars: EVAL_INCIDENT_PROMPT_EXCERPT_CHARS,
      });
}

// The record orders turns by start, then id; a sub-agent's turns sit in its own
// session, so a top-level session's next turn is the candidate's next prompt.
/** The first turn in a session that started after a time, or null. */
function findNextPrompt({
  turns,
  sessionId,
  after,
}: FindNextPromptInput): AgentTurnRow | null {
  return (
    turns.find(
      (turn) => turn.sessionId === sessionId && turn.startedAt > after,
    ) ?? null
  );
}

// The window runs from the moment to the candidate's next prompt, or to the
// session's end when none followed; never before the moment itself.
/** Where an incident sits: its top-level turn's prompt, the next prompt, and the window's end. */
export function toIncidentTurnContext({
  inputs,
  turnId,
  at,
}: IncidentTurnContextInput): IncidentTurnContext {
  const turn =
    turnId === null ? undefined : inputs.nesting.turnById.get(turnId);
  if (turn === undefined) {
    return {
      base: {
        turnKey: null,
        sessionKey: null,
        promptOrdinal: null,
        promptExcerpt: null,
        nextPromptExcerpt: null,
        nextPromptAt: null,
      },
      sessionId: null,
      endedAt: at,
      nextPrompt: null,
    };
  }
  const nextPrompt = findNextPrompt({
    turns: inputs.record.turns,
    sessionId: turn.sessionId,
    after: turn.startedAt,
  });
  const windowEnd =
    nextPrompt?.startedAt ??
    inputs.nesting.sessionById.get(turn.sessionId)?.endedAt ??
    turn.endedAt ??
    at;
  return {
    base: {
      turnKey: toCaptureKey({
        kind: CaptureEvidenceKeyKind.Event,
        id: turn.id,
      }),
      sessionKey: toCaptureKey({
        kind: CaptureEvidenceKeyKind.Session,
        id: turn.sessionId,
      }),
      promptOrdinal: turn.ordinal,
      promptExcerpt: toPromptExcerpt({
        bodies: inputs.bodies,
        sha256: turn.promptSha256,
      }),
      nextPromptExcerpt:
        nextPrompt === null
          ? null
          : toPromptExcerpt({
              bodies: inputs.bodies,
              sha256: nextPrompt.promptSha256,
            }),
      nextPromptAt: nextPrompt?.startedAt.toISOString() ?? null,
    },
    sessionId: turn.sessionId,
    endedAt: windowEnd > at ? windowEnd : at,
    nextPrompt,
  };
}

// Only a tool call carries a command and an output tail.
function toCommand(span: AgentSpanRow): string | null {
  return span.detail.kind === AgentSpanKind.ToolCall
    ? readStringField(span.detail.input, "command")
    : null;
}

/** A failed verify span as an incident cites it; null for a span that isn't a verify run. */
export function toVerifyFailure(
  span: AgentSpanRow,
): EvalIncidentVerifyFailure | null {
  if (span.verificationCategory === null) return null;
  const command = toCommand(span);
  return {
    spanKey: toCaptureKey({ kind: CaptureEvidenceKeyKind.Event, id: span.id }),
    category: span.verificationCategory,
    command:
      command === null
        ? null
        : toCappedText({
            value: command,
            maxChars: EVAL_INCIDENT_COMMAND_MAX_CHARS,
          }),
    outputTail:
      span.detail.kind === AgentSpanKind.ToolCall &&
      span.detail.outputTail !== null
        ? toCappedText({
            value: span.detail.outputTail,
            maxChars: CAPTURE_OUTPUT_TAIL_CHARS,
          })
        : null,
  };
}

/** The top-level session a span's prompt was typed into. */
function toRootSessionId({ inputs, span }: RootSessionInput): string {
  const rootTurnId = toRootTurnId({
    turnId: span.turnId,
    sessionId: span.sessionId,
    nesting: inputs.nesting,
  });
  return (
    (rootTurnId === null
      ? undefined
      : inputs.nesting.turnById.get(rootTurnId)?.sessionId) ?? span.sessionId
  );
}

// The record ends where the session did, so any later pass is before its end.
/** Whether the same check, run the same way, later passed in the same session. */
export function isVerifyFailureResolved({
  inputs,
  failure,
}: VerifyFailureResolvedInput): boolean {
  const command = toCommand(failure);
  const sessionId = toRootSessionId({ inputs, span: failure });
  return inputs.record.spans.some(
    (span) =>
      span.outcome === AgentSpanOutcome.Succeeded &&
      span.verificationCategory === failure.verificationCategory &&
      span.startedAt > failure.startedAt &&
      toCommand(span) === command &&
      toRootSessionId({ inputs, span }) === sessionId,
  );
}
