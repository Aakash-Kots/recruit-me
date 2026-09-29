import {
  ASSESSMENT_SUBMISSION_BEAT_MS,
  ASSESSMENT_SUBMISSION_DELIVERED_HOLD_MS,
} from "@/lib/constants/assessments";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AssessmentEnvironment,
  PullRequestSizeBucket,
} from "@/lib/enums/assessments";
import {
  TimedAssessmentDemoStage,
  TimedAssessmentDemoTimeLeft,
} from "@/lib/enums/timed-assessment-demo";
import type { AssessmentMetrics } from "@/lib/types/assessments";
import type { TimedAssessmentDemoScenario } from "@/lib/types/timed-assessment-demo";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A well-formed id no row will ever have, so a button that reaches the server
// is refused as not found rather than touching real data.
/** The demo attempt's id. */
export const TIMED_ASSESSMENT_DEMO_ID = "00000000-0000-4000-8000-00000000d3e0";

/** The value a demo on/off search param takes when on. */
export const TIMED_ASSESSMENT_DEMO_FLAG_ON = "1";

/** The value a demo on/off search param takes when off. */
export const TIMED_ASSESSMENT_DEMO_FLAG_OFF = "0";

/** The scenario the demo opens on when the URL names none. */
export const TIMED_ASSESSMENT_DEMO_DEFAULT_SCENARIO: TimedAssessmentDemoScenario =
  {
    stage: TimedAssessmentDemoStage.Invited,
    timeLeft: TimedAssessmentDemoTimeLeft.Full,
    environment: AssessmentEnvironment.OwnHarness,
    isRecorded: false,
    hasFollowUp: false,
    hasAiKey: true,
  };

/** The screens the demo's stage control offers, in the order a candidate meets them. */
export const TIMED_ASSESSMENT_DEMO_STAGE_LABELS: Record<
  TimedAssessmentDemoStage,
  string
> = {
  [TimedAssessmentDemoStage.Invited]: "Invited",
  [TimedAssessmentDemoStage.InvitedWithoutGithub]: "Invited, no GitHub",
  [TimedAssessmentDemoStage.SettingUpRepository]: "Setting up repo",
  [TimedAssessmentDemoStage.ProvisioningFailed]: "Repo setup failed",
  [TimedAssessmentDemoStage.AwaitingGithubInvite]: "Awaiting GitHub invite",
  [TimedAssessmentDemoStage.Ready]: "Ready to start",
  [TimedAssessmentDemoStage.StartWindowClosed]: "Start window closed",
  [TimedAssessmentDemoStage.InProgress]: "In progress",
  [TimedAssessmentDemoStage.Submitted]: "Submitted",
  [TimedAssessmentDemoStage.TimeExpired]: "Time's up",
  [TimedAssessmentDemoStage.Declined]: "Declined",
};

/** The countdown presets the demo's time-left control offers. */
export const TIMED_ASSESSMENT_DEMO_TIME_LEFT_LABELS: Record<
  TimedAssessmentDemoTimeLeft,
  string
> = {
  [TimedAssessmentDemoTimeLeft.Full]: "90 min",
  [TimedAssessmentDemoTimeLeft.Plenty]: "62 min",
  [TimedAssessmentDemoTimeLeft.Warning]: "14 min",
  [TimedAssessmentDemoTimeLeft.Urgent]: "4 min",
  [TimedAssessmentDemoTimeLeft.AlmostUp]: "20 sec",
};

// Past the full limit, each sits just inside its countdown stage, so the stage message shows at once.
/** How far from time-up each time-left preset puts the running attempt, in milliseconds. */
export const TIMED_ASSESSMENT_DEMO_TIME_LEFT_MS: Record<
  TimedAssessmentDemoTimeLeft,
  number
> = {
  [TimedAssessmentDemoTimeLeft.Full]: 90 * 60 * 1000,
  [TimedAssessmentDemoTimeLeft.Plenty]: 62 * 60 * 1000,
  [TimedAssessmentDemoTimeLeft.Warning]: 14 * 60 * 1000,
  [TimedAssessmentDemoTimeLeft.Urgent]: 4 * 60 * 1000,
  [TimedAssessmentDemoTimeLeft.AlmostUp]: 20 * 1000,
};

// The workbench is deprioritised, so the demo never offers it.
/** The environments the demo's environment control offers. */
export const TIMED_ASSESSMENT_DEMO_ENVIRONMENTS: readonly AssessmentEnvironment[] =
  [AssessmentEnvironment.OwnHarness, AssessmentEnvironment.Local];

/** The demo's short environment labels. */
export const TIMED_ASSESSMENT_DEMO_ENVIRONMENT_LABELS: Record<
  AssessmentEnvironment,
  string
> = {
  [AssessmentEnvironment.OwnHarness]: "Own harness",
  [AssessmentEnvironment.Local]: "Local",
  [AssessmentEnvironment.Workbench]: "Workbench",
};

/** The demo attempt's working time from Start. */
export const TIMED_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES = 90;

/** How long a demo button pretends the server takes, so pending states show. */
export const TIMED_ASSESSMENT_DEMO_ACTION_LATENCY_MS = 700;

// The real page moves on only when the submission scene refreshes it, but the
// demo's stage lives in the URL, so it pushes once the longest scene has played.
/** How long after the fake submit answers the demo moves to the receipt, in milliseconds. */
export const TIMED_ASSESSMENT_DEMO_SUBMIT_HANDOFF_MS =
  ASSESSMENT_SUBMISSION_BEAT_MS * 5 +
  ASSESSMENT_SUBMISSION_DELIVERED_HOLD_MS -
  TIMED_ASSESSMENT_DEMO_ACTION_LATENCY_MS;

