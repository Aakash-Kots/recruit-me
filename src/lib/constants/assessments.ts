import {
  AssessmentBriefStatus,
  AssessmentDetailSection,
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentEvidenceTab,
  AssessmentFormat,
  AssessmentStatus,
  AssessmentTimeWindowKind,
  CheckRunConclusion,
  DashboardAudience,
  PullRequestCiVerdict,
  PullRequestSizeBucket,
  PullRequestState,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import type {
  AssessmentPullRequestSizeBand,
  AssessmentVisibilityDisclosure,
  DefaultRubricCriterion,
} from "@/lib/types/assessments";
import type { StatePillTone } from "@/lib/types/status";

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

/** Shortest working time a timed brief may set, in minutes. */
export const ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES = 30;

/** Longest working time a timed brief may set, in minutes. */
export const ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES = 240;

/** Working time a brief starts with when it is switched to timed, in minutes. */
export const ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES = 90;

/** One-click time limits offered in the brief editor, in minutes. */
export const ASSESSMENT_TIMED_TIME_LIMIT_PRESETS: readonly number[] = [60, 90, 120, 180];

/** Shortest start window a timed brief may set, in hours. */
export const ASSESSMENT_MIN_START_WINDOW_HOURS = 1;

/** Longest start window a timed brief may set, in hours. */
export const ASSESSMENT_MAX_START_WINDOW_HOURS = 168;

// Provisioning and the GitHub invite take real time, so a candidate who
// accepts just before the invitation lapses must still be able to start.
/** Least time between accepting a timed assessment and its start-by, in milliseconds. */
export const ASSESSMENT_MIN_START_WINDOW_MS = 60 * 60 * 1000;

// Deadlines before this instant stay display-only, so assessments issued before
// invitations existed never expire. Must not be earlier than the deploy or the
// latest legacy due date.
/** The earliest `dueAt` a deadline is actually enforced against. */
export const ASSESSMENT_DEADLINE_ENFORCED_FROM = new Date(
  "2026-09-19T00:00:00.000Z",
);

// Tolerance for a request already in flight at the deadline, not extra working
// time: a submit received inside it still counts, and the deadline job only
// collects once it has passed, so the two never both act.
/** How long after a timed deadline or start-by the server still honours a request, in milliseconds. */
export const ASSESSMENT_DEADLINE_GRACE_MS = 2 * 60 * 1000;

/** Time left at which a timed assessment's countdown warns the candidate to push, in milliseconds. */
export const ASSESSMENT_COUNTDOWN_WARNING_MS = 15 * 60 * 1000;

/** Time left at which a timed assessment's countdown turns urgent, in milliseconds. */
export const ASSESSMENT_COUNTDOWN_URGENT_MS = 5 * 60 * 1000;

// The deadline job needs a few seconds after it wakes, so a refresh that lands
// first sees the old status and asks again after this long.
/** How often a page past a timed boundary re-asks the server until the status moves, in milliseconds. */
export const ASSESSMENT_BOUNDARY_POLL_MS = 10 * 1000;

/** The time zone assumed for assessments with no invitation row. */
export const ASSESSMENT_LEGACY_TIME_ZONE = "UTC";

/** Days an invitation is open for when the sender does not change it. */
export const ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS = 7;

/** Fewest days an invitation may be set to expire in. */
export const ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS = 1;

/** Most days an invitation may be set to expire in. */
export const ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS = 30;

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

/** Colour of each brief status; pill-safe, since the brief editor heads with it. */
export const ASSESSMENT_BRIEF_STATUS_TONES: Record<
  AssessmentBriefStatus,
  StatePillTone
> = {
  [AssessmentBriefStatus.Draft]: StatusTone.Gray,
  [AssessmentBriefStatus.Active]: StatusTone.Green,
  [AssessmentBriefStatus.Archived]: StatusTone.Gray,
};

// Which version a candidate accepted under is stored on their assessment, and
// the business dashboard renders per that version. A change of policy is a new
// entry here, never an edit to an existing one.
/** Every version of the visibility disclosure, oldest first. */
export const ASSESSMENT_VISIBILITY_DISCLOSURES: readonly AssessmentVisibilityDisclosure[] =
  [
    {
      version: AssessmentDisclosureVersion.V1,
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
    {
      version: AssessmentDisclosureVersion.V2,
      seen: [
        "everything in the previous disclosure: milestones, and each pull request's title, description, size, files, commits, CI, reviews, and dates",
        "the prompts you send the AI agent, and how long you paused between them",
        "the agent's replies and the tools it ran on your behalf",
        "how long you spent reading each diff before moving on",
        "your manual edits: which files you saved by hand and how many lines changed",
        "the terminal commands you ran (the command line, never its output), with secrets removed",
        "which worktrees and branches you created and pushed",
        "when you ran a local server in the workbench and opened its preview (the port and program name, never its pages or traffic)",
        "how long you spent in the workbench, when you were idle or in another tab, and which panels you had open",
      ],
      notSeen: [
        "anything you do outside the workbench, on your own machine or elsewhere",
        "your keystrokes, your screen, or the content of what you type — only counts, durations, and the prompts and commands themselves",
        "your Claude account, its billing, or any credential you connect",
      ],
    },
    {
      version: AssessmentDisclosureVersion.V3,
      seen: [
        "the prompts you send your coding agent and when you send them",
        "the agent's replies and the tools it ran on your behalf, including file edits, commands and searches, with secrets removed before we store them",
        "which agent sessions you started, resumed and ended",
        "your commits and pushes to the assessment repository",
      ],
      notSeen: [
        "your keystrokes, editor, terminal, browser or anything your agent did not do",
        "anything before you connect the hooks or after you submit",
        "your Claude account, its billing, or any credential the agent uses",
      ],
    },
    {
      version: AssessmentDisclosureVersion.V4,
      seen: [
        "capture is built into the assessment repository: any Claude Code session started at its root, in any clone or worktree, reports to us automatically",
        "the prompts you send your coding agent, and when you send them",
        "the agent's replies and the tools it ran on your behalf, with secrets removed before we store them",
        "which agent sessions you started, resumed and ended",
        "your commits and pushes to the assessment repository, including any change to the capture configuration",
      ],
      notSeen: [
        "anything outside this repository, or in sessions started outside its root",
        "your keystrokes, screen, browser or other applications",
        "the model's private reasoning text",
        "your Claude account, its billing, or any credential the agent uses",
        "anything after you submit",
      ],
    },
    {
      version: AssessmentDisclosureVersion.V5,
      seen: [
        "capture is built into the assessment repository: any Claude Code session started at its root, in any clone or worktree, reports to us automatically",
        "the prompts you send your coding agent, and when you send them",
        "the agent's replies and the tools it ran on your behalf, with secrets removed before we store them",
        "the slash commands and skills you use",
        "the sub-agents your coding agent started, with their model and token totals",
        "the model and mode you used, context compaction, permission prompts, instruction files the agent loaded, and the task list it kept",
        "which agent sessions you started, resumed and ended",
        "your commits and pushes to the assessment repository, including any change to the capture configuration",
      ],
      notSeen: [
        "anything outside this repository, or in sessions started outside its root",
        "your keystrokes, screen, browser or other applications",
        "the model's private reasoning text",
        "your Claude account, its billing, or any credential the agent uses",
        "anything after you submit",
      ],
    },
    {
      version: AssessmentDisclosureVersion.V6,
      seen: [
        "capture is built into the assessment repository: any Claude Code session started at its root, in any clone or worktree, reports to us automatically",
        "the prompts you send your coding agent, and when you send them",
        "the agent's replies and the tools it ran on your behalf, with secrets removed before we store them",
        "the slash commands and skills you use",
        "the sub-agents your coding agent started, with their model and token totals",
        "the model and mode you used, context compaction, permission prompts, instruction files the agent loaded, and the task list it kept",
        "every file edit the agent proposed, whether you accepted, changed or rejected it, and the resulting diff, with secrets removed",
        "which agent sessions you started, resumed and ended",
        "your commits and pushes to the assessment repository, including any change to the capture configuration",
      ],
      notSeen: [
        "anything outside this repository, or in sessions started outside its root",
        "your keystrokes, screen, browser or other applications",
        "the model's private reasoning text",
        "your Claude account, its billing, or any credential the agent uses",
        "anything after you submit",
      ],
    },
    {
      version: AssessmentDisclosureVersion.V7,
      seen: [
        "capture is built into the assessment repository: any Claude Code session started at its root, in any clone or worktree, reports to us automatically",
        "the prompts you send your coding agent, and when you send them",
        "the agent's replies and the tools it ran on your behalf, with secrets removed before we store them",
        "the slash commands and skills you use",
        "the sub-agents your coding agent started, with their model and token totals",
        "the model and mode you used, context compaction, permission prompts, instruction files the agent loaded, and the task list it kept",
        "every file edit the agent proposed, whether you accepted, changed or rejected it, and the resulting diff, with secrets removed",
        "changes to files in the repository between your prompts, including ones you make by hand or with other tools, taken as diffs when you send a prompt or the agent finishes (not keystrokes), with secret files left out",
        "your branch, worktrees and the commit each was started from",
        "which agent sessions you started, resumed and ended",
        "your commits and pushes to the assessment repository, including any change to the capture configuration",
      ],
      notSeen: [
        "anything outside this repository, or in sessions started outside its root",
        "files git ignores, and your keystrokes, screen, browser or other applications",
        "the model's private reasoning text",
        "your Claude account, its billing, or any credential the agent uses",
        "anything after you submit",
      ],
    },
  ];

/** The disclosure version a candidate accepting today is shown. */
export const ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION =
  AssessmentDisclosureVersion.V1;

// The four states an assessment never leaves: the lifecycle is over, so a cancel
// has nothing to act on and the lists file them apart from the live ones.
/** The assessment statuses that are terminal. */
export const ASSESSMENT_TERMINAL_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Completed,
  AssessmentStatus.Declined,
  AssessmentStatus.Expired,
  AssessmentStatus.Cancelled,
];

// Submitted is left out: the candidate is done and the business is next, so the
// overview counts it as awaiting review instead of as live.
/** The statuses at which an assessment is still with the candidate. */
export const ASSESSMENT_LIVE_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Invited,
  AssessmentStatus.Accepted,
  AssessmentStatus.Ready,
  AssessmentStatus.InProgress,
];

