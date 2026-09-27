import { ASSESSMENT_EVAL_AI_SHORT_PROMPT_CHARS } from "@/lib/constants/assessment-evals";
import { ClaudePermissionMode } from "@/lib/enums/harness";
import { AssessmentSessionEventKind, WorkbenchToolKind } from "@/lib/enums/workbench";
import type {
  AiCollaborationSessionTurnFeatures,
  AiCollaborationTurnFeatureSummary,
  AiCollaborationTurnFeatures,
} from "@/lib/types/assessment-evals";
import type { ReasoningSliceEvent } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PromptEvent = Extract<
  ReasoningSliceEvent,
  { kind: AssessmentSessionEventKind.PromptSubmitted }
>;

type TerminalCommandEvent = Extract<
  ReasoningSliceEvent,
  { kind: AssessmentSessionEventKind.TerminalCommandExecuted }
>;

// One prompt and everything its session did until the session's next prompt.
type Turn = {
  prompt: PromptEvent;
  events: ReasoningSliceEvent[];
};

type SummarizeSessionInput = {
  agentSessionId: string;
  prompts: PromptEvent[];
  sessionEvents: ReasoningSliceEvent[];
  /** The candidate's own terminal commands during this session's turns. */
  commands: TerminalCommandEvent[];
  worktreeEventsById: ReadonlyMap<string, ReasoningSliceEvent[]>;
  promptsByWorktreeId: ReadonlyMap<string, PromptEvent[]>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// What a candidate does, outside the agent, that shows they looked at its work.
const CHECK_EVENT_KINDS: ReadonlySet<AssessmentSessionEventKind> = new Set([
  AssessmentSessionEventKind.DiffFileViewed,
  AssessmentSessionEventKind.DiffPanelDwell,
  AssessmentSessionEventKind.TerminalCommandExecuted,
  AssessmentSessionEventKind.FileSaved,
]);

const EDIT_TOOL_KINDS: ReadonlySet<WorkbenchToolKind> = new Set([
  WorkbenchToolKind.FileEdit,
  WorkbenchToolKind.FileWrite,
]);

const FILE_REFERENCE_PATTERN =
  /\b[\w-]+\.(?:[cm]?[jt]sx?|py|go|rs|java|kt|rb|php|cs|swift|json|ya?ml|toml|md|css|scss|html|sql|sh|env)\b|\b(?:src|app|lib|tests?|server|packages|workers|scripts)\/[\w./-]+/i;

const PLAN_REQUEST_PATTERN = /\bplan\b/i;

const CODE_BLOCK_MARKER = "```";

const VERIFY_COMMAND_PATTERN =
  /\b(?:test|tests|vitest|jest|pytest|mocha|build|lint|eslint|biome|tsc|typecheck|check|cargo|go vet)\b/i;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The middle value of a list of numbers, rounded, or 0 for an empty list. */
function computeMedian(values: readonly number[]): number {
  const sorted = values.toSorted((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return 0;
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
}

// A command answers the agent turn most recently asked for in its worktree; one
// run before any prompt answers no turn and belongs to no session.
/** The candidate's terminal commands grouped by the session whose turn each ran in. */
function attributeCommands(
  commands: readonly TerminalCommandEvent[],
  promptsByWorktreeId: ReadonlyMap<string, PromptEvent[]>,
): Map<string, TerminalCommandEvent[]> {
  const owned = commands.flatMap((command) => {
    const owner = (promptsByWorktreeId.get(command.worktreeId) ?? []).findLast(
      (prompt) => prompt.occurredAt.getTime() <= command.occurredAt.getTime(),
    );
    return owner === undefined ? [] : [{ command, agentSessionId: owner.agentSessionId }];
  });
  return new Map(
    [...Map.groupBy(owned, (entry) => entry.agentSessionId)].map(([agentSessionId, entries]) => [
      agentSessionId,
      entries.map((entry) => entry.command),
    ]),
  );
}

// An edit turn is checked when, between the agent's last edit and the next prompt
// to any agent in that worktree, the candidate read a diff, ran a command or saved.
/** Whether the candidate looked at a turn's last agent edit before prompting again. */
function isEditChecked(
  turn: Turn,
  lastEditAt: number,
  input: SummarizeSessionInput,
): boolean {
  const worktreeId = turn.prompt.worktreeId;
  const nextPromptAt =
    (input.promptsByWorktreeId.get(worktreeId) ?? [])
      .find((prompt) => prompt.occurredAt.getTime() > lastEditAt)
      ?.occurredAt.getTime() ?? Number.POSITIVE_INFINITY;
  return (input.worktreeEventsById.get(worktreeId) ?? []).some((event) => {
    const time = event.occurredAt.getTime();
    return CHECK_EVENT_KINDS.has(event.kind) && time >= lastEditAt && time < nextPromptAt;
  });
}

/** Every turn-level count for one prompted session. */
function summarizeSession(input: SummarizeSessionInput): AiCollaborationSessionTurnFeatures {
  const { agentSessionId, prompts, sessionEvents } = input;
  const turns = prompts.map<Turn>((prompt, index) => {
    const startsAt = prompt.occurredAt.getTime();
    const endsAt = prompts[index + 1]?.occurredAt.getTime() ?? Number.POSITIVE_INFINITY;
    return {
      prompt,
      events: sessionEvents.filter((event) => {
        const time = event.occurredAt.getTime();
        return time >= startsAt && time < endsAt;
      }),
    };
  });

  const turnFlags = turns.map((turn) => {
    const edits = turn.events.filter(
      (event) =>
        event.kind === AssessmentSessionEventKind.AgentToolUsed &&
        EDIT_TOOL_KINDS.has(event.payload.toolKind) &&
        !event.payload.isError,
    );
    const lastEdit = edits.at(-1);
    return {
      isEdit: lastEdit !== undefined,
      isChecked:
        lastEdit !== undefined && isEditChecked(turn, lastEdit.occurredAt.getTime(), input),
      isInterrupted: turn.events.some(
        (event) =>
          event.kind === AssessmentSessionEventKind.AgentTurnInterrupted ||
          (event.kind === AssessmentSessionEventKind.AgentToolUsed &&
            event.payload.isInterrupt === true),
      ),
      isFailed: turn.events.some(
        (event) => event.kind === AssessmentSessionEventKind.AgentTurnFailed,
      ),
    };
  });

  const tools = sessionEvents.filter(
    (event) => event.kind === AssessmentSessionEventKind.AgentToolUsed,
  );

  return {
    agentSessionId,
    promptCount: prompts.length,
    medianPromptChars: computeMedian(prompts.map((prompt) => prompt.payload.charCount)),
    shortPromptCount: prompts.filter(
      (prompt) => prompt.payload.charCount <= ASSESSMENT_EVAL_AI_SHORT_PROMPT_CHARS,
    ).length,
    pastedPromptCount: prompts.filter(
      (prompt) =>
        prompt.payload.pastedCharCount > 0 || prompt.payload.text.includes(CODE_BLOCK_MARKER),
    ).length,
    fileNamingPromptCount: prompts.filter((prompt) =>
      FILE_REFERENCE_PATTERN.test(prompt.payload.text),
    ).length,
    planPromptCount: prompts.filter(
      (prompt) =>
        prompt.payload.permissionMode === ClaudePermissionMode.Plan ||
        PLAN_REQUEST_PATTERN.test(prompt.payload.text),
    ).length,
    editTurnCount: turnFlags.filter((flags) => flags.isEdit).length,
    checkedEditTurnCount: turnFlags.filter((flags) => flags.isChecked).length,
    interruptedTurnCount: turnFlags.filter((flags) => flags.isInterrupted).length,
    failedTurnCount: turnFlags.filter((flags) => flags.isFailed).length,
    agentToolCallCount: tools.length,
    agentToolErrorCount: tools.filter(
      (event) => event.kind === AssessmentSessionEventKind.AgentToolUsed && event.payload.isError,
    ).length,
    candidateCommandCount: input.commands.length,
    candidateVerifyCommandCount: input.commands.filter((command) =>
      VERIFY_COMMAND_PATTERN.test(command.payload.command),
    ).length,
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Counted over every turn of every prompted session with no model call, so the
// judge sees the whole assessment's shape even where no digest reaches.
/** Turn-level counts for each prompted session, in order of first prompt, and across all of them. */
export function summarizeAiCollaborationTurns(
  events: readonly ReasoningSliceEvent[],
): AiCollaborationTurnFeatureSummary {
  const ordered = events.toSorted(
    (left, right) =>
      left.occurredAt.getTime() - right.occurredAt.getTime() ||
      left.id.localeCompare(right.id),
  );
  const prompts = ordered.filter(
    (event): event is PromptEvent => event.kind === AssessmentSessionEventKind.PromptSubmitted,
  );
  const promptsByWorktreeId = Map.groupBy(prompts, (prompt) => prompt.worktreeId);
  // Candidate-side activity carries a worktree but never an agent session.
  const worktreeEvents = ordered.filter(
    (event) => event.agentSessionId === null && event.worktreeId !== null,
  );
  const worktreeEventsById = Map.groupBy(worktreeEvents, (event) => event.worktreeId ?? "");
  const commandsBySessionId = attributeCommands(
    worktreeEvents.filter(
      (event): event is TerminalCommandEvent =>
        event.kind === AssessmentSessionEventKind.TerminalCommandExecuted,
    ),
    promptsByWorktreeId,
  );
  const eventsBySessionId = Map.groupBy(ordered, (event) => event.agentSessionId);

  const sessions = [...Map.groupBy(prompts, (prompt) => prompt.agentSessionId)].map(
    ([agentSessionId, sessionPrompts]) =>
      summarizeSession({
        agentSessionId,
        prompts: sessionPrompts,
        sessionEvents: eventsBySessionId.get(agentSessionId) ?? [],
        commands: commandsBySessionId.get(agentSessionId) ?? [],
        worktreeEventsById,
        promptsByWorktreeId,
      }),
  );

  const sum = (pick: (features: AiCollaborationTurnFeatures) => number): number =>
    sessions.reduce((total, session) => total + pick(session), 0);
  return {
    sessions,
    totals: {
      promptCount: sum((features) => features.promptCount),
      medianPromptChars: computeMedian(prompts.map((prompt) => prompt.payload.charCount)),
      shortPromptCount: sum((features) => features.shortPromptCount),
      pastedPromptCount: sum((features) => features.pastedPromptCount),
      fileNamingPromptCount: sum((features) => features.fileNamingPromptCount),
      planPromptCount: sum((features) => features.planPromptCount),
      editTurnCount: sum((features) => features.editTurnCount),
      checkedEditTurnCount: sum((features) => features.checkedEditTurnCount),
      interruptedTurnCount: sum((features) => features.interruptedTurnCount),
      failedTurnCount: sum((features) => features.failedTurnCount),
      agentToolCallCount: sum((features) => features.agentToolCallCount),
      agentToolErrorCount: sum((features) => features.agentToolErrorCount),
      candidateCommandCount: sum((features) => features.candidateCommandCount),
      candidateVerifyCommandCount: sum((features) => features.candidateVerifyCommandCount),
    },
  };
}
