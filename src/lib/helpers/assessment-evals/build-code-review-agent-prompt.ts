import { z } from "zod/v4";
import {
  ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM,
  ASSESSMENT_EVAL_QUOTE_MAX_CHARS,
  ASSESSMENT_EVAL_QUOTE_MIN_CHARS,
  CODE_EVAL_DIMENSIONS,
  CODE_EVAL_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import {
  CODE_REVIEW_FINDING_MAX_WORDS,
  CODE_REVIEW_MAX_CITATION_LINES,
  CODE_REVIEW_OUTPUT_LIMITS,
  CODE_REVIEW_RATIONALE_MAX_WORDS,
  CODE_REVIEW_SCOPE_DIFF_PATH,
  CODE_REVIEW_UNTRUSTED_REPO_LINE,
  CODE_REVIEW_VERDICT_MAX_WORDS,
} from "@/lib/constants/code-review";
import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { CodeTaskType } from "@/lib/enums/assessments";
import { buildEvalSystemTurn } from "@/lib/helpers/assessment-evals/build-eval-system-turn";
import { renderCodeReviewAssessmentContext } from "@/lib/helpers/assessment-evals/render-code-review-assessment-context";
import { renderCodeTaskReference } from "@/lib/helpers/assessments/render-code-task-reference";
import {
  codeEvalAgentOutputSchema,
  codeEvalAgentOutputWithCriteriaSchema,
  type CodeTaskReferenceSnapshot,
  type SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type {
  BuildCodeReviewAgentPromptInput,
  CodeReviewAgentPrompt,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CODE_REVIEW_CITATION_CONTRACT = [
  `Every dimension, strength and concern cites 1 to ${ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM} places as { path, startLine, endLine, quote }.`,
  "- path is relative to the repository root. Lines are 1-based line numbers in the file as it is now, at HEAD.",
  `- A range is at most ${CODE_REVIEW_MAX_CITATION_LINES} lines and must include at least one line the candidate added or changed. Removed code cannot be cited: cite what replaced it, or the place where it is missing.`,
  `- quote is a verbatim run of ${ASSESSMENT_EVAL_QUOTE_MIN_CHARS} to ${ASSESSMENT_EVAL_QUOTE_MAX_CHARS} characters from inside those lines, without line numbers. Never paraphrase.`,
  "- Cite only files in the reviewable list. An absence is cited by pointing at the code that lacks it.",
].join("\n");

const CODE_REVIEW_LENGTH_RULES: readonly string[] = [
  `Summary: one verdict sentence of at most ${CODE_REVIEW_VERDICT_MAX_WORDS} words. Add one more sentence only if it changes the picture.`,
  `Each dimension rationale: one sentence of at most ${CODE_REVIEW_RATIONALE_MAX_WORDS} words.`,
  `Each strength and concern: one sentence of at most ${CODE_REVIEW_FINDING_MAX_WORDS} words, most important first. Say only what a hiring manager would act on; never restate the level or the rubric.`,
];

// The assessment's conditions change what a fair reading of the code is, so
// these sit beside the rules rather than in the shared ones.
const CODE_REVIEW_CALIBRATION = [
  "Calibration, using the <assessment> block in the opening turn:",
  "- Grade the quality of what was built. Never mark down scope left unbuilt; the time available may not have allowed it.",
  "- Under a time limit, expect pragmatic shortcuts. A shortcut the candidate acknowledged, in a comment, a TODO or the README, is not a defect; unacknowledged sloppiness still is.",
  "- If the work was collected when time ran out, do not treat an obviously unfinished final edit as a design choice.",
  "- The candidate answers for every line they submitted, whoever or whatever typed it. Grade AI-written code exactly like hand-written code.",
  "- Judge idioms against the conventions of the stated stack.",
].join("\n");

// Placed after the citation contract, so the exception for missed and not
// applicable reads as overriding its "every item cites" rule.
const CODE_REVIEW_CRITERIA_RULES = [
  "Success criteria rules:",
  "- Judge every criterion in <success_criteria> exactly once, by its id: met, partly_met, missed or not_applicable.",
  "- met and partly_met cite the changed code that meets the criterion, under the citation rules.",
  "- missed and not_applicable cite nothing, whatever the citation rules say: the rationale says what is absent, or why the criterion does not apply.",
  "- A README, comment or commit message claiming the work is done is not evidence.",
  "- Criteria never change a dimension level or the overall level. Scope left unbuilt is a missed criterion, never a lower level.",
].join("\n");

// The reference is where to look, never proof: the reviewer has no shell, and a
// candidate may fix the cause another way.
const CODE_REVIEW_REFERENCE_RULES = [
  "Reference rules:",
  "- <reference> is the assessment author's private answer key. The candidate never saw it.",
  "- Use it to know where to look and what a complete answer covers. The code is the only evidence; never credit or fault the candidate for the reference itself.",
  "- A fix or change different from the reference counts in full when it removes the same root cause or reaches the same goal.",
  "- Commands it lists were not run. Never report them as passing or failing.",
  "- Never quote or paraphrase the reference as a finding; cite the candidate's code.",
].join("\n");

const { $schema: _ignored, ...AGENT_OUTPUT_JSON_SCHEMA } = z.toJSONSchema(
  codeEvalAgentOutputSchema,
  { io: "output" },
);

const {
  $schema: _ignoredWithCriteria,
  ...AGENT_OUTPUT_WITH_CRITERIA_JSON_SCHEMA
} = z.toJSONSchema(codeEvalAgentOutputWithCriteriaSchema, { io: "output" });

// OpenCode 1.18 fails to list a session once any turn carries a `format`, so the
// answer is asked for as a fenced JSON block. Numbers in the answer format read
// as targets, so it points back at the word limits instead of naming any.
const CODE_REVIEW_ANSWER_FORMAT_PREAMBLE = [
  "Answer format:",
  "When you have read enough, reply with exactly one ```json block holding your whole answer and nothing after it.",
  "Write to the word limits in the rules. The schema's maxLength values are hard ceilings, not targets; anything past them is cut off.",
  "It must match this JSON schema:",
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** What the agent reviewer is and how it works, for a review starting from `baselineSha`. */
function renderInstructions(baselineSha: string): string {
  return [
    "You review the code a candidate wrote for a coding assessment. Its format and conditions are in the <assessment> block of the opening turn.",
    "You are inside their repository, checked out at their submitted commit.",
    `The assessment started from commit ${baselineSha}.`,
    `Start from ${CODE_REVIEW_SCOPE_DIFF_PATH}, the diff of what they changed, then read whole files, callers and tests to judge it in context.`,
    "Grade only the code they added or changed; the starting code is context, never graded.",
    "You have read, grep and glob tools and no shell, so you cannot run the code.",
    "When you have read enough, give your answer.",
  ].join(" ");
}

/** The pinned criteria, one `[C1] (must) text` line each. */
function renderSuccessCriteria(
  successCriteria: SuccessCriterionSnapshot,
): string {
  return [
    "<success_criteria>",
    ...successCriteria.map(
      (criterion) =>
        `[${criterion.id}] (${criterion.priority}) ${criterion.text}`,
    ),
    "</success_criteria>",
  ].join("\n");
}

/** The task type line and, when one is written, the reference with its rules; empty for a General task. */
function renderTaskBlock(
  codeTaskType: CodeTaskType | null,
  codeTaskReference: CodeTaskReferenceSnapshot | null,
): string[] {
  if (codeTaskType === null || codeTaskType === CodeTaskType.General) return [];
  const { label, promptDescription } = CODE_TASK_TYPE_POLICIES[codeTaskType];
  const reference =
    codeTaskReference === null
      ? null
      : renderCodeTaskReference(codeTaskReference);
  return [
    "",
    `Task type: ${label} — ${promptDescription}`,
    ...(reference === null
      ? []
      : ["", reference, "", CODE_REVIEW_REFERENCE_RULES]),
  ];
}

/** The answer format, with the JSON schema that asks for criteria only when there are some. */
function renderAnswerFormat(hasCriteria: boolean): string {
  return [
    CODE_REVIEW_ANSWER_FORMAT_PREAMBLE,
    "```json",
    JSON.stringify(
      hasCriteria
        ? AGENT_OUTPUT_WITH_CRITERIA_JSON_SCHEMA
        : AGENT_OUTPUT_JSON_SCHEMA,
    ),
    "```",
  ].join("\n");
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The user turn holds no file content or candidate text, so it stays trusted; the
// scope the runner appends after cloning is paths only.
/** The agent reviewer's system prompt and opening turn for one submission. */
export function buildCodeReviewAgentPrompt(
  input: BuildCodeReviewAgentPromptInput,
): CodeReviewAgentPrompt {
  const system = [
    buildEvalSystemTurn({
      instructions: renderInstructions(input.baselineSha),
      promptVersion: CODE_EVAL_PROMPT_VERSION,
      dimensions: CODE_EVAL_DIMENSIONS,
      briefTitle: input.briefTitle,
      briefBody: input.briefBody,
      citationContract: CODE_REVIEW_CITATION_CONTRACT,
      untrustedDataLine: CODE_REVIEW_UNTRUSTED_REPO_LINE,
      maxFindings: CODE_REVIEW_OUTPUT_LIMITS.maxFindings,
      lengthRules: CODE_REVIEW_LENGTH_RULES,
    }),
    ...renderTaskBlock(input.codeTaskType, input.codeTaskReference),
    ...(input.successCriteria === null
      ? []
      : [
          "",
          renderSuccessCriteria(input.successCriteria),
          "",
          CODE_REVIEW_CRITERIA_RULES,
        ]),
    "",
    CODE_REVIEW_CALIBRATION,
    "",
    renderAnswerFormat(input.successCriteria !== null),
  ].join("\n");

  const user = [
    renderCodeReviewAssessmentContext(input.assessment),
    "",
    `Baseline: ${input.baselineSha}`,
    `Head: ${input.headSha}`,
    "Review the reviewable files listed below, then answer.",
  ].join("\n");

  return { system, user };
}
