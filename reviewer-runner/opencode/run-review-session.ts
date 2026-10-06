import {
  type AssistantMessage,
  createOpencodeClient,
  createOpencodeServer,
  type OpencodeClient,
} from "@opencode-ai/sdk/v2";
import { ASSESSMENT_EVAL_CITATION_ATTEMPTS } from "@/lib/constants/assessment-evals";
import {
  CODE_REVIEW_OPENCODE_AGENT,
  CODE_REVIEW_OPENCODE_START_TIMEOUT_MS,
} from "@/lib/constants/code-review";
import { EvalRunBudgetExhaustedError } from "@/lib/errors/assessment-evals";
import {
  CodeReviewRunnerError,
  CodeReviewSlotTimedOutError,
} from "@/lib/errors/code-review";
import { buildCodeReviewRetryPrompt } from "@/lib/helpers/assessment-evals/build-code-review-retry-prompt";
import { verifyCodeLineCitations } from "@/lib/helpers/assessment-evals/verify-code-line-citations";
import { clampCodeReviewAnswer } from "@/lib/helpers/code-review/clamp-code-review-answer";
import { listCitedCodePaths } from "@/lib/helpers/code-review/list-cited-code-paths";
import { readCodeCriterionAnswers } from "@/lib/helpers/code-review/read-code-criterion-answers";
import { toReviewScopeFiles } from "@/lib/helpers/code-review/to-review-scope-files";
import {
  buildCodeEvalAgentOutputSchema,
  type CodeReviewCitedFiles,
  type CodeReviewJob,
} from "@/lib/schemas";
import type { CodeReviewRetryFeedback } from "@/lib/types/assessment-evals";
import { loadCitedFiles } from "../scope/load-cited-files.ts";
import type { ReviewScope } from "../scope/list-review-scope.ts";
import { buildSlotConfig } from "./build-slot-config.ts";
import {
  type ExtractedReviewAnswer,
  extractReviewAnswer,
} from "./extract-review-answer.ts";
import { readSessionStats } from "./read-session-stats.ts";
import type { SessionMessage } from "./session-message.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RunReviewSessionInput = {
  /** The repo's real path; OpenCode is started from it. */
  repo: string;
  systemFile: string;
  port: number;
  job: CodeReviewJob;
  /** The opening turn: the job's user prompt with the scope appended. */
  userPrompt: string;
  scope: ReviewScope;
};

/** One review session's final answer, unverified, with the files it cites and how far it went. */
export type ReviewSessionResult = {
  output: unknown;
  citedFiles: CodeReviewCitedFiles;
  attempts: number;
  steps: number;
  wasCapped: boolean;
  openedPaths: string[];
};

type TurnDriver = {
  client: OpencodeClient;
  sessionID: string;
  job: CodeReviewJob;
  deadlineMs: number;
};

type RunTurnInput = {
  driver: TurnDriver;
  text: string;
  withTools: boolean;
};

type Turn = {
  messages: SessionMessage[];
  wasCapped: boolean;
};

type AnsweredTurn = ExtractedReviewAnswer & {
  wasCapped: boolean;
};

type CheckAnswerInput = {
  answered: ExtractedReviewAnswer;
  repo: string;
  scope: ReviewScope;
  /** The attempt's pinned criterion ids, each of which needs an answer. */
  criterionIds: readonly string[];
  /** The task type's profile dimensions, which the answer must grade exactly. */
  dimensionKeys: CodeReviewJob["dimensionKeys"];
};

type AnswerCheck = {
  output: unknown;
  citedFiles: CodeReviewCitedFiles;
  feedback: CodeReviewRetryFeedback;
  isAccepted: boolean;
};

type AssistantError = NonNullable<AssistantMessage["error"]>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TURN_POLL_MS = 2_000;

// OpenCode's step cap only asks for a text reply and leaves the tools on, so a
// model that ignores it is aborted this many steps past the cap.
const STEP_CAP_GRACE = 5;

// An idle session with no reply to a sent turn has dropped it; stop waiting.
const IDLE_POLLS_WITHOUT_REPLY = 10;

// Every tool the reviewer's permissions leave visible; the rest are hidden already.
const TOOLS_OFF: Record<string, boolean> = {
  read: false,
  grep: false,
  glob: false,
};

const ANSWER_REMINDER =
  "Reply with exactly one ```json block holding your whole answer, matching the schema you were given.";

const ANSWER_NOW_PROMPT = `You are out of steps. Answer now from what you have already read, without calling any tools. ${ANSWER_REMINDER}`;

const NO_ANSWER_ISSUE = "No JSON answer was found in your reply.";

const UNPARSEABLE_ANSWER_ISSUE =
  "Your ```json block is not valid JSON; check every bracket, comma and escaped quote. The parser said:";

const BUDGET_EXHAUSTED_CODE = new EvalRunBudgetExhaustedError().code;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Why a turn's reply held no answer, in the words the next turn shows the agent. */
function describeMissingAnswer(parseError: string | null): string {
  return parseError === null
    ? NO_ANSWER_ISSUE
    : `${UNPARSEABLE_ANSWER_ISSUE} ${parseError}`;
}

