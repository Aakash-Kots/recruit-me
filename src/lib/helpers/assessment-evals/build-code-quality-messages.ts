import {
  ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM,
  ASSESSMENT_EVAL_MAX_RETRY_REJECTIONS,
  ASSESSMENT_EVAL_QUOTE_MAX_CHARS,
  ASSESSMENT_EVAL_QUOTE_MIN_CHARS,
  ASSESSMENT_EVAL_UNTRUSTED_MESSAGE_LINE,
  CODE_QUALITY_DIMENSIONS,
  CODE_QUALITY_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { MessageRole } from "@/lib/enums/ai";
import { buildEvalSystemTurn } from "@/lib/helpers/assessment-evals/build-eval-system-turn";
import type { CompletionMessage } from "@/lib/types/ai";
import type {
  BuildCodeQualityMessagesInput,
  CodeQualityRetryFeedback,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CODE_QUALITY_INSTRUCTIONS =
  "You review the code a candidate wrote for a take-home coding assessment. You are shown the diff between the starting repository and their submitted commit, and you grade the quality of the code they added or changed, never the starting code around it.";

const CODE_QUALITY_CITATION_CONTRACT = [
  `Every dimension, strength and concern cites 1 to ${ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM} places in the diff as { path, hunkHeader, quote }.`,
  "- path is the file's path, exactly as in its <file path> tag.",
  "- hunkHeader is the @@ line that opens the hunk, copied verbatim.",
  `- quote is a verbatim run of ${ASSESSMENT_EVAL_QUOTE_MIN_CHARS} to ${ASSESSMENT_EVAL_QUOTE_MAX_CHARS} characters copied from that same hunk, removed lines included. Never paraphrase.`,
  "- Cite only files shown in full. Files listed by name only were not shown, so never judge or cite them.",
  "- An absence is cited by pointing at the code that lacks it: for missing tests, cite the untested code.",
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One named list of paths the judge is told about but not shown. */
function renderPathList(tag: string, paths: string[]): string[] {
  return [`<${tag}>`, paths.length === 0 ? "none" : paths.join("\n"), `</${tag}>`];
}

/** The correction a retry leads with, naming the citations that did not check out. */
function renderRetry(retry: CodeQualityRetryFeedback): string[] {
  const uncited =
    retry.uncitedDimensions.length === 0
      ? []
      : [`Dimensions left with no valid citation: ${retry.uncitedDimensions.join(", ")}.`];
  return [
    "Your previous answer had citations that do not match the diff:",
    ...retry.rejected
      .slice(0, ASSESSMENT_EVAL_MAX_RETRY_REJECTIONS)
      .map((entry) => `- ${entry.path} · ${entry.hunkHeader} · ${entry.reason}`),
    ...uncited,
    "Answer again, citing only hunks and quotes that appear in the diff below.",
    "",
  ];
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Everything trusted comes before the marker, so nothing the candidate wrote
// can pose as part of the instructions.
/** The two-turn conversation the code-quality judge answers: the contract, then the diff. */
export function buildCodeQualityMessages(
  input: BuildCodeQualityMessagesInput,
): CompletionMessage[] {
  const system = buildEvalSystemTurn({
    instructions: CODE_QUALITY_INSTRUCTIONS,
    promptVersion: CODE_QUALITY_PROMPT_VERSION,
    dimensions: CODE_QUALITY_DIMENSIONS,
    briefTitle: input.briefTitle,
    briefBody: input.briefBody,
    citationContract: CODE_QUALITY_CITATION_CONTRACT,
    untrustedDataLine: ASSESSMENT_EVAL_UNTRUSTED_MESSAGE_LINE,
  });

  const user = [
    "These changed files were not shown to you. Do not judge or cite them.",
    ...renderPathList("ignored-files", input.diff.ignoredPaths),
    ...renderPathList("name-only-files", input.diff.nameOnlyPaths),
    ...renderPathList("unreviewed-files", input.diff.unreviewedPaths),
    "",
    ...(input.retry === null ? [] : renderRetry(input.retry)),
    ">>> CANDIDATE DIFF (UNTRUSTED DATA) >>>",
    ...input.diff.reviewedFiles.map(
      (file) => `<file path=${JSON.stringify(file.path)}>\n${file.patch}\n</file>`,
    ),
  ].join("\n");

  return [
    { role: MessageRole.System, content: system },
    { role: MessageRole.User, content: user },
  ];
}
