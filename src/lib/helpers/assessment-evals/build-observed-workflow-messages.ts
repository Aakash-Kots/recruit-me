import {
  ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM,
  ASSESSMENT_EVAL_UNTRUSTED_MESSAGE_LINE,
  OBSERVED_WORKFLOW_DIMENSIONS,
  OBSERVED_WORKFLOW_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { RECORDING_GAP_REASON_LABELS } from "@/lib/constants/assessment-recordings";
import {
  DECISION_POINT_SOURCE_LABELS,
  OBSERVED_ACTIVITY_LABELS,
  RECORDING_OBSERVATION_JUDGE_INPUT_CHARS,
} from "@/lib/constants/recording-observations";
import { MessageRole } from "@/lib/enums/ai";
import { buildEvalSystemTurn } from "@/lib/helpers/assessment-evals/build-eval-system-turn";
import { renderEvidenceKeyRetry } from "@/lib/helpers/assessment-evals/render-evidence-key-retry";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { quoteUntrustedText } from "@/lib/helpers/common/quote-untrusted-text";
import { renderObservedWorkflowMetrics } from "@/lib/helpers/recording-observations/render-observed-workflow-metrics";
import type {
  BuildObservedWorkflowMessagesInput,
  EvidenceKeyJudgeMessages,
} from "@/lib/types/assessment-evals";
import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import type {
  StoredObservedDecision,
  StoredTimeline,
  StoredWindowObservation,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgeLine = {
  key: string;
  atMs: number;
  text: string;
};

type KeptLines = {
  keys: ReadonlySet<string>;
  chars: number;
  isFull: boolean;
};

type RenderCoverageInput = {
  gaps: readonly StampedRecordingGap[];
  droppedStepCount: number;
  droppedOtherCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OBSERVED_WORKFLOW_INSTRUCTIONS = [
  "You review how a candidate actually worked during a timed coding assessment, from what was seen in their screen recording: how they oversaw their AI agent, how they checked its work, how they researched and got oriented, and how they kept focus. You never see the footage or the code: earlier model calls watched the recording window by window and wrote down what they saw, and you read those observations.",
  "Grade agent oversight from <decisions>, not from the narrative in <timeline> or <observations>. A decision whose review is unobserved is unknown, never evidence of a rubber stamp.",
  "If the brief made agent use optional and little or none was observed, do not mark agent oversight down for it: rate it on what exists and say little agent use was observed in its rationale.",
  "When recording coverage is partial or windows went unobserved, grade with less confidence and say so in the summary.",
  "Never comment on the candidate's appearance, voice, accent, surroundings or anything personal seen on screen.",
].join(" ");

const OBSERVED_WORKFLOW_CITATION_CONTRACT = [
  `Every dimension, strength and concern cites 1 to ${ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM} evidence keys, each copied exactly from the [brackets] at the start of a line in <decisions> or <observations>, such as O:3.2. Write the key without the brackets.`,
  "- Cite O: keys only. <coverage>, <metrics> and <timeline> are context, never citable: a claim that leans on them cites the lines that show the behaviour.",
].join("\n");

const UNTRUSTED_MARKER = ">>> SCREEN RECORDING OBSERVATIONS (UNTRUSTED DATA) >>>";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One observed decision as a line: what was asked, how fast, and what the footage showed. */
function renderDecision(decision: StoredObservedDecision): JudgeLine {
  const subject = [
    DECISION_POINT_SOURCE_LABELS[decision.source],
    ...(decision.toolName === null ? [] : [quoteUntrustedText(decision.toolName)]),
    ...decision.paths.map(quoteUntrustedText),
  ].join(" ");
  const answer =
    decision.latencyMs === null
      ? "never answered in the window"
      : `answered after ${formatDurationMs(decision.latencyMs)}${decision.truncated ? " (past the window's end)" : ""}`;
  return {
    key: decision.key,
    atMs: Date.parse(decision.askedAt),
    text: [
      `[${decision.key}] ${decision.askedAt}`,
      subject,
      answer,
      ...(decision.telemetryOutcome === null ? [] : [`telemetry ${decision.telemetryOutcome}`]),
      `review ${decision.reviewDepth ?? "unobserved"}`,
      `outcome ${decision.outcome}`,
      ...(decision.onScreen === null ? [] : [`on screen ${quoteUntrustedText(decision.onScreen)}`]),
    ].join("  "),
  };
}

/** Every step as a line, in recording order. */
function renderSteps(observations: readonly StoredWindowObservation[]): JudgeLine[] {
  return observations.flatMap((observation) =>
    observation.steps.map((step) => ({
      key: step.key,
      atMs: Date.parse(step.startedAt),
      text: `[${step.key}] ${step.startedAt} → ${step.endedAt}  ${step.app}  ${OBSERVED_ACTIVITY_LABELS[step.activity]}  ${quoteUntrustedText(step.description)}`,
    })),
  );
}

/** Every unhooked agent moment, said-aloud note and notable moment as a line. */
function renderNotes(observations: readonly StoredWindowObservation[]): JudgeLine[] {
  return observations.flatMap((observation) => [
    ...observation.unhookedAgentMoments.map((moment) => ({
      key: moment.key,
      atMs: Date.parse(moment.at),
      text: `[${moment.key}] ${moment.at}  agent seen on screen only, no hook reported it  tool ${quoteUntrustedText(moment.tool)}  review ${moment.reviewDepth}  ${quoteUntrustedText(moment.description)}`,
    })),
    ...observation.saidAloud.map((note) => ({
      key: note.key,
      atMs: Date.parse(note.at),
      text: `[${note.key}] ${note.at}  said aloud  ${quoteUntrustedText(note.note)}`,
    })),
    ...observation.notable.map((note) => ({
      key: note.key,
      atMs: Date.parse(note.at),
      text: `[${note.key}] ${note.at}  notable  ${quoteUntrustedText(note.note)}`,
    })),
  ]);
}

/** The recording gaps and what was left out for length; windows and coverage are in <metrics>. */
function renderCoverage({
  gaps,
  droppedStepCount,
  droppedOtherCount,
}: RenderCoverageInput): string[] {
  return [
    "<coverage>",
    ...(gaps.length === 0
      ? ["No recording gaps."]
      : gaps.map(
          (gap) =>
            `Recording gap ${gap.startedAt} → ${gap.endedAt} (${formatDurationMs(Date.parse(gap.endedAt) - Date.parse(gap.startedAt))}): ${RECORDING_GAP_REASON_LABELS[gap.reason]}.`,
        )),
    `Steps left out for length: ${droppedStepCount}.`,
    `Decisions and notes left out for length: ${droppedOtherCount}.`,
    "</coverage>",
  ];
}

/** The phase timeline as context lines, or a note that none was stored. */
function renderTimeline(timeline: StoredTimeline | null): string[] {
  return [
    "<timeline>",
    ...(timeline === null || timeline.phases.length === 0
      ? ["none"]
      : timeline.phases.map(
          (phase) =>
            `${phase.startedAt} → ${phase.endedAt}  ${quoteUntrustedText(phase.title)}: ${quoteUntrustedText(phase.summary)}  (steps ${phase.observationKeys.join(", ")})`,
        )),
    "</timeline>",
  ];
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Past the cap, steps go first, since decisions are what agent oversight is
// graded on; only the lines rendered are citable.
/** The conversation the observed-workflow judge answers, and every key it was shown. */
export function buildObservedWorkflowMessages({
  inputs,
  retry,
}: BuildObservedWorkflowMessagesInput): EvidenceKeyJudgeMessages {
  const system = buildEvalSystemTurn({
    instructions: OBSERVED_WORKFLOW_INSTRUCTIONS,
    promptVersion: OBSERVED_WORKFLOW_PROMPT_VERSION,
    dimensions: OBSERVED_WORKFLOW_DIMENSIONS,
    briefTitle: inputs.briefTitle,
    briefBody: inputs.briefBody,
    citationContract: OBSERVED_WORKFLOW_CITATION_CONTRACT,
    untrustedDataLine: ASSESSMENT_EVAL_UNTRUSTED_MESSAGE_LINE,
  });

  const decisionLines = inputs.observations.flatMap((observation) =>
    observation.decisions.map(renderDecision),
  );
  const noteLines = renderNotes(inputs.observations);
  const stepLines = renderSteps(inputs.observations);
  const keptKeys = [...decisionLines, ...noteLines, ...stepLines].reduce<KeptLines>(
    (kept, line) =>
      kept.isFull || kept.chars + line.text.length + 1 > RECORDING_OBSERVATION_JUDGE_INPUT_CHARS
        ? { ...kept, isFull: true }
        : {
            keys: new Set([...kept.keys, line.key]),
            chars: kept.chars + line.text.length + 1,
            isFull: false,
          },
    { keys: new Set(), chars: 0, isFull: false },
  ).keys;
  const isKept = (line: JudgeLine): boolean => keptKeys.has(line.key);
  const keptDecisions = decisionLines.filter(isKept);
  const keptObservations = [...noteLines, ...stepLines]
    .filter(isKept)
    .toSorted((left, right) => left.atMs - right.atMs);

  const user = [
    ...(retry === null ? [] : renderEvidenceKeyRetry(retry)),
    ...renderCoverage({
      gaps: inputs.gaps,
      droppedStepCount: stepLines.filter((line) => !isKept(line)).length,
      droppedOtherCount: [...decisionLines, ...noteLines].filter((line) => !isKept(line)).length,
    }),
    renderObservedWorkflowMetrics(inputs.metrics),
    UNTRUSTED_MARKER,
    ...renderTimeline(inputs.timeline),
    "<decisions>",
    ...(keptDecisions.length === 0 ? ["none observed"] : keptDecisions.map((line) => line.text)),
    "</decisions>",
    "<observations>",
    ...keptObservations.map((line) => line.text),
    "</observations>",
  ].join("\n");

  return {
    messages: [
      { role: MessageRole.System, content: system },
      { role: MessageRole.User, content: user },
    ],
    shownKeys: new Set(keptKeys),
  };
}
