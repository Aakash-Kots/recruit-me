import { ASSESSMENT_EVAL_QUOTE_MIN_CHARS } from "@/lib/constants/assessment-evals";
import { CodeCitationRejection } from "@/lib/enums/assessment-evals";
import {
  parseDiffHunks,
  toDiffHunkRange,
} from "@/lib/helpers/assessment-evals/parse-diff-hunks";
import type { CodeCitation } from "@/lib/schemas";
import type {
  CodeCitationVerification,
  DiffHunk,
  PreparedReviewDiff,
  RejectedCodeCitation,
  VerifyCodeCitationsInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CitationCheck = {
  citation: CodeCitation;
  rejection: CodeCitationRejection | null;
};

type CheckCitationInput = {
  citation: CodeCitation;
  hunksByPath: ReadonlyMap<string, DiffHunk[]>;
  shownElsewherePaths: ReadonlySet<string>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The model may copy code with or without each line's diff marker, and may
// reflow whitespace; neither changes which code it is quoting.
/** Text with one leading diff marker stripped per line and whitespace runs collapsed. */
function normalizeDiffText(lines: readonly string[]): string {
  return lines
    .map((line) => (/^[+\- ]/.test(line) ? line.slice(1) : line))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Why a citation does not point at a verbatim run of one reviewed hunk, or null if it does. */
function checkCitation({
  citation,
  hunksByPath,
  shownElsewherePaths,
}: CheckCitationInput): CodeCitationRejection | null {
  const hunks = hunksByPath.get(citation.path);
  if (hunks === undefined) {
    return shownElsewherePaths.has(citation.path)
      ? CodeCitationRejection.UnreviewedPath
      : CodeCitationRejection.UnknownPath;
  }

  const range = toDiffHunkRange(citation.hunkHeader);
  const hunk = hunks.find((candidate) => candidate.range === range);
  if (range === null || hunk === undefined) {
    return CodeCitationRejection.UnknownHunk;
  }

  const quote = normalizeDiffText(citation.quote.split("\n"));
  if (quote.length < ASSESSMENT_EVAL_QUOTE_MIN_CHARS) {
    return CodeCitationRejection.QuoteTooShort;
  }
  return normalizeDiffText(hunk.lines).includes(quote)
    ? null
    : CodeCitationRejection.QuoteNotInHunk;
}

/** Every path the judge was told about but not shown the code of. */
function listShownElsewherePaths(diff: PreparedReviewDiff): Set<string> {
  return new Set([
    ...diff.ignoredPaths,
    ...diff.nameOnlyPaths,
    ...diff.unreviewedPaths,
  ]);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A quote from another hunk of the same file is rejected: the citation claims
// a location, and the location is what a recruiter clicks through to.
/** Drop every citation that does not check out against the diff, and report what was dropped. */
export function verifyCodeCitations({
  output,
  diff,
}: VerifyCodeCitationsInput): CodeCitationVerification {
  const hunksByPath = new Map(
    diff.reviewedFiles.map((file) => [file.path, parseDiffHunks(file.patch)]),
  );
  const shownElsewherePaths = listShownElsewherePaths(diff);
  const check = (citations: CodeCitation[]): CitationCheck[] =>
    citations.map((citation) => ({
      citation,
      rejection: checkCitation({ citation, hunksByPath, shownElsewherePaths }),
    }));

  const dimensionChecks = output.dimensions.map((dimension) => ({
    dimension,
    checks: check(dimension.citations),
  }));
  const strengthChecks = output.strengths.map((finding) => ({
    finding,
    checks: check(finding.citations),
  }));
  const concernChecks = output.concerns.map((finding) => ({
    finding,
    checks: check(finding.citations),
  }));

  const validOf = (checks: CitationCheck[]): CodeCitation[] =>
    checks.flatMap((entry) => (entry.rejection === null ? [entry.citation] : []));
  const keepCited = (entries: typeof strengthChecks) =>
    entries.flatMap(({ finding, checks }) => {
      const citations = validOf(checks);
      return citations.length === 0 ? [] : [{ ...finding, citations }];
    });

  const rejected = [...dimensionChecks, ...strengthChecks, ...concernChecks]
    .flatMap(({ checks }) => checks)
    .flatMap(({ citation, rejection }): RejectedCodeCitation[] =>
      rejection === null
        ? []
        : [{ path: citation.path, hunkHeader: citation.hunkHeader, reason: rejection }],
    );

  return {
    output: {
      ...output,
      dimensions: dimensionChecks.map(({ dimension, checks }) => ({
        ...dimension,
        citations: validOf(checks),
      })),
      strengths: keepCited(strengthChecks),
      concerns: keepCited(concernChecks),
    },
    rejected,
    uncitedDimensions: dimensionChecks
      .filter(({ checks }) => validOf(checks).length === 0)
      .map(({ dimension }) => dimension.key),
  };
}