/** Every message in the session so far. */
async function listMessages({
  client,
  sessionID,
}: TurnDriver): Promise<SessionMessage[]> {
  const response = await client.session.messages(
    { sessionID },
    { throwOnError: true },
  );
  return response.data;
}

/** How many model calls a turn made. */
function countSteps(messages: readonly SessionMessage[]): number {
  return messages
    .flatMap((message) => message.parts)
    .filter((part) => part.type === "step-start").length;
}

/** Whether a message is an assistant reply OpenCode has finished writing. */
function isFinishedReply({ info }: SessionMessage): boolean {
  return (
    info.role === "assistant" &&
    (info.time.completed !== undefined || info.error !== undefined)
  );
}

/** The last error an assistant message in a turn ended with, if any. */
function findTurnError(
  messages: readonly SessionMessage[],
): AssistantError | undefined {
  return messages
    .flatMap(({ info }) =>
      info.role === "assistant" && info.error !== undefined ? [info.error] : [],
    )
    .at(-1);
}

// The proxy answers a spent budget with 402 and a code no retry can fix, so
// OpenCode surfaces it as a non-retryable API error on the reply.
/** The typed error a failed turn maps to: budget exhausted, or a runner failure. */
function toSessionError(error: AssistantError): Error {
  const isBudgetExhausted =
    error.name === "APIError" &&
    (error.data.statusCode === 402 ||
      (error.data.responseBody?.includes(BUDGET_EXHAUSTED_CODE) ?? false));
  return isBudgetExhausted
    ? new EvalRunBudgetExhaustedError()
    : new CodeReviewRunnerError(`${error.name}: ${JSON.stringify(error.data)}`);
}

/** Send one turn and wait for OpenCode to finish it, aborting at the deadline or far past the step cap. */
async function runTurn({
  driver,
  text,
  withTools,
}: RunTurnInput): Promise<Turn> {
  const { client, sessionID, job, deadlineMs } = driver;
  const before = new Set(
    (await listMessages(driver)).map((message) => message.info.id),
  );
  await client.session.promptAsync(
    {
      sessionID,
      agent: CODE_REVIEW_OPENCODE_AGENT,
      ...(withTools ? {} : { tools: TOOLS_OFF }),
      parts: [{ type: "text", text }],
    },
    { throwOnError: true },
  );

  let wasAborted = false;
  let idlePolls = 0;
  for (;;) {
    if (Date.now() >= deadlineMs) {
      await client.session.abort({ sessionID });
      throw new CodeReviewSlotTimedOutError();
    }
    await Bun.sleep(TURN_POLL_MS);

    const [statuses, messages] = await Promise.all([
      client.session.status({}, { throwOnError: true }),
      listMessages(driver),
    ]);
    const turn = messages.filter((message) => !before.has(message.info.id));
    const steps = countSteps(turn);
    const status = statuses.data[sessionID];

    if (status !== undefined && status.type !== "idle") {
      idlePolls = 0;
      if (!wasAborted && steps > job.maxSteps + STEP_CAP_GRACE) {
        wasAborted = true;
        await client.session.abort({ sessionID }, { throwOnError: true });
      }
      continue;
    }
    if (turn.some(isFinishedReply)) {
      return { messages: turn, wasCapped: wasAborted || steps >= job.maxSteps };
    }
    idlePolls += 1;
    if (idlePolls >= IDLE_POLLS_WITHOUT_REPLY) {
      throw new CodeReviewRunnerError("The agent went idle without replying");
    }
  }
}

// A turn that ends without an answer gets one more, tools off, so an agent that
// read everything but never wrote its answer still produces one. One whose JSON
// did not parse is told why, since "no answer" alone gets the same JSON back.
/** Run one answer attempt, with a tools-off follow-up when it ends without an answer. */
async function runAnswerTurn({
  driver,
  text,
  withTools,
}: RunTurnInput): Promise<AnsweredTurn> {
  const turn = await runTurn({ driver, text, withTools });
  const answered = extractReviewAnswer(turn.messages);
  if (answered.answer !== undefined)
    return { ...answered, wasCapped: turn.wasCapped };

  const turnError = findTurnError(turn.messages);
  const failure = turnError === undefined ? null : toSessionError(turnError);
  if (failure instanceof EvalRunBudgetExhaustedError) throw failure;
  if (!withTools) {
    if (failure !== null) throw failure;
    return { ...answered, wasCapped: turn.wasCapped };
  }

  const followUp =
    answered.parseError === null
      ? ANSWER_NOW_PROMPT
      : `${describeMissingAnswer(answered.parseError)}\nAnswer again without calling any tools. ${ANSWER_REMINDER}`;
  const answerNow = await runTurn({ driver, text: followUp, withTools: false });
  const lateAnswered = extractReviewAnswer(answerNow.messages);
  const lateError = findTurnError(answerNow.messages);
  if (lateAnswered.answer === undefined && lateError !== undefined) {
    throw toSessionError(lateError);
  }
  return { ...lateAnswered, wasCapped: turn.wasCapped || answerNow.wasCapped };
}

