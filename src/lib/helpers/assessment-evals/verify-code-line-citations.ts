import { ASSESSMENT_EVAL_QUOTE_MIN_CHARS } from "@/lib/constants/assessment-evals";
import { CODE_REVIEW_MAX_CITATION_LINES } from "@/lib/constants/code-review";
import { CodeLineCitationRejection } from "@/lib/enums/assessment-evals";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import type { CodeLineCitation, StoredCodeIssueCitation } from "@/lib/schemas";
import type {
  CodeLineCitationVerification,
  RejectedCodeLineCitation,
  ReviewScopeFile,
  VerifyCodeLineCitationsInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// `headLines` are the raw head lines a valid citation covers, before any
// normalising, so a later reader sees the code exactly as submitted.
type CitationCheckResult =
  | { rejection: CodeLineCitationRejection }
  | { rejection: null; headLines: string[] };

type CitationCheck = CitationCheckResult & {
  citation: CodeLineCitation;
};

type CheckCitationInput = {
  citation: CodeLineCitation;
  files: ReadonlyMap<string, ReviewScopeFile>;
  scopePaths: ReadonlySet<string>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A read tool prints each line behind its number, and the agent may copy that
// prefix along with the code.
const LINE_NUMBER_PREFIX_PATTERN = /^\s*\d+[:|→\t]\s?/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Text with each line's number prefix stripped and whitespace runs collapsed. */
function normalizeQuotedCode(lines: readonly string[]): string {
  return lines
    .map((line) => line.replace(LINE_NUMBER_PREFIX_PATTERN, ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether a cited range shares a line with any range the candidate changed. */
function overlapsChangedLines(
  citation: CodeLineCitation,
  file: ReviewScopeFile,
): boolean {
  return file.changedRanges.some(
    (range) =>
      range.start <= citation.endLine && range.end >= citation.startLine,
  );
}

/** Why a citation does not point at a verbatim run of changed lines in scope, or the lines it covers if it does. */
function checkCitation({
  citation,
  files,
  scopePaths,
}: CheckCitationInput): CitationCheckResult {
  const file = files.get(citation.path);
  if (file === undefined)
    return { rejection: CodeLineCitationRejection.UnknownPath };
  if (!scopePaths.has(citation.path))
    return { rejection: CodeLineCitationRejection.OutOfScopePath };

  const fileLines = file.content.endsWith("\n")
    ? file.content.slice(0, -1).split("\n")
    : file.content.split("\n");
  if (
    citation.startLine < 1 ||
    citation.endLine < citation.startLine ||
    citation.endLine > fileLines.length
  ) {
    return { rejection: CodeLineCitationRejection.InvalidRange };
  }
  if (
    citation.endLine - citation.startLine + 1 >
    CODE_REVIEW_MAX_CITATION_LINES
  ) {
    return { rejection: CodeLineCitationRejection.RangeTooLong };
  }
  if (!overlapsChangedLines(citation, file)) {
    return { rejection: CodeLineCitationRejection.UnchangedLines };
  }

  const quote = normalizeQuotedCode(citation.quote.split("\n"));
  if (quote.length < ASSESSMENT_EVAL_QUOTE_MIN_CHARS) {
    return { rejection: CodeLineCitationRejection.QuoteTooShort };
  }
  const citedLines = fileLines.slice(citation.startLine - 1, citation.endLine);
  return normalizeQuotedCode(citedLines).includes(quote)
    ? { rejection: null, headLines: citedLines }
    : { rejection: CodeLineCitationRejection.QuoteNotInRange };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A range must touch changed code, so a claim about the candidate's work can't
// rest on lines of the starting code they never edited.
/** Drop every line citation that does not check out against the head, and report what was dropped. */
export function verifyCodeLineCitations({
  output,
  criteria,
  files,
  scopePaths,
}: VerifyCodeLineCitationsInput): CodeLineCitationVerification {
  const check = (citations: CodeLineCitation[]): CitationCheck[] =>
    citations.map((citation) => ({
      ...checkCitation({ citation, files, scopePaths }),
      citation,
    }));

  const dimensionChecks = output.dimensions.map((dimension) => ({
    dimension,
    checks: check(dimension.citations),
  }));
  const strengthChecks = output.strengths.map((finding) => ({
    finding,
    checks: check(finding.citations),
  }));
  const issueChecks = output.issues.map((issue) => ({
    issue,
    checks: check(issue.citations),
  }));
  const criterionChecks = criteria.map((criterion) => ({
    criterion,
    checks: check(criterion.citations),
  }));

  const validOf = (checks: CitationCheck[]): CodeLineCitation[] =>
    checks.flatMap((entry) =>
      entry.rejection === null ? [entry.citation] : [],
    );
  const keepCited = (entries: typeof strengthChecks) =>
    entries.flatMap(({ finding, checks }) => {
      const citations = validOf(checks);
      return citations.length === 0 ? [] : [{ ...finding, citations }];
    });
  const verifiedIssues = issueChecks.flatMap(({ issue, checks }) => {
    const citations = checks.flatMap((entry): StoredCodeIssueCitation[] =>
      entry.rejection === null
        ? [{ ...entry.citation, headLines: entry.headLines }]
        : [],
    );
    return citations.length === 0 ? [] : [{ ...issue, citations }];
  });

  const rejected = [
    ...dimensionChecks,
    ...strengthChecks,
    ...issueChecks,
    ...criterionChecks,
  ]
    .flatMap(({ checks }) => checks)
    .flatMap((entry): RejectedCodeLineCitation[] =>
      entry.rejection === null
        ? []
        : [
            {
              path: entry.citation.path,
              startLine: entry.citation.startLine,
              endLine: entry.citation.endLine,
              reason: entry.rejection,
            },
          ],
    );

  return {
    output: {
      ...output,
      dimensions: dimensionChecks.map(({ dimension, checks }) => ({
        ...dimension,
        citations: validOf(checks),
      })),
      strengths: keepCited(strengthChecks),
      issues: verifiedIssues,
    },
    rejected,
    uncitedDimensions: dimensionChecks
      .filter(({ checks }) => validOf(checks).length === 0)
      .map(({ dimension }) => dimension.key),
    criteria: criterionChecks.map(({ criterion, checks }) => ({
      ...criterion,
      citations: validOf(checks),
    })),
    uncitedCriteria: criterionChecks
      .filter(
        ({ criterion, checks }) =>
          (criterion.verdict === CriterionVerdict.Met ||
            criterion.verdict === CriterionVerdict.PartlyMet) &&
          validOf(checks).length === 0,
      )
      .map(({ criterion }) => criterion.id),
  };
}