/** How long each demo repository setup step pretends to take, in milliseconds. */
export const TIMED_ASSESSMENT_DEMO_PROVISIONING_STEP_MS = 1_100;

/** How long after time-up the demo pretends collection takes before the receipt. */
export const TIMED_ASSESSMENT_DEMO_COLLECTION_DELAY_MS = 4_000;

/** The demo attempt's start window after acceptance. */
export const TIMED_ASSESSMENT_DEMO_START_WINDOW_HOURS = 72;

/** The zone the demo's deadlines are shown in. */
export const TIMED_ASSESSMENT_DEMO_TIME_ZONE = "America/Los_Angeles";

/** The demo workspace's name. */
export const TIMED_ASSESSMENT_DEMO_WORKSPACE_NAME = "Acme Robotics";

/** The demo brief's title. */
export const TIMED_ASSESSMENT_DEMO_BRIEF_TITLE =
  "Rate limiter for the fleet telemetry API";

/** The demo brief's markdown body. */
export const TIMED_ASSESSMENT_DEMO_BRIEF_BODY = `Our robots stream telemetry to a small HTTP API. A misbehaving firmware build recently flooded it and took ingestion down for every customer.

## The task

Add per-robot rate limiting to \`POST /telemetry\` in the starter repository.

- Each robot may send **120 requests per minute**, with short bursts of up to **20** allowed.
- Over the limit, respond \`429\` with a \`Retry-After\` header.
- Limits must hold across the **three API replicas** the starter's \`docker-compose.yml\` runs.

## What we're looking for

- A design you can explain: why this algorithm, what it costs, how it fails.
- Tests that prove the limit, the burst, and the reset.
- A short \`NOTES.md\` on what you'd do next with more time.

Use whatever tools you normally would, AI included.`;

/** The demo repository's owner and name. */
export const TIMED_ASSESSMENT_DEMO_REPOSITORY_FULL_NAME =
  "acme-robotics/fleet-rate-limiter-jdoe-d3e0";

/** The demo repository's default branch. */
export const TIMED_ASSESSMENT_DEMO_DEFAULT_BRANCH = "main";

/** The commit a collected demo attempt submitted. */
export const TIMED_ASSESSMENT_DEMO_SUBMISSION_SHA =
  "4f2c9a1e7b3d5f60812ca9e4b7d1f3a6c8e20b95";

/** The commit that added capture settings to the demo repository at provisioning. */
export const TIMED_ASSESSMENT_DEMO_CAPTURE_SETTINGS_SHA =
  "a91e03c47d2b8f15e6c0d9a7b3f4e2c1d5a86b70";

/** The providers the demo workspace pays for when the AI key toggle is on. */
export const TIMED_ASSESSMENT_DEMO_AI_KEY_PROVIDERS: readonly AiKeyProvider[] =
  [AiKeyProvider.Anthropic, AiKeyProvider.OpenAi];

/** The demo AI key's spending budget, in dollars. */
export const TIMED_ASSESSMENT_DEMO_AI_KEY_BUDGET_USD = 25;

/** What the demo AI key has spent so far, in dollars. */
export const TIMED_ASSESSMENT_DEMO_AI_KEY_SPENT_USD = 6.42;

/** The demo follow-up's question count. */
export const TIMED_ASSESSMENT_DEMO_FOLLOW_UP_QUESTION_COUNT = 3;

/** The demo follow-up's suggested answer time in total, in minutes. */
export const TIMED_ASSESSMENT_DEMO_FOLLOW_UP_MINUTES = 15;

/** The demo follow-up's window after submission, in hours. */
export const TIMED_ASSESSMENT_DEMO_FOLLOW_UP_WINDOW_HOURS = 48;

/** Where the demo AI key's snippets point. */
export const TIMED_ASSESSMENT_DEMO_AI_KEY_API_ORIGIN = "http://localhost:4000";

/** The demo AI key's token. */
export const TIMED_ASSESSMENT_DEMO_AI_KEY_TOKEN =
  "rmak_demo_7Qf2kX9pLw3nVb8sT1yZ";

/** How many harness events the running demo attempt has pushed. */
export const TIMED_ASSESSMENT_DEMO_HARNESS_EVENT_COUNT = 37;

/** What the running demo attempt's repository mirror shows mid-work. */
export const TIMED_ASSESSMENT_DEMO_METRICS: AssessmentMetrics = {
  pullRequestCount: 0,
  mergedPullRequestCount: 0,
  meanPullRequestSize: null,
  medianPullRequestSize: null,
  pullRequestSizeBuckets: {
    [PullRequestSizeBucket.UnderOneHundred]: 0,
    [PullRequestSizeBucket.OneHundredToFourHundred]: 0,
    [PullRequestSizeBucket.FourHundredToOneThousand]: 0,
    [PullRequestSizeBucket.OverOneThousand]: 0,
  },
  meanFilesPerPullRequest: null,
  meanCommitsPerPullRequest: null,
  commitCount: 6,
  totalAdditions: 412,
  totalDeletions: 58,
  meanCommitSize: 78,
  largestCommitSize: 214,
  reviewCount: 0,
  changesRequestedCount: 0,
  ciPassRate: null,
  ciRatedPullRequestCount: 0,
  daysFromAcceptToFirstPullRequest: null,
  daysFromAcceptToSubmit: null,
};