// Before work starts there is nothing in the repository to read back, and after
// completion the numbers are what the decision was made on.
/** The statuses at which a candidate is shown the metrics the business sees. */
export const ASSESSMENT_MIRRORED_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.InProgress,
  AssessmentStatus.Submitted,
  AssessmentStatus.Completed,
];

/** Display copy for each assessment status. */
export const ASSESSMENT_STATUS_LABELS: Record<AssessmentStatus, string> = {
  [AssessmentStatus.Invited]: "Invited",
  [AssessmentStatus.Accepted]: "Provisioning",
  [AssessmentStatus.Ready]: "Ready to start",
  [AssessmentStatus.InProgress]: "In progress",
  [AssessmentStatus.Submitted]: "Submitted",
  [AssessmentStatus.Completed]: "Completed",
  [AssessmentStatus.Declined]: "Declined",
  [AssessmentStatus.Expired]: "Expired",
  [AssessmentStatus.Cancelled]: "Cancelled",
};

// A submission waits on the company, so the business side names what it is
// waiting for; the candidate has done their part and just sees "Submitted".
/** Display copy for each assessment status, as each side of the assessment reads it. */
export const ASSESSMENT_STATUS_LABELS_BY_AUDIENCE: Record<
  DashboardAudience,
  Record<AssessmentStatus, string>
