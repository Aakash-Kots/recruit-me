// Fills one workspace with test candidates, a role, two briefs (a two-version
// take-home and a timed exercise), their assessments across every lifecycle
// state, and eval runs on each collected one, so every analytics chart has more
// than five collected candidates to draw. Every seeded candidate has a
// SEED_EMAIL_DOMAIN email and every seeded role and assessment carries SEED_MARKER,
// so a re-run (or --reset alone) deletes exactly what an earlier run wrote.
//
//   bun run dev:seed --org <slug>            reset, then seed
//   bun run dev:seed --org <slug> --reset    reset only
import { and, eq, inArray, like } from "drizzle-orm";
import { createHash } from "node:crypto";
import { parseArgs } from "node:util";
import { ASSESSMENT_EVAL_PROMPT_VERSIONS } from "@/lib/constants/assessment-evals";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  EngineeringProcessDimension,
} from "@/lib/enums/assessment-evals";
import {
  RoleAssessmentStatus,
  AssessmentCollectionReason,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentInvitationResolution,
  AssessmentStatus,
  CodeTaskType,
} from "@/lib/enums/assessments";
import { CandidateProfileOrigin } from "@/lib/enums/candidate-profile";
import {
  RoleCandidateSource,
  RoleCandidateStatus,
} from "@/lib/enums/role-candidates";
import { OrganizationRole } from "@/lib/enums/organizations";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import {
  CriterionVerdict,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";
import { computeCodeEvalLevel } from "@/lib/helpers/assessment-evals/compute-code-eval-level";
import { resolveEvalDimensions } from "@/lib/helpers/assessment-evals/resolve-eval-dimensions";
import { toPinnedSuccessCriteria } from "@/lib/helpers/assessments/to-pinned-success-criteria";
import type {
  RoleAssessmentSuccessCriterion,
  StoredCriterionVerdict,
  SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type {
  StoredEvalDimension,
  StoredEvalFinding,
} from "@/lib/types/assessment-evals";
import { db } from "@/server/db/client";
import {
  assessment,
  assessmentEvalRun,
  assessmentInvitation,
  candidateProfile,
  roleCandidate,
  member,
  organization,
  role,
  roleAssessment,
  user,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SeedCandidate = {
  name: string;
  headline: string;
  location: string;
  yearsExperience: number;
};

/** What one seeded assessment went through; its timestamps are derived from it. */
type SeedOutcome = {
  status: AssessmentStatus;
  briefVersion: number;
  /** Days before now the invitation went out. */
  invitedDaysAgo: number;
  /** Take-home: days from accept to submit. Timed: minutes from Start to submit. */
  duration: number;
  collectionReason: AssessmentCollectionReason | null;
  /** Levels per eval for a collected row; a status instead of a level marks a run with none. */
  evals: SeedEvalOutcomes | null;
};

type SeedEvalOutcome = number | AssessmentEvalRunStatus;

type SeedEvalOutcomes = Record<SeedEvalName, SeedEvalOutcome>;

type SeedEvalName =
  | AssessmentEval.Code
  | AssessmentEval.AiCollaboration
  | AssessmentEval.EngineeringProcess;

type SeedBrief = {
  title: string;
  body: string;
  format: AssessmentFormat;
  timeLimitMinutes: number | null;
  startWindowHours: number | null;
  expectedHours: number;
  version: number;
  stackTags: string[];
  successCriteria: RoleAssessmentSuccessCriterion[];
  outcomes: SeedOutcome[];
};

type SeedContext = {
  organizationId: string;
  ownerUserId: string;
  now: Date;
};

type SeededCandidate = {
  profileId: string;
  email: string;
  roleCandidateId: string;
};

type SeedBriefInput = {
  context: SeedContext;
  brief: SeedBrief;
  candidates: readonly SeededCandidate[];
  roleId: string;
  /** Where the brief sits among the role's assessments. */
  position: number;
};

type BuildDimensionsInput = {
  evalName: SeedEvalName;
  level: number;
  format: AssessmentFormat;
  /** Shifts which dimensions sit a level above or below the run's. */
  offsetSeed: number;
};

type BuildEvalRunsInput = {
  assessmentId: string;
  headSha: string;
  format: AssessmentFormat;
  /** The criteria the attempt pinned, which a completed Code run gives a verdict on. */
  successCriteria: SuccessCriterionSnapshot | null;
  outcomes: SeedEvalOutcomes;
  completedAt: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SEED_EMAIL_DOMAIN = "seed.telos.test";

const SEED_MARKER = "Seeded test data (scripts/dev/seed-test-data.ts).";

const HOUR_MS = 60 * 60 * 1000;

const DAY_MS = 24 * HOUR_MS;

const TAKE_HOME_DEADLINE_DAYS = 7;

const TIMED_LIMIT_MINUTES = 90;

const SEED_TIME_ZONE = "America/New_York";

const CANDIDATES: readonly SeedCandidate[] = [
  {
    name: "Ada Park",
    headline: "Backend engineer, payments",
    location: "Toronto",
    yearsExperience: 6,
  },
  {
    name: "Ben Ode",
    headline: "Full-stack engineer",
    location: "Lagos",
    yearsExperience: 4,
  },
  {
    name: "Chloé Martin",
    headline: "Platform engineer",
    location: "Lyon",
    yearsExperience: 8,
  },
  {
    name: "Dev Raman",
    headline: "Senior backend engineer",
    location: "Bengaluru",
    yearsExperience: 9,
  },
  {
    name: "Elif Kaya",
    headline: "Software engineer, APIs",
    location: "Istanbul",
    yearsExperience: 3,
  },
  {
    name: "Felix Braun",
    headline: "Staff engineer",
    location: "Berlin",
    yearsExperience: 12,
  },
  {
    name: "Grace Liu",
    headline: "Backend engineer",
    location: "Vancouver",
    yearsExperience: 5,
  },
  {
    name: "Hugo Silva",
    headline: "Node.js engineer",
    location: "Lisbon",
    yearsExperience: 4,
  },
  {
    name: "Imani Wright",
    headline: "Software engineer",
    location: "Atlanta",
    yearsExperience: 2,
  },
  {
    name: "Jonas Berg",
    headline: "Infrastructure engineer",
    location: "Oslo",
    yearsExperience: 7,
  },
  {
    name: "Keiko Tanaka",
    headline: "Full-stack engineer",
    location: "Osaka",
    yearsExperience: 5,
  },
  {
    name: "Luis Ortega",
    headline: "Backend engineer, fintech",
    location: "Mexico City",
    yearsExperience: 6,
  },
  {
    name: "Maya Cohen",
    headline: "Software engineer",
    location: "Tel Aviv",
    yearsExperience: 3,
  },
  {
    name: "Nikhil Rao",
    headline: "Engineer, distributed systems",
    location: "Pune",
    yearsExperience: 8,
  },
  {
    name: "Olivia Grant",
    headline: "Junior backend engineer",
    location: "Manchester",
    yearsExperience: 1,
  },
  {
    name: "Pedro Alves",
    headline: "Senior software engineer",
    location: "São Paulo",
    yearsExperience: 10,
  },
];

const SUBMITTED = AssessmentCollectionReason.Submitted;
const TIME_UP = AssessmentCollectionReason.TimeExpired;

// Sixteen candidates: ten collected across two versions, the rest spread over
// every open and terminal state the funnel and the "Didn't finish" line count.
const TAKE_HOME_BRIEF: SeedBrief = {
  title: "Payments API take-home",
  body: `${SEED_MARKER}\n\nBuild a small payments API: create a charge, refund it, and list a customer's charges. Idempotency keys matter; so do tests.`,
  format: AssessmentFormat.TakeHome,
  timeLimitMinutes: null,
  startWindowHours: null,
  expectedHours: 4,
  version: 2,
  stackTags: ["TypeScript", "Postgres"],
  successCriteria: [
    {
      text: "Creating a charge twice with the same idempotency key returns the first charge.",
      priority: SuccessCriterionPriority.Must,
    },
    {
      text: "A refund can never exceed what is left of the charge.",
      priority: SuccessCriterionPriority.Must,
    },
    {
      text: "Invalid input is rejected with a 4xx and a readable error.",
      priority: SuccessCriterionPriority.Should,
    },
    {
      text: "Listing a customer's charges is paginated.",
      priority: SuccessCriterionPriority.Nice,
    },
  ],
  outcomes: [
    {
      status: AssessmentStatus.Completed,
      briefVersion: 2,
      invitedDaysAgo: 18,
      duration: 2,
      collectionReason: SUBMITTED,
      evals: evals(4, 3, 4),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 2,
      invitedDaysAgo: 17,
      duration: 3,
      collectionReason: SUBMITTED,
      evals: evals(3, 4, 3),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 2,
      invitedDaysAgo: 16,
      duration: 1,
      collectionReason: SUBMITTED,
      evals: evals(5, 4, 4),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 2,
      invitedDaysAgo: 15,
      duration: 4,
      collectionReason: SUBMITTED,
      evals: evals(2, AssessmentEvalRunStatus.NotAssessable, 2),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 2,
      invitedDaysAgo: 14,
      duration: 2,
      collectionReason: SUBMITTED,
      evals: evals(3, 3, 3),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 2,
      invitedDaysAgo: 12,
      duration: 3,
      collectionReason: SUBMITTED,
      evals: evals(4, 2, 3),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 1,
      invitedDaysAgo: 28,
      duration: 5,
      collectionReason: SUBMITTED,
      evals: evals(1, 2, 2),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 1,
      invitedDaysAgo: 26,
      duration: 2,
      collectionReason: SUBMITTED,
      evals: evals(3, 5, 4),
    },
    {
      status: AssessmentStatus.Submitted,
      briefVersion: 2,
      invitedDaysAgo: 6,
      duration: 2,
      collectionReason: SUBMITTED,
      evals: evals(4, 4, AssessmentEvalRunStatus.Pending),
    },
    {
      status: AssessmentStatus.Submitted,
      briefVersion: 2,
      invitedDaysAgo: 5,
      duration: 1,
      collectionReason: SUBMITTED,
      evals: evals(AssessmentEvalRunStatus.CitationFailed, 3, 3),
    },
    open(AssessmentStatus.InProgress, 3, 2),
    open(AssessmentStatus.Accepted, 2, 2),
    open(AssessmentStatus.Invited, 1, 2),
    // Invited ten days ago against a seven-day invitation: reads as lapsed.
    open(AssessmentStatus.Invited, 10, 2),
    open(AssessmentStatus.Declined, 9, 2),
    open(AssessmentStatus.Cancelled, 11, 2),
  ],
};

// Ten candidates: seven collected, two of them at time-up, so the time tile has
// both a time-up count and an early-finish median to show.
const TIMED_BRIEF: SeedBrief = {
  title: "Realtime chat: 90-minute exercise",
  body: `${SEED_MARKER}\n\nAdd presence and typing indicators to the chat server in 90 minutes. Ship what you can; explain what you would do next.`,
  format: AssessmentFormat.Timed,
  timeLimitMinutes: TIMED_LIMIT_MINUTES,
  startWindowHours: 72,
  expectedHours: 2,
  version: 1,
  stackTags: ["TypeScript", "WebSockets"],
  successCriteria: [
    {
      text: "Other users see someone join and leave a room within a second.",
      priority: SuccessCriterionPriority.Must,
    },
    {
      text: "The typing indicator clears when the user stops typing or sends.",
      priority: SuccessCriterionPriority.Should,
    },
    {
      text: "Presence survives a dropped connection that reconnects.",
      priority: SuccessCriterionPriority.Nice,
    },
  ],
  outcomes: [
    {
      status: AssessmentStatus.Completed,
      briefVersion: 1,
      invitedDaysAgo: 12,
      duration: 72,
      collectionReason: SUBMITTED,
      evals: evals(4, 4, 3),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 1,
      invitedDaysAgo: 11,
      duration: 84,
      collectionReason: SUBMITTED,
      evals: evals(3, 3, 4),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 1,
      invitedDaysAgo: 10,
      duration: 61,
      collectionReason: SUBMITTED,
      evals: evals(5, 4, 5),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 1,
      invitedDaysAgo: 9,
      duration: 78,
      collectionReason: SUBMITTED,
      evals: evals(2, 3, 2),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 1,
      invitedDaysAgo: 8,
      duration: TIMED_LIMIT_MINUTES,
      collectionReason: TIME_UP,
      evals: evals(2, 2, 1),
    },
    {
      status: AssessmentStatus.Completed,
      briefVersion: 1,
      invitedDaysAgo: 7,
      duration: TIMED_LIMIT_MINUTES,
      collectionReason: TIME_UP,
      evals: evals(3, AssessmentEvalRunStatus.NotAssessable, 2),
    },
    {
      status: AssessmentStatus.Submitted,
      briefVersion: 1,
      invitedDaysAgo: 4,
      duration: 55,
      collectionReason: SUBMITTED,
      evals: evals(AssessmentEvalRunStatus.Failed, 4, 4),
    },
    open(AssessmentStatus.InProgress, 1, 1),
    open(AssessmentStatus.Accepted, 2, 1),
    open(AssessmentStatus.Expired, 9, 1),
  ],
};

const COLLECTED_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Submitted,
  AssessmentStatus.Completed,
];

const CLOSED_STATUSES: readonly AssessmentStatus[] = [
  AssessmentStatus.Completed,
  AssessmentStatus.Declined,
  AssessmentStatus.Expired,
  AssessmentStatus.Cancelled,
];

const EVAL_SUMMARIES: Record<SeedEvalName, string> = {
  [AssessmentEval.Code]:
    "Clear module boundaries and consistent naming; error paths are handled unevenly and tests stop at the happy path.",
  [AssessmentEval.AiCollaboration]:
    "Gave the agent focused tasks with context, checked most of its output against tests, and corrected course when it drifted.",
  [AssessmentEval.EngineeringProcess]:
    "Worked in small, described commits and tackled the core flow first; a few late commits mix unrelated changes.",
};

const UNSCORED_SUMMARIES: Record<AssessmentEvalRunStatus, string | null> = {
  [AssessmentEvalRunStatus.Pending]: null,
  [AssessmentEvalRunStatus.Running]: null,
  [AssessmentEvalRunStatus.Completed]: null,
  [AssessmentEvalRunStatus.CitationFailed]: null,
  [AssessmentEvalRunStatus.Failed]: null,
  [AssessmentEvalRunStatus.Skipped]: "Skipped for this submission.",
  [AssessmentEvalRunStatus.NotAssessable]:
    "No agent sessions were captured for this submission.",
};

// Cycled per criterion, offset per run, so the seeded runs between them show
// every verdict the Outcomes sheet can render.
const SEED_CRITERION_VERDICTS: readonly CriterionVerdict[] = [
  CriterionVerdict.Met,
  CriterionVerdict.PartlyMet,
  CriterionVerdict.Met,
  CriterionVerdict.Missed,
  CriterionVerdict.Met,
  CriterionVerdict.Unverified,
  CriterionVerdict.NotApplicable,
];

const CITATION_PATH: Record<SeedEvalName, string> = {
  [AssessmentEval.Code]: "src/charges/create-charge.ts",
  [AssessmentEval.AiCollaboration]: "src/charges/refund-charge.ts",
  [AssessmentEval.EngineeringProcess]: "src/server.ts",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Levels per eval, in code, AI collaboration, engineering process order. */
function evals(
  codeEval: SeedEvalOutcome,
  aiCollaboration: SeedEvalOutcome,
  engineeringProcess: SeedEvalOutcome,
): SeedEvalOutcomes {
  return {
    [AssessmentEval.Code]: codeEval,
    [AssessmentEval.AiCollaboration]: aiCollaboration,
    [AssessmentEval.EngineeringProcess]: engineeringProcess,
  };
}

/** An assessment that was never collected, so it has no duration and no evals. */
function open(
  status: AssessmentStatus,
  invitedDaysAgo: number,
  briefVersion: number,
): SeedOutcome {
  return {
    status,
    briefVersion,
    invitedDaysAgo,
    duration: 0,
    collectionReason: null,
    evals: null,
  };
}

function emailFor(name: string): string {
  const local = name
    .normalize("NFD")
    .replace(/[^a-zA-Z ]/g, "")
    .toLowerCase()
    .replace(/ /g, ".");
  return `${local}@${SEED_EMAIL_DOMAIN}`;
}

/** A completed run's dimensions, each within one level of the run's level. */
function buildDimensions(input: BuildDimensionsInput): StoredEvalDimension[] {
  const definitions = resolveEvalDimensions({
    eval: input.evalName,
    codeTaskType: CodeTaskType.General,
  }).filter(
    (definition) =>
      input.format === AssessmentFormat.Timed ||
      definition.key !== EngineeringProcessDimension.TimeManagement,
  );
  return definitions.map((definition, index) => ({
    key: definition.key,
    level: Math.min(
      5,
      Math.max(1, input.level + (((input.offsetSeed + index) % 3) - 1)),
    ),
    rationale: `${definition.label}: seeded rationale for a level-${input.level} submission.`,
    citations: [
      {
        path: CITATION_PATH[input.evalName],
        hunkHeader: "@@ -0,0 +1,48 @@",
        quote: "export async function createCharge(input: CreateChargeInput) {",
      },
    ],
  }));
}

function buildFindings(
  evalName: SeedEvalName,
  kind: string,
): StoredEvalFinding[] {
  return [
    {
      text: `Seeded ${kind}: see the cited code.`,
      citations: [
        {
          path: CITATION_PATH[evalName],
          hunkHeader: "@@ -0,0 +1,48 @@",
          quote:
            "export async function createCharge(input: CreateChargeInput) {",
        },
      ],
    },
  ];
}

/** A completed Code run's verdict on each pinned criterion, citing code only when met. */
function buildCriterionVerdicts(
  successCriteria: SuccessCriterionSnapshot,
  offsetSeed: number,
): StoredCriterionVerdict[] {
  return successCriteria.map((criterion, index) => {
    const verdict =
      SEED_CRITERION_VERDICTS[
        (offsetSeed + index) % SEED_CRITERION_VERDICTS.length
      ] ?? CriterionVerdict.Met;
    const isCited =
      verdict === CriterionVerdict.Met ||
      verdict === CriterionVerdict.PartlyMet;
    return {
      id: criterion.id,
      verdict,
      rationale: `Seeded ${verdict.replace("_", " ")} verdict for ${criterion.id}.`,
      citations: isCited
        ? [
            {
              path: CITATION_PATH[AssessmentEval.Code],
              startLine: 1,
              endLine: 1,
              quote:
                "export async function createCharge(input: CreateChargeInput) {",
            },
          ]
        : [],
    };
  });
}

/** One run per visible eval on the submitted head, as the pipeline would have stored them. */
function buildEvalRuns({
  assessmentId,
  headSha,
  format,
  successCriteria,
  outcomes,
  completedAt,
}: BuildEvalRunsInput): (typeof assessmentEvalRun.$inferInsert)[] {
  const evalNames: readonly SeedEvalName[] = [
    AssessmentEval.Code,
    AssessmentEval.AiCollaboration,
    AssessmentEval.EngineeringProcess,
  ];
  return evalNames.map((evalName, index) => {
    const outcome = outcomes[evalName];
    const base = {
      assessmentId,
      eval: evalName,
      headSha,
      promptVersion: ASSESSMENT_EVAL_PROMPT_VERSIONS[evalName] ?? null,
      modelId: MODEL_ASSESSMENT_EVAL,
      createdAt: completedAt,
      startedAt: completedAt,
    };
    if (typeof outcome === "number") {
      const dimensions = buildDimensions({
        evalName,
        level: outcome,
        format,
        offsetSeed: index + outcome,
      });
      const generalProfile = CODE_EVAL_PROFILES[CodeTaskType.General];
      const isCode = evalName === AssessmentEval.Code;
      return {
        ...base,
        status: AssessmentEvalRunStatus.Completed,
        // A Code level is computed from its dimensions, as the pipeline does.
        level: isCode
          ? computeCodeEvalLevel({ dimensions, profile: generalProfile })
          : outcome,
        codeTaskType: isCode ? CodeTaskType.General : null,
        profileVersion: isCode ? generalProfile.version : null,
        summary: EVAL_SUMMARIES[evalName],
        dimensions,
        strengths: buildFindings(evalName, "strength"),
        concerns: buildFindings(evalName, "concern"),
        criteria:
          evalName === AssessmentEval.Code && successCriteria !== null
            ? buildCriterionVerdicts(successCriteria, outcome)
            : null,
        completedAt,
      };
    }
    const isInFlight =
      outcome === AssessmentEvalRunStatus.Pending ||
      outcome === AssessmentEvalRunStatus.Running;
    return {
      ...base,
      status: outcome,
      summary: UNSCORED_SUMMARIES[outcome],
      error:
        outcome === AssessmentEvalRunStatus.Failed ? "Seeded failure." : null,
      startedAt: isInFlight ? null : completedAt,
      completedAt: isInFlight ? null : completedAt,
    };
  });
}

/** Delete every candidate and role an earlier seed run wrote into the workspace. */
async function resetSeed(organizationId: string): Promise<void> {
  // Candidates first: their profiles cascade to role candidates, assessments, invitations
  // and eval runs, which frees the role assessments (restrict) to cascade with their role.
  const seededUsers = await db
    .delete(user)
    .where(like(user.email, `%@${SEED_EMAIL_DOMAIN}`))
    .returning({ id: user.id });
  const seededRoles = await db
    .delete(role)
    .where(
      and(
        eq(role.organizationId, organizationId),
        eq(role.description, SEED_MARKER),
      ),
    )
    .returning({ id: role.id });
  console.log(
    `Reset: removed ${seededUsers.length} candidates, ${seededRoles.length} roles.`,
  );
}

/** The candidates' users, profiles and role candidates on one role. */
async function seedCandidates(
  context: SeedContext,
  roleId: string,
): Promise<SeededCandidate[]> {
  const users = CANDIDATES.map((candidate) => ({
    id: crypto.randomUUID(),
    name: candidate.name,
    email: emailFor(candidate.name),
    emailVerified: true,
  }));
  await db.insert(user).values(users);

  const profiles = CANDIDATES.map((candidate, index) => ({
    id: crypto.randomUUID(),
    userId: users[index]?.id,
    origin: CandidateProfileOrigin.SelfRegistered,
    displayName: candidate.name,
    headline: candidate.headline,
    location: candidate.location,
    yearsExperience: candidate.yearsExperience,
  }));
  await db.insert(candidateProfile).values(profiles);

  const roleCandidates = profiles.map((profile, index) => ({
    id: crypto.randomUUID(),
    organizationId: context.organizationId,
    roleId,
    candidateProfileId: profile.id,
    status: RoleCandidateStatus.Active,
    source: RoleCandidateSource.Manual,
    ownerUserId: context.ownerUserId,
    createdByUserId: context.ownerUserId,
    createdAt: new Date(context.now.getTime() - (30 - index) * DAY_MS),
  }));
  await db.insert(roleCandidate).values(roleCandidates);

  return profiles.map((profile, index) => ({
    profileId: profile.id,
    email: users[index]?.email ?? "",
    roleCandidateId: roleCandidates[index]?.id ?? "",
  }));
}

// The brief goes on the role as a role assessment carrying its delivery
// settings, so the role's grid has a column and a new send passes the on-role check.
/** One brief on the role and an assessment per outcome, with invitations and eval runs. */
async function seedBrief({
  context,
  brief,
  candidates,
  roleId,
  position,
}: SeedBriefInput): Promise<void> {
  const [roleAssessmentRow] = await db
    .insert(roleAssessment)
    .values({
      organizationId: context.organizationId,
      roleId,
      title: brief.title,
      body: brief.body,
      stackTags: brief.stackTags,
      successCriteria: brief.successCriteria,
      status: RoleAssessmentStatus.Active,
      version: brief.version,
      firstIssuedAt: new Date(context.now.getTime() - 30 * DAY_MS),
      createdAt: new Date(context.now.getTime() - 31 * DAY_MS),
      position,
      expectedHours: brief.expectedHours,
      deadlineDays: TAKE_HOME_DEADLINE_DAYS,
      environment: AssessmentEnvironment.Local,
      format: brief.format,
      timeLimitMinutes: brief.timeLimitMinutes,
      startWindowHours: brief.startWindowHours,
      createdByUserId: context.ownerUserId,
    })
    .returning({ id: roleAssessment.id });
  if (roleAssessmentRow === undefined) {
    throw new Error(`Failed to put brief ${brief.title} on the seed role`);
  }

  const isTimed = brief.format === AssessmentFormat.Timed;
  const nowMs = context.now.getTime();
  const rows = brief.outcomes.map((outcome, index) => {
    const candidate = candidates[index];
    if (candidate === undefined)
      throw new Error("More outcomes than candidates.");
    const id = crypto.randomUUID();
    const invitedAt = new Date(nowMs - outcome.invitedDaysAgo * DAY_MS);
    const hasAccepted = ![
      AssessmentStatus.Invited,
      AssessmentStatus.Declined,
      AssessmentStatus.Cancelled,
    ].includes(outcome.status);
    const acceptedAt = hasAccepted
      ? new Date(invitedAt.getTime() + 6 * HOUR_MS)
      : null;
    const isCollected = COLLECTED_STATUSES.includes(outcome.status);
    const hasStarted =
      isCollected || outcome.status === AssessmentStatus.InProgress;
    const startedAt =
      hasStarted && acceptedAt !== null
        ? new Date(acceptedAt.getTime() + 2 * HOUR_MS)
        : null;
    const submittedAt =
      isCollected && startedAt !== null
        ? new Date(
            isTimed
              ? startedAt.getTime() + outcome.duration * 60 * 1000
              : (acceptedAt?.getTime() ?? 0) + outcome.duration * DAY_MS,
          )
        : null;
    const completedAt =
      outcome.status === AssessmentStatus.Completed && submittedAt !== null
        ? new Date(submittedAt.getTime() + DAY_MS)
        : null;
    const dueAt = isTimed
      ? startedAt === null
        ? null
        : new Date(startedAt.getTime() + TIMED_LIMIT_MINUTES * 60 * 1000)
      : acceptedAt === null
        ? null
        : new Date(invitedAt.getTime() + TAKE_HOME_DEADLINE_DAYS * DAY_MS);
    // An in-progress timed row needs its clock still running, so it started just now.
    const liveStartedAt =
      isTimed && outcome.status === AssessmentStatus.InProgress
        ? new Date(nowMs - 20 * 60 * 1000)
        : startedAt;
    const liveDueAt =
      isTimed &&
      outcome.status === AssessmentStatus.InProgress &&
      liveStartedAt !== null
        ? new Date(liveStartedAt.getTime() + TIMED_LIMIT_MINUTES * 60 * 1000)
        : dueAt;
    const closedAt = CLOSED_STATUSES.includes(outcome.status)
      ? (completedAt ?? new Date(invitedAt.getTime() + 2 * DAY_MS))
      : null;
    return {
      id,
      candidate,
      outcome,
      submittedAt,
      insert: {
        id,
        organizationId: context.organizationId,
        roleCandidateId: candidate.roleCandidateId,
        candidateProfileId: candidate.profileId,
        roleAssessmentId: roleAssessmentRow.id,
        roleAssessmentVersion: outcome.briefVersion,
        status: outcome.status,
        environment: AssessmentEnvironment.Local,
        format: brief.format,
        timeLimitMinutes: brief.timeLimitMinutes,
        startWindowHours: brief.startWindowHours,
        dueAt: liveDueAt,
        startBy:
          isTimed && acceptedAt !== null
            ? new Date(
                acceptedAt.getTime() + (brief.startWindowHours ?? 0) * HOUR_MS,
              )
            : null,
        invitedAt,
        acceptedAt,
        startedAt: liveStartedAt,
        submittedAt,
        completedAt,
        closedAt,
        submissionHeadSha: isCollected
          ? createHash("sha1").update(id).digest("hex")
          : null,
        collectionReason: outcome.collectionReason,
        successCriteria: toPinnedSuccessCriteria(brief.successCriteria),
        issuedByUserId: context.ownerUserId,
        createdAt: invitedAt,
      } satisfies typeof assessment.$inferInsert,
    };
  });

  await db.insert(assessment).values(rows.map((row) => row.insert));
  await db.insert(assessmentInvitation).values(
    rows.map((row) => ({
      assessmentId: row.id,
      organizationId: context.organizationId,
      recipientEmail: row.candidate.email,
      resolution: AssessmentInvitationResolution.RoleCandidate,
      timeZone: SEED_TIME_ZONE,
      expiresAt: new Date(
        row.insert.invitedAt.getTime() + TAKE_HOME_DEADLINE_DAYS * DAY_MS,
      ),
    })),
  );

  const evalRuns = rows.flatMap((row) =>
    row.outcome.evals === null ||
    row.submittedAt === null ||
    row.insert.submissionHeadSha === null
      ? []
      : buildEvalRuns({
          assessmentId: row.id,
          headSha: row.insert.submissionHeadSha,
          format: brief.format,
          successCriteria: row.insert.successCriteria,
          outcomes: row.outcome.evals,
          completedAt: new Date(row.submittedAt.getTime() + 20 * 60 * 1000),
        }),
  );
  await db.insert(assessmentEvalRun).values(evalRuns);

  console.log(
    `Seeded "${brief.title}": ${rows.length} assessments, ${evalRuns.length} eval runs (role assessment ${roleAssessmentRow.id}).`,
  );
}

// /////////////////////////////////////////////
/* Main */
// /////////////////////////////////////////////

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      org: { type: "string" },
      reset: { type: "boolean", default: false },
    },
  });
  if (values.org === undefined) {
    throw new Error("Pass --org <slug> to name the workspace to seed.");
  }

  const [workspace] = await db
    .select({ id: organization.id, name: organization.name })
    .from(organization)
    .where(eq(organization.slug, values.org))
    .limit(1);
  if (workspace === undefined)
    throw new Error(`No workspace with slug ${values.org}.`);

  await resetSeed(workspace.id);
  if (values.reset) return;

  const [owner] = await db
    .select({ userId: member.userId })
    .from(member)
    .where(
      and(
        eq(member.organizationId, workspace.id),
        inArray(member.role, [OrganizationRole.Owner, OrganizationRole.Admin]),
      ),
    )
    .limit(1);
  if (owner === undefined)
    throw new Error(`Workspace ${values.org} has no owner or admin.`);

  const context: SeedContext = {
    organizationId: workspace.id,
    ownerUserId: owner.userId,
    now: new Date(),
  };

  const [roleRow] = await db
    .insert(role)
    .values({
      organizationId: workspace.id,
      name: "Backend Engineer (seed)",
      description: SEED_MARKER,
      status: RoleStatus.Open,
      category: RoleCategory.Engineering,
      createdByUserId: owner.userId,
    })
    .returning({ id: role.id });
  if (roleRow === undefined) throw new Error("Failed to insert the seed role.");

  const candidates = await seedCandidates(context, roleRow.id);
  for (const [position, brief] of [TAKE_HOME_BRIEF, TIMED_BRIEF].entries()) {
    await seedBrief({
      context,
      brief,
      candidates,
      roleId: roleRow.id,
      position,
    });
  }

  console.log(
    `Done. Open /org/${values.org}/assessments/briefs and pick a seeded brief's Insights tab.`,
  );
}

await main();
process.exit(0);
