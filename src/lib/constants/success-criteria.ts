import { StatusTone } from "@/lib/enums/status";
import {
  CriterionVerdict,
  SuccessCriterionLintKind,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Most success criteria one assessment can carry. */
export const SUCCESS_CRITERIA_MAX = 8;

/** Longest a single success criterion's text can be. */
export const SUCCESS_CRITERION_TEXT_MAX_CHARS = 240;

/** Priorities in the order the authoring control and the Outcomes sheet list them. */
export const SUCCESS_CRITERION_PRIORITIES: readonly SuccessCriterionPriority[] =
  [
    SuccessCriterionPriority.Must,
    SuccessCriterionPriority.Should,
    SuccessCriterionPriority.Nice,
  ];

/** What each priority reads as to the company. */
export const SUCCESS_CRITERION_PRIORITY_LABELS: Readonly<
  Record<SuccessCriterionPriority, string>
> = {
  [SuccessCriterionPriority.Must]: "Must",
  [SuccessCriterionPriority.Should]: "Should",
  [SuccessCriterionPriority.Nice]: "Nice to have",
};

/** What each verdict reads as on the Outcomes sheet. */
export const CRITERION_VERDICT_LABELS: Readonly<
  Record<CriterionVerdict, string>
> = {
  [CriterionVerdict.Met]: "Met",
  [CriterionVerdict.PartlyMet]: "Partly met",
  [CriterionVerdict.Missed]: "Missed",
  [CriterionVerdict.NotApplicable]: "Not applicable",
  [CriterionVerdict.Unverified]: "Unverified",
};

/** The colour each verdict's pill renders in. */
export const CRITERION_VERDICT_TONES: Readonly<
  Record<CriterionVerdict, StatusTone>
> = {
  [CriterionVerdict.Met]: StatusTone.Green,
  [CriterionVerdict.PartlyMet]: StatusTone.Amber,
  [CriterionVerdict.Missed]: StatusTone.Red,
  [CriterionVerdict.NotApplicable]: StatusTone.Gray,
  [CriterionVerdict.Unverified]: StatusTone.Gray,
};

/** Prefix of the short ids pinned criteria get, so the first is `C1`. */
export const SUCCESS_CRITERION_ID_PREFIX = "C";

/** Most citations the reviewer may give one criterion. */
export const CRITERION_ANSWER_CITATIONS_MAX = 4;

// Bounded again by the free slots at call time, so Add all can never overshoot the cap.
/** Most success criteria one Suggest can return. */
export const SUCCESS_CRITERIA_SUGGESTIONS_MAX = 6;

/** The hint a weak criterion shows when the local lint fires or the model sends no message. */
export const SUCCESS_CRITERION_LINT_MESSAGES: Readonly<
  Record<SuccessCriterionLintKind, string>
> = {
  [SuccessCriterionLintKind.Vague]:
    "Too vague to judge from the code. Say what a submission does.",
  [SuccessCriterionLintKind.QualityStatement]:
    "The Code score already grades quality. Say what the code should do instead.",
  [SuccessCriterionLintKind.NotCheckableFromCode]:
    "The reviewer only reads the code, so it can't judge this.",
  [SuccessCriterionLintKind.NotInBrief]:
    "The brief doesn't ask for this. Add it to the brief so it isn't a surprise.",
  [SuccessCriterionLintKind.RevealsReference]:
    "This gives away the grader reference, and candidates see every criterion.",
};

// Kept short and certain: false positives teach authors to ignore hints, and the
// model tier catches the subtler cases.
/** Words that make a criterion a statement about code quality, which the Code score grades. */
export const SUCCESS_CRITERION_QUALITY_TERMS: readonly string[] = [
  "readable",
  "clean",
  "maintainable",
  "well-structured",
  "well-tested",
  "idiomatic",
  "elegant",
  "best practices",
  "high quality",
];

/** Words that make a criterion too vague to judge from the code. */
export const SUCCESS_CRITERION_VAGUE_TERMS: readonly string[] = [
  "works well",
  "works correctly",
  "properly",
  "good",
  "nice",
  "robust",
  "as expected",
];

/** Fewest words a criterion can have before it reads as vague ("Login works"). */
export const SUCCESS_CRITERION_MIN_WORDS = 3;

/** Company context hits a Suggest prompt carries. */
export const SUCCESS_CRITERIA_SUGGESTION_CONTEXT_HITS = 5;

/** Most characters of company context a Suggest prompt carries. */
export const SUCCESS_CRITERIA_SUGGESTION_CONTEXT_MAX_CHARS = 4_000;

/** Characters of the brief body the company context search query starts from. */
export const SUCCESS_CRITERIA_SUGGESTION_QUERY_BODY_CHARS = 500;

// A wall-clock cap on the whole call, retries and fallback included.
/** Tighter than the client ceiling: the author is watching this call run. */
export const SUCCESS_CRITERIA_SUGGESTION_TIMEOUT_MS = 45_000;

// Keyed per user: each Suggest is a paid model call.
/** Suggests one user may run per window. */
export const SUCCESS_CRITERIA_SUGGESTION_RATE_LIMIT = 20;

/** Window the suggestion rate limit is measured over, in seconds. */
export const SUCCESS_CRITERIA_SUGGESTION_RATE_LIMIT_WINDOW_SECONDS = 3_600;

// Shared with the step, which shows this error's own message rather than its
// generic failure copy, since waiting is the one thing the author can do.
/** The code a spent suggestion budget reaches the client as. */
export const SUCCESS_CRITERIA_SUGGESTION_RATE_LIMITED_CODE =
  "SUCCESS_CRITERIA_SUGGESTION_RATE_LIMITED";
