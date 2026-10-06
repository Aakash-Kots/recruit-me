import {
  AssessmentDetailSection,
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentProvisioningStep,
  AssessmentSetupChapter,
  AssessmentSetupStep,
  AssessmentStatus,
  AssessmentTimeWindowKind,
  BriefCohortSegment,
  BriefFunnelOutcome,
  BriefReadinessCheck,
  BriefSection,
  CheckRunConclusion,
  CodeTaskType,
  DashboardAudience,
  PullRequestCiVerdict,
  PullRequestSizeBucket,
  PullRequestState,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { StatusTone } from "@/lib/enums/status";
import { SIMULATION_TIME_LIMIT_DEFAULT_MINUTES } from "@/lib/constants/simulations";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type {
  AssessmentProvisioningStepCopy,
  AssessmentPullRequestSizeBand,
  AssessmentVisibilityDisclosure,
  BriefSectionDefinition,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Fixed guidance shown above the brief body, where it is being written. */
export const ASSESSMENT_BRIEF_EDITOR_NOTES: readonly string[] = [
  "Assume the candidate will use AI tools. Ask for things that survive that: how ambiguity was handled, why a design was chosen, what the tests prove.",
  "Keep it to what a strong candidate finishes in the hours you state. Longer take-homes are finished by people with free weekends, not by better engineers.",
];

/** The canonical sections a brief is written in, in the order they appear. */
export const ASSESSMENT_BRIEF_SECTIONS: readonly BriefSectionDefinition[] = [
  {
    section: BriefSection.WhatToBuild,
    heading: "What to build",
    placeholder:
      "The problem, where the candidate starts from, and what done looks like.",
    tip: "Keep it to what a strong candidate finishes in the hours you state. Longer take-homes are finished by people with free weekends, not by better engineers.",
  },
  {
    section: BriefSection.OutOfScope,
    heading: "Out of scope",
    placeholder: "What they can skip, so the hours go where you want them.",
    tip: "Naming what not to build stops candidates gold-plating the parts you do not care about.",
  },
  {
    section: BriefSection.WhatToSubmit,
    heading: "What to submit",
    placeholder:
      "What they hand in: the code, how to run it, and a short write-up of their trade-offs.",
    tip: "Ask for a short write-up of the choices made. It is the part of a take-home AI cannot do for them.",
  },
  {
    section: BriefSection.WhatWeLookAt,
    heading: "What we'll look at",
    placeholder:
      "How it will be judged: the decisions, what the tests prove, how they worked with AI.",
    tip: "Assume the candidate will use AI tools. Ask for things that survive that: how ambiguity was handled, why a design was chosen, what the tests prove.",
  },
];

/** The label each readiness checklist item is shown with. */
export const ASSESSMENT_BRIEF_READINESS_LABELS: Record<
  BriefReadinessCheck,
  string
> = {
  [BriefReadinessCheck.Title]: "Title",
  [BriefReadinessCheck.WhatToBuild]: "What to build",
  [BriefReadinessCheck.WhatToSubmit]: "What to submit",
  [BriefReadinessCheck.WhatWeLookAt]: "How it's judged",
};

/** The title a role assessment started without the copilot is created with. */
export const ROLE_ASSESSMENT_UNTITLED_TITLE = "Untitled assessment";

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

/** Expected hours a new role assessment starts with. */
export const ASSESSMENT_BRIEF_DEFAULT_EXPECTED_HOURS = 4;

/** Fewest days a candidate may be given to submit. */
export const ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS = 1;

/** Most days a candidate may be given to submit. */
export const ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS = 30;

/** Days to the deadline a new role assessment starts with. */
export const ASSESSMENT_BRIEF_DEFAULT_DEADLINE_DAYS = 7;

/** Shortest working time a timed brief may set, in minutes. */
export const ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES = 30;

/** Longest working time a timed brief may set, in minutes. */
export const ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES = 240;

/** Working time a role assessment starts with when it is switched to timed, in minutes. */
export const ASSESSMENT_TIMED_DEFAULT_TIME_LIMIT_MINUTES = 90;

/** One-click time limits offered in the assessment settings, in minutes. */
export const ASSESSMENT_TIMED_TIME_LIMIT_PRESETS: readonly number[] = [
  60, 90, 120, 180,
];

/** One-click amounts of work offered for a take-home, in hours. */
export const ASSESSMENT_BRIEF_EXPECTED_HOURS_PRESETS: readonly number[] = [
  2, 4, 8,
];

/** One-click days to submit offered for a take-home. */
export const ASSESSMENT_BRIEF_DEADLINE_DAYS_PRESETS: readonly number[] = [
  3, 5, 7, 14,
];

/** One-click start windows offered for a timed assessment, in hours. */
export const ASSESSMENT_START_WINDOW_HOURS_PRESETS: readonly number[] = [
  24, 72, 168,
];

/** Most questions a recorded follow-up may ask. */
export const ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS = 10;

/** Longest follow-up question accepted, in characters. */
export const ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS = 500;

/** Shortest time a candidate may be given to record the follow-up after submitting, in hours. */
export const ASSESSMENT_FOLLOW_UP_MIN_WINDOW_HOURS = 24;

/** Longest time a candidate may be given to record the follow-up after submitting, in hours. */
export const ASSESSMENT_FOLLOW_UP_MAX_WINDOW_HOURS = 336;

/** Time to record the follow-up a new role assessment starts with, in hours. */
export const ASSESSMENT_FOLLOW_UP_DEFAULT_WINDOW_HOURS = 72;

/** One-click follow-up windows offered in the assessment settings, in hours. */
export const ASSESSMENT_FOLLOW_UP_WINDOW_HOURS_PRESETS: readonly number[] = [
  48, 72, 168,
];

/** Shortest answer time a follow-up question may suggest, in minutes. */
export const ASSESSMENT_FOLLOW_UP_MIN_SUGGESTED_MINUTES = 1;

/** Longest answer time a follow-up question may suggest, in minutes. */
export const ASSESSMENT_FOLLOW_UP_MAX_SUGGESTED_MINUTES = 30;

/** Answer time a new follow-up question starts with, in minutes. */
export const ASSESSMENT_FOLLOW_UP_DEFAULT_SUGGESTED_MINUTES = 5;

/** The setup wizard step that edits each role assessment setting. */
export const ROLE_ASSESSMENT_SETTING_SETUP_STEPS: Record<
  keyof RoleAssessmentSettings,
  AssessmentSetupStep
> = {
  kind: AssessmentSetupStep.Type,
  codeTaskType: AssessmentSetupStep.TaskType,
  format: AssessmentSetupStep.Format,
  expectedHours: AssessmentSetupStep.Timing,
  deadlineDays: AssessmentSetupStep.Timing,
  timeLimitMinutes: AssessmentSetupStep.Timing,
  startWindowHours: AssessmentSetupStep.Timing,
  environment: AssessmentSetupStep.Environment,
  enabledEvals: AssessmentSetupStep.Evals,
  aiKeyProviders: AssessmentSetupStep.AiKeys,
  aiBudgetUsd: AssessmentSetupStep.AiKeys,
  followUp: AssessmentSetupStep.FollowUp,
};

// The rest are listed as coming soon until they are ready to offer again.
/** The environments a role can currently give an assessment out in. */
export const ASSESSMENT_ENVIRONMENTS_AVAILABLE: readonly AssessmentEnvironment[] =
  [AssessmentEnvironment.OwnHarness];

/** Where a new coding assessment's candidate works until the manager picks otherwise. */
export const ASSESSMENT_DEFAULT_ENVIRONMENT = AssessmentEnvironment.OwnHarness;

// Every eval is on, including ones whose pipeline has not shipped, matching the
// column default, so an eval that lands later runs for attempts nobody touched.
/** How a role gives out a brief until someone chooses otherwise. */
export const ROLE_ASSESSMENT_DEFAULT_SETTINGS: RoleAssessmentSettings = {
  kind: AssessmentKind.Code,
  codeTaskType: CodeTaskType.General,
  format: AssessmentFormat.TakeHome,
  expectedHours: ASSESSMENT_BRIEF_DEFAULT_EXPECTED_HOURS,
  deadlineDays: ASSESSMENT_BRIEF_DEFAULT_DEADLINE_DAYS,
  timeLimitMinutes: null,
  startWindowHours: null,
  environment: ASSESSMENT_DEFAULT_ENVIRONMENT,
  enabledEvals: Object.values(AssessmentEval),
  aiKeyProviders: [],
  aiBudgetUsd: null,
  followUp: {
    enabled: false,
    windowHours: ASSESSMENT_FOLLOW_UP_DEFAULT_WINDOW_HOURS,
    questions: [],
  },
};

// Timed with no environment, AI keys or follow-up: everything a
// coding task alone has is off, matching what the service stores.
/** How a new job simulation starts before anyone changes it. */
export const ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS: RoleAssessmentSettings =
  {
    ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
    kind: AssessmentKind.Simulation,
    codeTaskType: null,
    format: AssessmentFormat.Timed,
    expectedHours: 1,
    timeLimitMinutes: SIMULATION_TIME_LIMIT_DEFAULT_MINUTES,
    environment: null,
    enabledEvals: [],
  };

/** The short name of each setup step, as its review row labels it. */
export const ASSESSMENT_SETUP_STEP_LABELS: Record<AssessmentSetupStep, string> =
  {
    [AssessmentSetupStep.Name]: "Name",
    [AssessmentSetupStep.Type]: "Type",
    [AssessmentSetupStep.TaskType]: "Task",
    [AssessmentSetupStep.Scenario]: "Scenario",
    [AssessmentSetupStep.Format]: "Format",
    [AssessmentSetupStep.Timing]: "Timing",
    [AssessmentSetupStep.Brief]: "Brief",
    [AssessmentSetupStep.Reference]: "Reference",
    [AssessmentSetupStep.Criteria]: "Criteria",
    [AssessmentSetupStep.Environment]: "Env",
    [AssessmentSetupStep.Evals]: "Evals",
    [AssessmentSetupStep.AiKeys]: "AI keys",
    [AssessmentSetupStep.FollowUp]: "Follow-up",
    [AssessmentSetupStep.Review]: "Review",
  };

/** The setup flow page each setup step is asked on. */
export const ASSESSMENT_SETUP_STEP_CHAPTERS: Record<
  AssessmentSetupStep,
  AssessmentSetupChapter
> = {
  [AssessmentSetupStep.Type]: AssessmentSetupChapter.Type,
  [AssessmentSetupStep.TaskType]: AssessmentSetupChapter.Task,
  [AssessmentSetupStep.Name]: AssessmentSetupChapter.Basics,
  [AssessmentSetupStep.Format]: AssessmentSetupChapter.Basics,
  [AssessmentSetupStep.Timing]: AssessmentSetupChapter.Basics,
  [AssessmentSetupStep.Brief]: AssessmentSetupChapter.Brief,
  [AssessmentSetupStep.Reference]: AssessmentSetupChapter.Brief,
  [AssessmentSetupStep.Criteria]: AssessmentSetupChapter.Brief,
  [AssessmentSetupStep.Scenario]: AssessmentSetupChapter.Brief,
  [AssessmentSetupStep.Environment]: AssessmentSetupChapter.Setup,
  [AssessmentSetupStep.AiKeys]: AssessmentSetupChapter.Setup,
  [AssessmentSetupStep.Evals]: AssessmentSetupChapter.Setup,
  [AssessmentSetupStep.FollowUp]: AssessmentSetupChapter.Setup,
  [AssessmentSetupStep.Review]: AssessmentSetupChapter.Review,
};

/** The short name of each setup page, as the stepper's dots and the review name them. */
export const ASSESSMENT_SETUP_CHAPTER_LABELS: Record<
  AssessmentSetupChapter,
  string
> = {
  [AssessmentSetupChapter.Type]: "Type",
  [AssessmentSetupChapter.Task]: "Task",
  [AssessmentSetupChapter.Basics]: "Basics",
  [AssessmentSetupChapter.Brief]: "Brief",
  [AssessmentSetupChapter.Setup]: "Setup",
  [AssessmentSetupChapter.Review]: "Review",
};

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

/** Redis key namespace for a provisioning run's live progress. */
export const ASSESSMENT_PROVISIONING_PROGRESS_PREFIX =
  "assessment-provisioning";

// Long enough to outlive every retry of a run, short enough that a finished
// run's progress never needs cleaning up by hand.
/** How long a provisioning run's live progress is kept, in seconds. */
export const ASSESSMENT_PROVISIONING_PROGRESS_TTL_SECONDS = 60 * 60;

/** How often the progress stream re-reads a run's live progress, in milliseconds. */
export const ASSESSMENT_PROVISIONING_POLL_MS = 500;

// The workflow's own progress is best-effort, so the database is the backstop
// that ends the stream if a write to Redis was lost.
/** How often the progress stream re-checks the assessment row itself, in milliseconds. */
export const ASSESSMENT_PROVISIONING_STATUS_CHECK_MS = 3 * 1000;

// Well past a healthy run, which takes seconds; a longer one is stuck, and the
// candidate is offered a retry rather than an endless spinner.
/** How long one progress stream stays open before it gives up, in milliseconds. */
export const ASSESSMENT_PROVISIONING_STREAM_MAX_MS = 3 * 60 * 1000;

/** What each provisioning step is called on the setup screen, while running and once done. */
export const ASSESSMENT_PROVISIONING_STEP_COPY: Record<
  AssessmentProvisioningStep,
  AssessmentProvisioningStepCopy
> = {
  [AssessmentProvisioningStep.CreatingRepository]: {
    label: "Create your private repository",
    detail:
      "A fresh GitHub repository that only you and the hiring team can see.",
  },
  [AssessmentProvisioningStep.WritingBrief]: {
    label: "Add the brief",
    detail: "The assessment brief, committed as the repository's README.",
  },
  [AssessmentProvisioningStep.WritingCaptureSettings]: {
    label: "Commit capture settings",
    detail: "The Claude Code settings that record your session, as disclosed.",
  },
  [AssessmentProvisioningStep.InvitingCandidate]: {
    label: "Invite you on GitHub",
    detail: "A collaborator invite to your GitHub account.",
  },
  [AssessmentProvisioningStep.Finishing]: {
    label: "Finish up",
    detail: "Record the starting commit so your work can be measured from it.",
  },
};

// Long enough that each beat's label reads comfortably and the hand-off feels
// deliberate; an instant submit still wraps up in under eight seconds.
/** How long the submission scene dwells on each beat before moving to the next, in milliseconds. */
export const ASSESSMENT_SUBMISSION_BEAT_MS = 1_100;

/** How long the submission scene holds its delivered beat before the page moves on, in milliseconds. */
export const ASSESSMENT_SUBMISSION_DELIVERED_HOLD_MS = 1_900;

/** The time zone assumed for assessments with no invitation row. */
export const ASSESSMENT_LEGACY_TIME_ZONE = "UTC";

/** Days an invitation is open for when the sender does not change it. */
export const ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS = 7;

/** Fewest days an invitation may be set to expire in. */
export const ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS = 1;

/** Most days an invitation may be set to expire in. */
export const ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS = 30;

/** Invitation lifetimes the send dialog offers, in days, shortest first. */
export const ASSESSMENT_INVITATION_EXPIRY_PRESET_DAYS = [
  1, 3, 7, 14, 30,
] as const;

/** Most stack tags one brief may carry. */
export const ASSESSMENT_BRIEF_MAX_STACK_TAGS = 12;

/** Longest stack tag accepted, in characters. */
export const ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS = 24;

/** Display copy for each role assessment status. */
export const ROLE_ASSESSMENT_STATUS_LABELS: Record<
  RoleAssessmentStatus,
  string
> = {
  [RoleAssessmentStatus.Draft]: "Draft",
  [RoleAssessmentStatus.Active]: "Active",
  [RoleAssessmentStatus.Archived]: "Archived",
};

/** Colour of each role assessment status. */
export const ROLE_ASSESSMENT_STATUS_TONES: Record<
  RoleAssessmentStatus,
  StatusTone
> = {
  [RoleAssessmentStatus.Draft]: StatusTone.Gray,
  [RoleAssessmentStatus.Active]: StatusTone.Green,
  [RoleAssessmentStatus.Archived]: StatusTone.Gray,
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
    // V7 for an own-harness attempt that records the screen: the capture is
    // identical, and the screen moves from not seen to seen.
    {
      version: AssessmentDisclosureVersion.V8,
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
        "your entire screen and your microphone, recorded from when you press Start until your work is collected",
      ],
      notSeen: [
        "anything outside this repository, or in sessions started outside its root",
        "files git ignores, and your keystrokes",
        "your screen and microphone before you press Start or after your work is collected",
        "the model's private reasoning text",
        "your Claude account, its billing, or any credential the agent uses",
        "anything after you submit",
      ],
    },
    // V7 with the transcript, the editor extension and per-command shell diffs.
    {
      version: AssessmentDisclosureVersion.V9,
      seen: [
        "capture is built into the assessment repository: any Claude Code session started at its root, in any clone or worktree, reports to us automatically",
        "the prompts you send your coding agent, and when you send them",
        "the agent's replies and the tools it ran on your behalf, with secrets removed before we store them",
        "the agent's token usage and model per reply, and its replies between tool calls",
        "the slash commands and skills you use",
        "the sub-agents your coding agent started, with their model and token totals",
        "the model and mode you used, context compaction, permission prompts, instruction files the agent loaded, and the task list it kept",
        "every file edit the agent proposed, whether you accepted, changed or rejected it, and the resulting diff, with secrets removed",
        "changes to files in the repository between your prompts, including ones you make by hand or with other tools, taken as diffs when you send a prompt, before and after each shell command the agent runs, and when the agent finishes (not keystrokes), with secret files left out",
        "your branch, worktrees and the commit each was started from",
        "which agent sessions you started, resumed and ended",
        "your commits and pushes to the assessment repository, including any change to the capture configuration",
        "with the Telos editor extension installed: the files you save, the terminal commands you run, when you're idle, and which diffs you view",
      ],
      notSeen: [
        "anything outside this repository, or in sessions started outside its root",
        "files git ignores, and your keystrokes, screen, browser or other applications",
        "the model's private reasoning text",
        "your Claude account, its billing, or any credential the agent uses",
        "anything after you submit",
      ],
    },
    // V9 for an own-harness attempt that records the screen.
    {
      version: AssessmentDisclosureVersion.V10,
      seen: [
        "capture is built into the assessment repository: any Claude Code session started at its root, in any clone or worktree, reports to us automatically",
        "the prompts you send your coding agent, and when you send them",
        "the agent's replies and the tools it ran on your behalf, with secrets removed before we store them",
        "the agent's token usage and model per reply, and its replies between tool calls",
        "the slash commands and skills you use",
        "the sub-agents your coding agent started, with their model and token totals",
        "the model and mode you used, context compaction, permission prompts, instruction files the agent loaded, and the task list it kept",
        "every file edit the agent proposed, whether you accepted, changed or rejected it, and the resulting diff, with secrets removed",
        "changes to files in the repository between your prompts, including ones you make by hand or with other tools, taken as diffs when you send a prompt, before and after each shell command the agent runs, and when the agent finishes (not keystrokes), with secret files left out",
        "your branch, worktrees and the commit each was started from",
        "which agent sessions you started, resumed and ended",
        "your commits and pushes to the assessment repository, including any change to the capture configuration",
        "with the Telos editor extension installed: the files you save, the terminal commands you run, when you're idle, and which diffs you view",
        "your entire screen and your microphone, recorded from when you press Start until your work is collected",
      ],
      notSeen: [
        "anything outside this repository, or in sessions started outside its root",
        "files git ignores, and your keystrokes",
        "your screen and microphone before you press Start or after your work is collected",
        "the model's private reasoning text",
        "your Claude account, its billing, or any credential the agent uses",
        "anything after you submit",
      ],
    },
  ];

// Not a disclosure version: it describes who reads what is already disclosed, so
// it sits under every version's list rather than changing any of them.
/** The line telling a candidate the hiring team may read their work through connected AI tools. */
export const ASSESSMENT_CONNECTED_TOOLS_NOTICE =
  "The hiring team may review this through connected AI tools such as Claude Code; every access is logged.";

/** The line under the candidate's Assessments title, shared by the page and its skeleton. */
export const CANDIDATE_ASSESSMENTS_PAGE_META =
  "When a business invites you to build a take-home, it shows up here.";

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

// Completed is left out: it ended in a result, so sending the brief again would
// assess the same person twice rather than retry an assessment that never ran.
/** The terminal statuses after which the same brief can be sent to the candidate again. */
export const ASSESSMENT_RESENDABLE_STATUSES: readonly AssessmentStatus[] = [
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

/** The statuses at which the candidate's work has been collected for review. */
export const ASSESSMENT_COLLECTED_STATUSES: readonly AssessmentStatus[] = [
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
export const CHECK_RUN_CONCLUSION_TONES: Record<
  CheckRunConclusion,
  StatusTone
> = {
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
export const ASSESSMENT_ENVIRONMENT_LABELS: Record<
  AssessmentEnvironment,
  string
> = {
  [AssessmentEnvironment.Local]: "Their own machine",
  [AssessmentEnvironment.OwnHarness]: "Their own machine, instrumented",
};

/** Where the candidate does the work, as the candidate reads it. */
export const ASSESSMENT_ENVIRONMENT_CANDIDATE_LABELS: Record<
  AssessmentEnvironment,
  string
> = {
  [AssessmentEnvironment.Local]: "Your own machine, with your own tools",
  [AssessmentEnvironment.OwnHarness]:
    "Your own machine, with your AI tools' activity recorded",
};

/** Display label for each assessment format. */
export const ASSESSMENT_FORMAT_LABELS: Record<AssessmentFormat, string> = {
  [AssessmentFormat.TakeHome]: "Take-home",
  [AssessmentFormat.Timed]: "Timed",
};

/** The environment in a word or two, for a caption. */
export const ASSESSMENT_ENVIRONMENT_SHORT_LABELS: Record<
  AssessmentEnvironment,
  string
> = {
  [AssessmentEnvironment.Local]: "Own machine",
  [AssessmentEnvironment.OwnHarness]: "Own harness",
};

// The array twin of `isInstrumentedEnvironment`, for `inArray` in SQL where a
// helper call cannot go. Both must list the same environments.
/** Environments whose behavioral telemetry flows through the capture pipeline. */
export const INSTRUMENTED_ASSESSMENT_ENVIRONMENTS: readonly AssessmentEnvironment[] =
  [AssessmentEnvironment.OwnHarness];

/** Display copy for each section of the business assessment detail page. */
export const ASSESSMENT_DETAIL_SECTION_LABELS: Record<
  AssessmentDetailSection,
  string
> = {
  [AssessmentDetailSection.Outcomes]: "Outcomes",
  [AssessmentDetailSection.Delivered]: "Delivered",
  [AssessmentDetailSection.WorkingWithAi]: "Working with AI",
  [AssessmentDetailSection.Recording]: "Recording",
  [AssessmentDetailSection.FollowUp]: "Follow-up",
  [AssessmentDetailSection.Evals]: "Evals",
};

/** The search param holding the overview section open in the side sheet; absent means none. */
export const ASSESSMENT_DETAIL_SECTION_PARAM = "section";

/** The search param naming the eval whose report tab the detail page shows; absent means code. */
export const ASSESSMENT_EVAL_PARAM = "eval";

/** The search param naming the instant a recording opens at, as an ISO timestamp. */
export const ASSESSMENT_RECORDING_AT_PARAM = "at";

/** How long each answer card waits after the one before it as the overview loads. */
export const ASSESSMENT_ANSWER_CARD_ENTRANCE_STEP_SECONDS = 0.07;

/** How long each section of a brief's Insights tab waits after the one before it as the tab loads. */
export const BRIEF_INSIGHTS_ENTRANCE_STEP_SECONDS = 0.06;

/** What the start of each kind of time bar is labelled. */
export const ASSESSMENT_TIME_WINDOW_START_LABELS: Record<
  AssessmentTimeWindowKind,
  string
> = {
  [AssessmentTimeWindowKind.Invitation]: "Invited",
  [AssessmentTimeWindowKind.Working]: "Accepted",
  [AssessmentTimeWindowKind.Delivered]: "Accepted",
};

/** What the end of each kind of time bar is labelled. */
export const ASSESSMENT_TIME_WINDOW_END_LABELS: Record<
  AssessmentTimeWindowKind,
  string
> = {
  [AssessmentTimeWindowKind.Invitation]: "Expires",
  [AssessmentTimeWindowKind.Working]: "Due",
  [AssessmentTimeWindowKind.Delivered]: "Due",
};

/** What the start of a timed assessment's time bar is labelled, since its clock runs from Start. */
export const ASSESSMENT_TIMED_WINDOW_START_LABEL = "Started";

/** What the end of a timed assessment's time bar is labelled. */
export const ASSESSMENT_TIMED_WINDOW_END_LABEL = "Time up";

/** How each cohort outcome reads on a brief's Insights tab. */
export const BRIEF_FUNNEL_OUTCOME_LABELS: Record<BriefFunnelOutcome, string> = {
  [BriefFunnelOutcome.Declined]: "Declined",
  [BriefFunnelOutcome.InvitationLapsed]: "Invitation lapsed",
  [BriefFunnelOutcome.ExpiredUncollected]: "Expired",
  [BriefFunnelOutcome.CancelledBeforeCollection]: "Cancelled before collection",
  [BriefFunnelOutcome.AwaitingAccept]: "Not accepted",
  [BriefFunnelOutcome.AwaitingStart]: "Not started",
  [BriefFunnelOutcome.Working]: "Working",
  [BriefFunnelOutcome.Collected]: "Collected",
};

/** Which list segment each cohort outcome falls in. */
export const BRIEF_FUNNEL_OUTCOME_SEGMENTS: Record<
  BriefFunnelOutcome,
  BriefCohortSegment
> = {
  [BriefFunnelOutcome.Declined]: BriefCohortSegment.DidNotFinish,
  [BriefFunnelOutcome.InvitationLapsed]: BriefCohortSegment.DidNotFinish,
  [BriefFunnelOutcome.ExpiredUncollected]: BriefCohortSegment.DidNotFinish,
  [BriefFunnelOutcome.CancelledBeforeCollection]:
    BriefCohortSegment.DidNotFinish,
  [BriefFunnelOutcome.AwaitingAccept]: BriefCohortSegment.InProgress,
  [BriefFunnelOutcome.AwaitingStart]: BriefCohortSegment.InProgress,
  [BriefFunnelOutcome.Working]: BriefCohortSegment.InProgress,
  [BriefFunnelOutcome.Collected]: BriefCohortSegment.Collected,
};

/** How each list segment of a brief's Insights tab is labelled. */
export const BRIEF_COHORT_SEGMENT_LABELS: Record<BriefCohortSegment, string> = {
  [BriefCohortSegment.Collected]: "Collected",
  [BriefCohortSegment.InProgress]: "In progress",
  [BriefCohortSegment.DidNotFinish]: "Didn't finish",
};