> = {
  [DashboardAudience.Candidate]: ASSESSMENT_STATUS_LABELS,
  [DashboardAudience.Business]: {
    ...ASSESSMENT_STATUS_LABELS,
    [AssessmentStatus.Submitted]: "Awaiting review",
  },
};

// Amber marks whose move it is: an invitation or a pending Start waits on the
// candidate, a submission on the company. The same status is gray or green to the other side.
/** Colour of each assessment status, keyed by who is looking. */
export const ASSESSMENT_STATUS_TONES: Record<
  DashboardAudience,
  Record<AssessmentStatus, StatusTone>
> = {
  [DashboardAudience.Candidate]: {
    [AssessmentStatus.Invited]: StatusTone.Amber,
    [AssessmentStatus.Accepted]: StatusTone.Green,
    [AssessmentStatus.Ready]: StatusTone.Amber,
    [AssessmentStatus.InProgress]: StatusTone.Green,
    [AssessmentStatus.Submitted]: StatusTone.Green,
    [AssessmentStatus.Completed]: StatusTone.Purple,
    [AssessmentStatus.Declined]: StatusTone.Red,
    [AssessmentStatus.Expired]: StatusTone.Red,
    [AssessmentStatus.Cancelled]: StatusTone.Gray,
  },
  [DashboardAudience.Business]: {
    [AssessmentStatus.Invited]: StatusTone.Gray,
    [AssessmentStatus.Accepted]: StatusTone.Green,
    [AssessmentStatus.Ready]: StatusTone.Gray,
    [AssessmentStatus.InProgress]: StatusTone.Green,
    [AssessmentStatus.Submitted]: StatusTone.Amber,
    [AssessmentStatus.Completed]: StatusTone.Purple,
    [AssessmentStatus.Declined]: StatusTone.Red,
    [AssessmentStatus.Expired]: StatusTone.Red,
    [AssessmentStatus.Cancelled]: StatusTone.Gray,
  },
};

