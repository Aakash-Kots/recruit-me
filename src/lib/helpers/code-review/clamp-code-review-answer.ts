import {
  ASSESSMENT_EVAL_QUOTE_MAX_CHARS,
  ASSESSMENT_EVAL_QUOTE_MIN_CHARS,
} from "@/lib/constants/assessment-evals";
import {
  CODE_EVAL_ISSUE_LIMITS,
  CODE_REVIEW_OUTPUT_LIMITS,
} from "@/lib/constants/code-review";
import { SUCCESS_CRITERIA_MAX } from "@/lib/constants/success-criteria";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UnknownRecord = Record<string, unknown>;

type ClampStringFieldInput = {
  record: UnknownRecord;
  key: string;
  clamp: (value: string) => string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether a value is a plain JSON object. */
function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// A prefix of a verbatim quote is still verbatim, so a cut quote verifies
// exactly as the whole one would have.
/** A quote cut back to the whole lines that fit, or to the limit when its first line alone overruns. */
function clampQuote(quote: string): string {
  if (quote.length <= ASSESSMENT_EVAL_QUOTE_MAX_CHARS) return quote;
  const head = quote.slice(0, ASSESSMENT_EVAL_QUOTE_MAX_CHARS + 1);
  const wholeLines = head
    .slice(0, Math.max(head.lastIndexOf("\n"), 0))
    .trimEnd();
  return wholeLines.length >= ASSESSMENT_EVAL_QUOTE_MIN_CHARS
    ? wholeLines
    : quote.slice(0, ASSESSMENT_EVAL_QUOTE_MAX_CHARS);
}

/** Prose cut at a word boundary to fit the limit, with an ellipsis marking the cut. */
function clampProse(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 1).replace(/\s+\S*$/, "")}…`;
}

/** A record with one string field clamped, or the record unchanged when the field is not a string. */
function clampStringField({
  record,
  key,
  clamp,
}: ClampStringFieldInput): UnknownRecord {
  const value = record[key];
  return typeof value === "string"
    ? { ...record, [key]: clamp(value) }
    : record;
}

/** Each object in an array mapped, leaving anything else for the schema to reject. */
function mapRecords(
  value: unknown,
  map: (record: UnknownRecord) => UnknownRecord,
): unknown {
  return Array.isArray(value)
    ? value.map((entry: unknown) => (isRecord(entry) ? map(entry) : entry))
    : value;
}

/** An item with each of its citations' quotes clamped. */
function clampCitations(item: UnknownRecord): UnknownRecord {
  return {
    ...item,
    citations: mapRecords(item.citations, (citation) =>
      clampStringField({ record: citation, key: "quote", clamp: clampQuote }),
    ),
  };
}

/** A strength with its text and quotes clamped. */
function clampFinding(finding: UnknownRecord): UnknownRecord {
  return clampCitations(
    clampStringField({
      record: finding,
      key: "text",
      clamp: (text) =>
        clampProse(text, CODE_REVIEW_OUTPUT_LIMITS.findingMaxChars),
    }),
  );
}

// The prompt asks for findings most important first, so the cut keeps the ones
// that matter and one extra strength no longer fails the whole review.
/** A strengths list cut to the contract's count, each finding clamped. */
function clampFindings(value: unknown): unknown {
  const findings = Array.isArray(value)
    ? value.slice(0, CODE_REVIEW_OUTPUT_LIMITS.maxFindings)
    : value;
  return mapRecords(findings, clampFinding);
}

/** An issue with its title, detail and quotes clamped, and its citations cut to the contract's count. */
function clampIssue(issue: UnknownRecord): UnknownRecord {
  const clamped = clampCitations(
    clampStringField({
      record: clampStringField({
        record: issue,
        key: "title",
        clamp: (text) => clampProse(text, CODE_EVAL_ISSUE_LIMITS.titleMaxChars),
      }),
      key: "detail",
      clamp: (text) => clampProse(text, CODE_EVAL_ISSUE_LIMITS.detailMaxChars),
    }),
  );
  return Array.isArray(clamped.citations)
    ? {
        ...clamped,
        citations: clamped.citations.slice(
          0,
          CODE_EVAL_ISSUE_LIMITS.maxCitations,
        ),
      }
    : clamped;
}

// Asked for most severe first, so the cut drops the least severe.
/** An issues list cut to the contract's count, each issue clamped. */
function clampIssues(value: unknown): unknown {
  const issues = Array.isArray(value)
    ? value.slice(0, CODE_EVAL_ISSUE_LIMITS.maxIssues)
    : value;
  return mapRecords(issues, clampIssue);
}

/** A criteria list cut to the most there can be, each rationale and quote clamped. */
function clampCriteria(value: unknown): unknown {
  const criteria = Array.isArray(value)
    ? value.slice(0, SUCCESS_CRITERIA_MAX)
    : value;
  return mapRecords(criteria, (criterion) =>
    clampCitations(
      clampStringField({
        record: criterion,
        key: "rationale",
        clamp: (text) =>
          clampProse(text, CODE_REVIEW_OUTPUT_LIMITS.rationaleMaxChars),
      }),
    ),
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Models overrun the length limits more than any other part of the contract, and
// one long quote used to fail the whole review. Every other rule is left for the
// schema and the citation check to enforce.
/** An unparsed code review answer with its prose and quotes cut back to the contract's lengths. */
export function clampCodeReviewAnswer(answer: unknown): unknown {
  if (!isRecord(answer)) return answer;
  return {
    ...clampStringField({
      record: answer,
      key: "summary",
      clamp: (text) =>
        clampProse(text, CODE_REVIEW_OUTPUT_LIMITS.summaryMaxChars),
    }),
    dimensions: mapRecords(answer.dimensions, (dimension) =>
      clampCitations(
        clampStringField({
          record: dimension,
          key: "rationale",
          clamp: (text) =>
            clampProse(text, CODE_REVIEW_OUTPUT_LIMITS.rationaleMaxChars),
        }),
      ),
    ),
    strengths: clampFindings(answer.strengths),
    issues: clampIssues(answer.issues),
    ...("criteria" in answer
      ? { criteria: clampCriteria(answer.criteria) }
      : {}),
  };
}