// Over-long prose and quotes are clamped rather than sent back, so a retry is
// only spent on what the agent must actually fix.
/** Check an answer's shape and citations, loading the head files it cites. */
async function checkAnswer({
  answered,
  repo,
  scope,
  criterionIds,
  dimensionKeys,
}: CheckAnswerInput): Promise<AnswerCheck> {
  const noFeedback: CodeReviewRetryFeedback = {
    rejected: [],
    uncitedDimensions: [],
    uncitedCriteria: [],
    missingCriteria: [],
    schemaIssues: [],
  };
  if (answered.answer === undefined) {
    return {
      output: undefined,
      citedFiles: {},
      feedback: {
        ...noFeedback,
        schemaIssues: [describeMissingAnswer(answered.parseError)],
      },
      isAccepted: false,
    };
  }

  const answer = clampCodeReviewAnswer(answered.answer);

  const parsed = buildCodeEvalAgentOutputSchema({ dimensionKeys }).safeParse(
    answer,
  );
  if (!parsed.success) {
    return {
      output: answer,
      citedFiles: {},
      feedback: {
        ...noFeedback,
        schemaIssues: parsed.error.issues.map(
          (issue) => `${issue.path.join(".") || "answer"}: ${issue.message}`,
        ),
      },
      isAccepted: false,
    };
  }

  const criteriaRead = readCodeCriterionAnswers({ answer, criterionIds });
  const citedFiles = await loadCitedFiles({
    repo,
    paths: listCitedCodePaths(parsed.data, criteriaRead.answers),
    changedRanges: scope.changedRanges,
  });
  const verification = verifyCodeLineCitations({
    output: parsed.data,
    criteria: criteriaRead.answers,
    files: toReviewScopeFiles(citedFiles),
    scopePaths: new Set(scope.scopePaths),
  });
  return {
    output: answer,
    citedFiles,
    feedback: {
      ...noFeedback,
      rejected: verification.rejected,
      uncitedDimensions: verification.uncitedDimensions,
      uncitedCriteria: verification.uncitedCriteria,
      missingCriteria: criteriaRead.missingIds,
      schemaIssues: criteriaRead.issues,
    },
    isAccepted:
      verification.uncitedDimensions.length === 0 &&
      verification.uncitedCriteria.length === 0 &&
      criteriaRead.missingIds.length === 0 &&
      criteriaRead.issues.length === 0,
  };
}

// Retries run in the same session so the agent keeps what it read. A retry that
// fails keeps the previous answer, which the server verifies like any other.
/** Drive one OpenCode review to an answer, retrying once on schema or citation failures. */
export async function runReviewSession({
  repo,
  systemFile,
  port,
  job,
  userPrompt,
  scope,
}: RunReviewSessionInput): Promise<ReviewSessionResult> {
  const server = await createOpencodeServer({
    hostname: "127.0.0.1",
    port,
    timeout: CODE_REVIEW_OPENCODE_START_TIMEOUT_MS,
    config: buildSlotConfig({
      systemFile,
      maxSteps: job.maxSteps,
      model: job.model,
    }),
  });

  try {
    const client = createOpencodeClient({
      baseUrl: server.url,
      directory: repo,
    });
    const session = await client.session.create(
      { title: `Review ${job.runId}` },
      { throwOnError: true },
    );
    const driver: TurnDriver = {
      client,
      sessionID: session.data.id,
      job,
      deadlineMs: Date.parse(job.deadlineAt),
    };

    let prompt = userPrompt;
    let wasCapped = false;
    let attempts = 0;
    let lastCheck: AnswerCheck | null = null;
    while (attempts < ASSESSMENT_EVAL_CITATION_ATTEMPTS) {
      attempts += 1;
      let answered: AnsweredTurn;
      try {
        answered = await runAnswerTurn({
          driver,
          text: prompt,
          withTools: !wasCapped,
        });
      } catch (error) {
        if (lastCheck?.output === undefined) throw error;
        break;
      }
      wasCapped = wasCapped || answered.wasCapped;
      lastCheck = await checkAnswer({
        answered,
        repo,
        scope,
        criterionIds: job.criterionIds,
        dimensionKeys: job.dimensionKeys,
      });
      if (lastCheck.isAccepted) break;
      prompt = `${buildCodeReviewRetryPrompt(lastCheck.feedback)}\n${ANSWER_REMINDER}`;
    }

    if (lastCheck?.output === undefined) {
      const [reason] = lastCheck?.feedback.schemaIssues ?? [];
      throw new CodeReviewRunnerError(
        reason === undefined
          ? "The agent returned no answer"
          : `The agent returned no answer. ${reason}`,
      );
    }
    const stats = readSessionStats({
      messages: await listMessages(driver),
      repo,
    });
    return {
      output: lastCheck.output,
      citedFiles: lastCheck.citedFiles,
      attempts,
      steps: stats.steps,
      wasCapped,
      openedPaths: stats.openedPaths,
    };
  } finally {
    server.close();
  }
}