// Deterministic from (brief slug, candidate login, short assessment id) so a
// provisioning replay can find the repository it already created and a company
// scanning its GitHub account can tell what a repository is.
/** Separator between the parts of a generated repository name. */
export const ASSESSMENT_REPOSITORY_NAME_SEPARATOR = "-";

/** Longest the brief-slug part of a repository name may be, in characters. */
export const ASSESSMENT_REPOSITORY_SLUG_MAX_CHARACTERS = 40;

/** How many characters of the assessment id disambiguate a repository name. */
export const ASSESSMENT_REPOSITORY_SHORT_ID_LENGTH = 8;

/** Attempts the provisioning workflow makes before it gives up and records the error. */
export const ASSESSMENT_PROVISION_RETRIES = 3;

/** Attempts the freeze workflow makes before it fails. */
export const ASSESSMENT_FREEZE_RETRIES = 3;

// High because a deadline job that gives up leaves a timed assessment open past
// its clock, and every attempt re-reads the row before acting.
/** Attempts the deadline and start-window jobs make before they fail. */
export const ASSESSMENT_DEADLINE_JOB_RETRIES = 20;

/** The permission a candidate collaborator is invited with while working. */
export const ASSESSMENT_COLLABORATOR_WORKING_PERMISSION = "push";

/** The permission a candidate collaborator is downgraded to once frozen. */
export const ASSESSMENT_COLLABORATOR_FROZEN_PERMISSION = "pull";

// The clock covers writing, not reading: a timed candidate can clone and read the
// starter code before Start, which upgrades them to the working permission.
/** The permission a timed candidate is invited with, before they press Start. */
export const ASSESSMENT_COLLABORATOR_PRE_START_PERMISSION = "pull";

/** The file a blank repository's brief is written to. */
export const ASSESSMENT_BRIEF_README_PATH = "README.md";

/** Commits requested per page of the assessment history walk; GitHub's maximum. */
export const ASSESSMENT_COMMIT_PAGE_SIZE = 100;

// 2,000 commits is far past any take-home, so hitting this means a walk went
// wrong rather than a candidate being prolific.
/** Pages the assessment history walk makes before it stops and warns. */
export const ASSESSMENT_COMMIT_PAGE_LIMIT = 20;

// Re-walking a day of already-stored history costs one page and covers a commit
// that arrived while a previous walk was mid-flight.
/** How far before the newest stored commit an incremental walk restarts. */
export const ASSESSMENT_COMMIT_SYNC_OVERLAP_DAYS = 1;

/** Attempts the activity reconcile makes before it fails. */
export const ASSESSMENT_RECONCILE_RETRIES = 3;

// Half-open bands: a band owns everything from its own `minLines` up to the next
// one's, so 400 lines falls in exactly one bucket and 1000 is never dropped.
/** The pull request size bands the distribution is drawn from, smallest first. */
export const ASSESSMENT_PULL_REQUEST_SIZE_BUCKETS: readonly AssessmentPullRequestSizeBand[] =
  [
    {
      bucket: PullRequestSizeBucket.UnderOneHundred,
      minLines: 0,
      label: "< 100",
    },
    {
      bucket: PullRequestSizeBucket.OneHundredToFourHundred,
      minLines: 100,
      label: "100–399",
    },
    {
      bucket: PullRequestSizeBucket.FourHundredToOneThousand,
      minLines: 400,
      label: "400–999",
    },
    {
      bucket: PullRequestSizeBucket.OverOneThousand,
      minLines: 1000,
      label: "1000+",
    },
  ];

// Neutral and skipped are passes, not failures: a matrix leg a path filter
// skipped never ran, and failing a pull request for it would misread every
// workflow that uses `if:`.
/** The check run conclusions the CI verdict treats as passing. */
export const ASSESSMENT_PASSING_CHECK_CONCLUSIONS: readonly CheckRunConclusion[] =
  [
    CheckRunConclusion.Success,
    CheckRunConclusion.Neutral,
    CheckRunConclusion.Skipped,
  ];

