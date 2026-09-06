import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import type {
  AssessmentVisibilityDisclosure,
  DefaultRubricCriterion,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A rubric about judgement rather than output: a candidate who used AI well is
// indistinguishable from one who did not on "does it run", and very
// distinguishable on "why is it shaped like this".
/** The rubric every new brief is seeded with, in order. */
export const DEFAULT_RUBRIC_CRITERIA: readonly DefaultRubricCriterion[] = [
  {
    title: "Correctness",
    description:
      "Does it do what the brief asked, including the edge cases the brief implied?",
    weight: 1,
  },
  {
    title: "Handling ambiguity",
    description:
      "Where the brief was unclear, was a reasonable choice made and stated?",
    weight: 1,
  },
  {
    title: "Tests",
    description:
      "Do the tests exercise the behaviour that matters, not just the happy path?",
    weight: 1,
  },
  {
    title: "Code clarity",
    description:
      "Could a teammate pick this up? Naming, structure, and size of changes.",
    weight: 1,
  },
  {
    title: "Communication",
    description:
      "Do the pull request description and commit messages explain the why?",
    weight: 1,
  },
];

// Equal weights are the honest default: the editor shows what each change does
// to the percentages, so a company that wants a lean redistributes knowingly.
/** The weight a seeded criterion is created with. */
export const DEFAULT_RUBRIC_CRITERION_WEIGHT = 1;

/** Fixed guidance shown above the brief body, where it is being written. */
export const ASSESSMENT_BRIEF_EDITOR_NOTES: readonly string[] = [
  "Assume the candidate will use AI tools. Ask for things that survive that: how ambiguity was handled, why a design was chosen, what the tests prove.",
  "Keep it to what a strong candidate finishes in the hours you state. Longer take-homes are finished by people with free weekends, not by better engineers.",
];

/** Longest brief title accepted, in characters. */
export const ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS = 120;

/** Longest brief body accepted, in characters. */
export const ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS = 20_000;

/** Fewest hours a brief may claim to take. */
export const ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS = 1;

// A take-home longer than a working week selects for free time rather than
// ability, which is the whole argument the editor notes make.
/** Most hours a brief may claim to take. */
export const ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS = 40;

/** Expected hours a new brief starts with. */
export const ASSESSMENT_BRIEF_DEFAULT_EXPECTED_HOURS = 4;

/** Fewest days a candidate may be given to submit. */
export const ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS = 1;

/** Most days a candidate may be given to submit. */
export const ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS = 30;

/** Days to the deadline a new brief starts with. */
export const ASSESSMENT_BRIEF_DEFAULT_DEADLINE_DAYS = 7;

/** Most stack tags one brief may carry. */
export const ASSESSMENT_BRIEF_MAX_STACK_TAGS = 12;

/** Longest stack tag accepted, in characters. */
export const ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS = 24;

// A rubric nobody can hold in their head is a rubric two reviewers score
// differently.
/** Most criteria one rubric may hold. */
export const ASSESSMENT_RUBRIC_MAX_CRITERIA = 15;

/** Longest criterion title accepted, in characters. */
export const ASSESSMENT_RUBRIC_CRITERION_TITLE_MAX_CHARACTERS = 80;

/** Longest criterion description accepted, in characters. */
export const ASSESSMENT_RUBRIC_CRITERION_DESCRIPTION_MAX_CHARACTERS = 400;

/** Largest weight one criterion may carry. */
export const ASSESSMENT_RUBRIC_MAX_WEIGHT = 100;

/** Display copy for each brief status. */
export const ASSESSMENT_BRIEF_STATUS_LABELS: Record<
  AssessmentBriefStatus,
  string
> = {
  [AssessmentBriefStatus.Draft]: "Draft",
  [AssessmentBriefStatus.Active]: "Active",
  [AssessmentBriefStatus.Archived]: "Archived",
};

// Which version a candidate accepted under is stored on their assessment, and
// the business dashboard renders per that version. A change of policy is a new
// entry here, never an edit to an existing one.
/** Every version of the visibility disclosure, oldest first. */
export const ASSESSMENT_VISIBILITY_DISCLOSURES: readonly AssessmentVisibilityDisclosure[] =
  [
    {
      version: 1,
      seen: [
        "when you accepted, started, and submitted",
        "each pull request: title, description, size, files, commits, CI results, reviews, and the dates it was opened and merged",
        "totals: how many commits and pull requests, and how large",
      ],
      notSeen: [
        "when individual commits were made",
        "a live feed of your activity",
        "which days or times you worked",
      ],
    },
  ];

/** The disclosure version a candidate accepting today is shown. */
export const ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION = 1;