/** Lowest score a reviewer may give one rubric criterion. */
export const ASSESSMENT_HUMAN_REVIEW_MIN_SCORE = 1;

/** Highest score a reviewer may give one rubric criterion. */
export const ASSESSMENT_HUMAN_REVIEW_MAX_SCORE = 5;

// Bare numbers rather than labels: the criterion's own description is the anchor,
// and inventing "Poor"/"Excellent" would be a rubric the company never wrote.
/** Every score a reviewer may pick, lowest first. */
export const ASSESSMENT_HUMAN_REVIEW_SCORES: readonly number[] = [1, 2, 3, 4, 5];

/** Longest comment a reviewer may leave on one criterion, in characters. */
export const ASSESSMENT_HUMAN_REVIEW_COMMENT_MAX_CHARACTERS = 1_000;

// "No CI configured" rather than "none": a template without a workflow is a
// choice the company made, not a candidate who ran nothing.
/** Display copy for the single CI verdict shown against a pull request. */
export const PULL_REQUEST_CI_VERDICT_LABELS: Record<
  PullRequestCiVerdict,
  string
> = {
  [PullRequestCiVerdict.Passing]: "Passing",
  [PullRequestCiVerdict.Failing]: "Failing",
  [PullRequestCiVerdict.Running]: "Running",
  [PullRequestCiVerdict.NoRuns]: "No CI configured",
};

// Running is gray, not amber: nobody is waiting on the viewer while CI runs.
/** Colour of the CI verdict shown against a pull request. */
export const PULL_REQUEST_CI_VERDICT_TONES: Record<
  PullRequestCiVerdict,
  StatusTone
> = {
  [PullRequestCiVerdict.Passing]: StatusTone.Green,
  [PullRequestCiVerdict.Failing]: StatusTone.Red,
  [PullRequestCiVerdict.Running]: StatusTone.Gray,
  [PullRequestCiVerdict.NoRuns]: StatusTone.Gray,
};

/** Display copy for what a completed check run concluded. */
export const CHECK_RUN_CONCLUSION_LABELS: Record<CheckRunConclusion, string> = {
  [CheckRunConclusion.Success]: "Passed",
  [CheckRunConclusion.Failure]: "Failed",
  [CheckRunConclusion.Neutral]: "Neutral",
  [CheckRunConclusion.Cancelled]: "Cancelled",
  [CheckRunConclusion.TimedOut]: "Timed out",
  [CheckRunConclusion.ActionRequired]: "Action required",
  [CheckRunConclusion.Skipped]: "Skipped",
  [CheckRunConclusion.Stale]: "Stale",
};

/** Colour of what a completed check run concluded. */
export const CHECK_RUN_CONCLUSION_TONES: Record<CheckRunConclusion, StatusTone> = {
  [CheckRunConclusion.Success]: StatusTone.Green,
  [CheckRunConclusion.Failure]: StatusTone.Red,
  [CheckRunConclusion.Neutral]: StatusTone.Gray,
  [CheckRunConclusion.Cancelled]: StatusTone.Gray,
  [CheckRunConclusion.TimedOut]: StatusTone.Red,
  [CheckRunConclusion.ActionRequired]: StatusTone.Amber,
  [CheckRunConclusion.Skipped]: StatusTone.Gray,
  [CheckRunConclusion.Stale]: StatusTone.Gray,
};

/** Display copy for where a pull request stands. */
export const PULL_REQUEST_STATE_LABELS: Record<PullRequestState, string> = {
  [PullRequestState.Open]: "Open",
  [PullRequestState.Closed]: "Closed",
  [PullRequestState.Merged]: "Merged",
};

/** Colour of where a pull request stands. */
export const PULL_REQUEST_STATE_TONES: Record<PullRequestState, StatusTone> = {
  [PullRequestState.Open]: StatusTone.Green,
  [PullRequestState.Closed]: StatusTone.Red,
  [PullRequestState.Merged]: StatusTone.Purple,
};

/** Display copy for where a brief's candidates do the work. */
export const ASSESSMENT_ENVIRONMENT_LABELS: Record<AssessmentEnvironment, string> = {
  [AssessmentEnvironment.Local]: "Their own machine",
  [AssessmentEnvironment.Workbench]: "Browser workbench",
  [AssessmentEnvironment.OwnHarness]: "Their own machine, instrumented",
};

/** Where the candidate does the work, as the candidate reads it. */
export const ASSESSMENT_ENVIRONMENT_CANDIDATE_LABELS: Record<
  AssessmentEnvironment,
  string
> = {
  [AssessmentEnvironment.Local]: "Your own machine, with your own tools",
  [AssessmentEnvironment.Workbench]: "The browser workbench",
  [AssessmentEnvironment.OwnHarness]:
    "Your own machine, with your AI tools' activity recorded",
};

/** Display label for each assessment format. */
export const ASSESSMENT_FORMAT_LABELS: Record<AssessmentFormat, string> = {
  [AssessmentFormat.TakeHome]: "Take-home",
  [AssessmentFormat.Timed]: "Timed",
};

/** The environment in a word or two, for a caption. */
export const ASSESSMENT_ENVIRONMENT_SHORT_LABELS: Record<AssessmentEnvironment, string> = {
  [AssessmentEnvironment.Local]: "Own machine",
  [AssessmentEnvironment.Workbench]: "Workbench",
  [AssessmentEnvironment.OwnHarness]: "Own harness",
};

// The array twin of `isInstrumentedEnvironment`, for `inArray` in SQL where a
// helper call cannot go. Both must list the same environments.
/** Environments whose behavioral telemetry flows through the workbench pipeline. */
export const INSTRUMENTED_ASSESSMENT_ENVIRONMENTS: readonly AssessmentEnvironment[] =
  [AssessmentEnvironment.Workbench, AssessmentEnvironment.OwnHarness];

/** Display copy for each section of the business assessment detail page. */
export const ASSESSMENT_DETAIL_SECTION_LABELS: Record<AssessmentDetailSection, string> = {
  [AssessmentDetailSection.Delivered]: "Delivered",
  [AssessmentDetailSection.Approach]: "Approach",
  [AssessmentDetailSection.WorkingWithAi]: "Working with AI",
  [AssessmentDetailSection.Review]: "Review",
};

/** The search param holding the open evidence tab; absent means the first one. */
export const ASSESSMENT_EVIDENCE_TAB_PARAM = "tab";

/** The search param holding the overview section open in the side sheet; absent means none. */
export const ASSESSMENT_DETAIL_SECTION_PARAM = "section";

/** How long each answer card waits after the one before it as the overview loads. */
export const ASSESSMENT_ANSWER_CARD_ENTRANCE_STEP_SECONDS = 0.07;

/** The id of the evidence section below the answer cards, so a link can land on it. */
export const ASSESSMENT_EVIDENCE_SECTION_ID = "evidence";

/** How many frames a link into the evidence waits for its target row to render before giving up. */
export const ASSESSMENT_EVIDENCE_ANCHOR_WAIT_FRAMES = 30;

/** Display copy for each tab of the raw-evidence box. */
export const ASSESSMENT_EVIDENCE_TAB_LABELS: Record<AssessmentEvidenceTab, string> = {
  [AssessmentEvidenceTab.Transcripts]: "Transcripts",
  [AssessmentEvidenceTab.Prompts]: "Prompts",
  [AssessmentEvidenceTab.Terminal]: "Terminal",
  [AssessmentEvidenceTab.Brief]: "Brief",
  [AssessmentEvidenceTab.Signals]: "All signals",
};

/** What the start of each kind of time bar is labelled. */
export const ASSESSMENT_TIME_WINDOW_START_LABELS: Record<AssessmentTimeWindowKind, string> = {
  [AssessmentTimeWindowKind.Invitation]: "Invited",
  [AssessmentTimeWindowKind.Working]: "Accepted",
  [AssessmentTimeWindowKind.Delivered]: "Accepted",
};

/** What the end of each kind of time bar is labelled. */
export const ASSESSMENT_TIME_WINDOW_END_LABELS: Record<AssessmentTimeWindowKind, string> = {
  [AssessmentTimeWindowKind.Invitation]: "Expires",
  [AssessmentTimeWindowKind.Working]: "Due",
  [AssessmentTimeWindowKind.Delivered]: "Due",
};

/** What the start of a timed assessment's time bar is labelled, since its clock runs from Start. */
export const ASSESSMENT_TIMED_WINDOW_START_LABEL = "Started";

/** What the end of a timed assessment's time bar is labelled. */
export const ASSESSMENT_TIMED_WINDOW_END_LABEL = "Time up";
