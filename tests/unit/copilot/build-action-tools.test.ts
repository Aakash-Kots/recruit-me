import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  ASSESSMENT_ENVIRONMENT_LABELS,
  ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import {
  COPILOT_ACTION_TTL_MS,
  COPILOT_BRIEF_BODY_MAX_CHARS,
} from "@/lib/constants/copilot";
import { ROLE_CATEGORY_LABELS } from "@/lib/constants/roles";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { RankingWeightPreset } from "@/lib/enums/ranking";
import {
  RoleAssessmentStatus,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
  CodeTaskType,
} from "@/lib/enums/assessments";
import {
  CopilotActionKind,
  CopilotActionStatus,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { OrganizationRole } from "@/lib/enums/organizations";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import {
  AssessmentAlreadyOpenError,
  AssessmentDueBeforeInvitationExpiryError,
  AssessmentInvalidTransitionError,
  AssessmentKindMismatchError,
  AssessmentTimedDueAtNotAllowedError,
  RoleAssessmentNotActiveError,
  RoleAssessmentNotOnRoleError,
} from "@/lib/errors/assessments";
import { AppError } from "@/lib/errors/common";
import {
  CopilotActionNoChangeError,
  CopilotBriefEditError,
  CopilotEntityNotFoundError,
} from "@/lib/errors/copilot";
import {
  CandidateAlreadyInRoleError,
  CandidateNotSearchableError,
  RoleCandidateNotFoundError,
} from "@/lib/errors/role-candidates";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import {
  RoleAssessmentNotFoundError,
  RoleClosedError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import type { ToolDefinition, ToolExecutionContext } from "@/lib/types/ai";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";
import type {
  CodeTaskReference,
  RoleAssessmentSettings,
  UpdateRoleAssessmentToolInput,
} from "@/lib/schemas";
import type { RoleSummary } from "@/lib/types/roles";
import {
  assessment,
  candidateProfile,
  copilotAction,
  copilotMessage,
  roleCandidate,
  member,
  role,
  roleAssessment,
} from "@/server/db/schema";
import type {
  RoleCandidate,
  OrganizationMember,
  Role,
  RoleAssessment,
} from "@/server/db/types";
import { buildActionTools } from "@/server/services/copilot/build-action-tools";
import { toRoleAssessmentColumns } from "@/server/services/roles/helpers";
import {
  fakeCopilotDatabase,
  renderCondition,
  type FakeCopilotDatabase,
  type StagedCopilotRows,
} from "./_fake-copilot-database";

const {
  loadRoleSettingsMock,
  loadBusinessAssessmentMock,
  validateTemplateRepositoryMock,
} = vi.hoisted(() => ({
  loadRoleSettingsMock: vi.fn(),
  loadBusinessAssessmentMock: vi.fn(),
  validateTemplateRepositoryMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/roles/load-role-settings", () => ({
  loadRoleSettings: loadRoleSettingsMock,
}));
vi.mock("@/server/services/assessments/load-assessment", () => ({
  loadBusinessAssessment: loadBusinessAssessmentMock,
}));
vi.mock("@/server/services/roles/validate-template-repository", () => ({
  validateTemplateRepository: validateTemplateRepositoryMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidateTargetRow = {
  roleCandidate: Pick<
    RoleCandidate,
    "id" | "organizationId" | "roleId" | "candidateProfileId" | "status"
  >;
  candidateName: string;
  roleName: string;
  roleStatus: RoleStatus;
};

type RoleRow = Pick<Role, "id" | "organizationId" | "name" | "status">;

type CandidateRow = {
  name: string;
  isSearchable: boolean;
};

type ExistingRoleCandidateRow = {
  roleId: string;
  roleName: string;
  status: RoleCandidateStatus;
};

type MemberRow = Pick<OrganizationMember, "organizationId" | "userId" | "role">;

type RoleAssessmentTargetRow = {
  roleAssessment: RoleAssessment;
  roleName: string;
};

type IdRow = {
  id: string;
};

type CountRow = {
  total: number;
};

// What each table answers; a test overrides only the rows its case turns on.
type WorkspaceRows = {
  roleCandidateTargets: RoleCandidateTargetRow[];
  roles: RoleRow[];
  candidates: CandidateRow[];
  existingRoleCandidates: ExistingRoleCandidateRow[];
  members: MemberRow[];
  /** The role assessment a card targets, with its role's name; empty stands in for a foreign id. */
  roleAssessmentTargets: RoleAssessmentTargetRow[];
  openAssessments: IdRow[];
  /** Assessments already sent from a role assessment. */
  sentAssessments: CountRow[];
  toolRows: IdRow[];
};

type BuiltTools = {
  fake: FakeCopilotDatabase;
  tools: ToolDefinition<CopilotToolName>[];
};

type RunningTool = BuiltTools & {
  result: Promise<unknown>;
};

type RoleAssessmentEditChange = Partial<UpdateRoleAssessmentToolInput>;

type ErrorClass = new (...args: never[]) => AppError;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const ACTOR_ID = "usr_recruiter";
const THREAD_ID = "thread_1";
const CALL_ID = "call_1";
const TOOL_MESSAGE_ID = "msg_tool_1";
const ROLE_CANDIDATE_ID = "role_candidate_1";
const ROLE_ID = "role_1";
const PROFILE_ID = "prof_1";
const ROLE_ASSESSMENT_ID = "role_assessment_1";

const NOW = new Date("2026-09-26T12:00:00.000Z");

const CONTEXT: ToolExecutionContext = { callId: CALL_ID };

const ROLE_CANDIDATE_TARGET: RoleCandidateTargetRow = {
  roleCandidate: {
    id: ROLE_CANDIDATE_ID,
    organizationId: ORGANIZATION_ID,
    roleId: ROLE_ID,
    candidateProfileId: PROFILE_ID,
    status: RoleCandidateStatus.Active,
  },
  candidateName: "Priya Shah",
  roleName: "Backend Engineer",
  roleStatus: RoleStatus.Open,
};

const OPEN_ROLE: RoleRow = {
  id: ROLE_ID,
  organizationId: ORGANIZATION_ID,
  name: "Backend Engineer",
  status: RoleStatus.Open,
};

const HOSTED_SETTINGS: RoleAssessmentSettings = {
  kind: AssessmentKind.Code,
  codeTaskType: null,
  format: AssessmentFormat.TakeHome,
  expectedHours: 4,
  deadlineDays: 5,
  timeLimitMinutes: null,
  startWindowHours: null,
  environment: AssessmentEnvironment.Local,
  enabledEvals: [AssessmentEval.Code, AssessmentEval.Steering],
  aiKeyProviders: [],
  aiBudgetUsd: null,
  followUp: ROLE_ASSESSMENT_DEFAULT_SETTINGS.followUp,
  rankingWeightPreset: RankingWeightPreset.Balanced,
};

const HOSTED_ROLE_ASSESSMENT: RoleAssessment = {
  id: ROLE_ASSESSMENT_ID,
  organizationId: ORGANIZATION_ID,
  roleId: ROLE_ID,
  title: "Payments service",
  body: "Build a payments service.\n\n## Requirements\n\nIdempotent charges.",
  stackTags: ["TypeScript", "Postgres"],
  templateRepositoryFullName: null,
  status: RoleAssessmentStatus.Active,
  version: 2,
  firstIssuedAt: new Date("2026-09-20T12:00:00.000Z"),
  position: 0,
  ...toRoleAssessmentColumns(HOSTED_SETTINGS),
  exercises: null,
  exercisesLastTestedHash: null,
  successCriteria: [],
  codeTaskReference: null,
  createdByUserId: ACTOR_ID,
  createdAt: NOW,
  updatedAt: NOW,
};

const ASSESSMENT_ID = "asm_1";

const PLAIN_MEMBERS: MemberRow[] = [
  {
    organizationId: ORGANIZATION_ID,
    userId: ACTOR_ID,
    role: OrganizationRole.Member,
  },
];

const ROLE_ASSESSMENT_INPUT = { roleAssessmentId: ROLE_ASSESSMENT_ID };

const ISSUE_INPUT = {
  roleCandidateId: ROLE_CANDIDATE_ID,
  roleAssessmentId: ROLE_ASSESSMENT_ID,
  expiresInDays: null,
  dueInDays: null,
};

const ADD_ROLE_ASSESSMENT_INPUT = {
  roleId: ROLE_ID,
  title: "Rate limiter",
  body: "Build a rate limiter.",
  stackTags: ["Go"],
  format: AssessmentFormat.TakeHome,
  expectedHours: null,
  timeLimitMinutes: null,
  deadlineDays: null,
  followUpQuestions: null,
  followUpWindowHours: null,
  successCriteria: null,
  codeTaskType: null,
  templateRepositoryFullName: null,
  codeTaskReference: null,
  activate: false,
};

const BUG_FIX_REFERENCE: CodeTaskReference = {
  type: CodeTaskType.BugFix,
  bugs: [
    {
      symptom: "Refunds are applied twice",
      rootCause: "The retry path skips the idempotency key",
      location: "src/refunds.ts",
      reproCommand: "",
    },
  ],
};

const SUCCESS_CRITERIA = [
  {
    text: "Refuses requests over the limit.",
    priority: SuccessCriterionPriority.Must,
  },
  {
    text: "Limits reset each window.",
    priority: SuccessCriterionPriority.Should,
  },
];

const FOLLOW_UP_QUESTIONS = [
  { prompt: "Walk us through your ledger.", suggestedMinutes: 5 },
  { prompt: "What would you change with another day?", suggestedMinutes: 3 },
];

const ROLE_ASSESSMENT_EDIT_INPUT: UpdateRoleAssessmentToolInput = {
  roleAssessmentId: ROLE_ASSESSMENT_ID,
  title: null,
  body: null,
  bodyEdits: null,
  stackTags: null,
  templateRepositoryFullName: null,
  format: null,
  expectedHours: null,
  timeLimitMinutes: null,
  deadlineDays: null,
  startWindowHours: null,
  environment: null,
  enabledEvals: null,
  followUpEnabled: null,
  followUpWindowHours: null,
  followUpQuestions: null,
  successCriteria: null,
  codeTaskReference: null,
};

const ROLE_SUMMARY: RoleSummary = {
  id: ROLE_ID,
  name: "Backend Engineer",
  description: "Payments platform",
  status: RoleStatus.Open,
  category: RoleCategory.Engineering,
  activeCandidateCount: 3,
  createdAt: NOW,
};

const ASSESSMENT_DETAIL = {
  id: ASSESSMENT_ID,
  roleCandidateId: ROLE_CANDIDATE_ID,
  status: AssessmentStatus.Submitted,
  briefTitle: "Payments service",
  candidateName: "Priya Shah",
  environment: AssessmentEnvironment.OwnHarness,
  roleId: ROLE_ID,
  roleName: "Backend Engineer",
} as AssessmentBusinessDetail;

const DEFAULT_ROWS: WorkspaceRows = {
  roleCandidateTargets: [ROLE_CANDIDATE_TARGET],
  roles: [OPEN_ROLE],
  candidates: [{ name: "Priya Shah", isSearchable: true }],
  existingRoleCandidates: [],
  members: [
    {
      organizationId: ORGANIZATION_ID,
      userId: ACTOR_ID,
      role: OrganizationRole.Admin,
    },
  ],
  roleAssessmentTargets: [
    { roleAssessment: HOSTED_ROLE_ASSESSMENT, roleName: "Backend Engineer" },
  ],
  openAssessments: [],
  sentAssessments: [{ total: 0 }],
  toolRows: [{ id: TOOL_MESSAGE_ID }],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Scoping filters are not evaluated by the fake, so an empty table stands in for an id
// the workspace does not own.
function buildTools(overrides: Partial<WorkspaceRows> = {}): BuiltTools {
  const rows: WorkspaceRows = { ...DEFAULT_ROWS, ...overrides };
  const fake = fakeCopilotDatabase(
    new Map<unknown, StagedCopilotRows>([
      // The role candidate target read joins the candidate; the shortlist's other-role-candidates read does not.
      [
        roleCandidate,
        (query) =>
          query.joins.includes(candidateProfile)
            ? rows.roleCandidateTargets
            : rows.existingRoleCandidates,
      ],
      [role, rows.roles],
      [candidateProfile, rows.candidates],
      [member, rows.members],
      [roleAssessment, rows.roleAssessmentTargets],
      // The open-assessment read takes one row; the sent count is unbounded.
      [
        assessment,
        (query) =>
          query.limit === undefined
            ? rows.sentAssessments
            : rows.openAssessments,
      ],
      [copilotMessage, rows.toolRows],
    ]),
  );
  const tools = buildActionTools({
    organizationId: ORGANIZATION_ID,
    actorUserId: ACTOR_ID,
    threadId: THREAD_ID,
    now: NOW,
    database: fake.database,
  });
  return { fake, tools };
}

/** The staged target rows for the hosted role assessment with some columns changed. */
function hostedWith(
  overrides: Partial<RoleAssessment>,
): RoleAssessmentTargetRow[] {
  return [
    {
      roleAssessment: { ...HOSTED_ROLE_ASSESSMENT, ...overrides },
      roleName: "Backend Engineer",
    },
  ];
}

function toolNamed(
  tools: ToolDefinition<CopilotToolName>[],
  name: CopilotToolName,
): ToolDefinition<CopilotToolName> {
  const tool = tools.find((candidate) => candidate.name === name);
  if (tool === undefined) throw new Error(`no tool named ${name}`);
  return tool;
}

function runTool(
  overrides: Partial<WorkspaceRows>,
  name: CopilotToolName,
  input: unknown,
): RunningTool {
  const built = buildTools(overrides);
  return {
    ...built,
    result: toolNamed(built.tools, name).execute(input, CONTEXT),
  };
}

// The loop turns only an AppError into an error result the model reads, so a refusal
// must be one, and must leave no action behind.
async function expectRefusal(
  { fake, result }: RunningTool,
  errorClass: ErrorClass,
): Promise<void> {
  const error = await result.then(
    () => {
      throw new Error("the tool proposed instead of refusing");
    },
    (rejection: unknown) => rejection,
  );
  expect(error).toBeInstanceOf(errorClass);
  expect(error).toBeInstanceOf(AppError);
  expect(fake.inserts).toEqual([]);
}

// Every proposal lands as exactly one pending row on this turn's tool message.
function expectOnePendingAction(
  fake: FakeCopilotDatabase,
): Record<string, unknown> {
  expect(fake.inserts).toHaveLength(1);
  const [write] = fake.inserts;
  expect(write?.table).toBe(copilotAction);
  expect(write?.values).toMatchObject({
    organizationId: ORGANIZATION_ID,
    threadId: THREAD_ID,
    messageId: TOOL_MESSAGE_ID,
    callId: CALL_ID,
    status: CopilotActionStatus.Pending,
    proposedByUserId: ACTOR_ID,
    proposedAt: NOW,
    expiresAt: new Date(NOW.getTime() + COPILOT_ACTION_TTL_MS),
  });
  return write?.values ?? {};
}

function proposalResult(summary: string): Record<string, unknown> {
  return {
    actionId: "inserted_1",
    status: CopilotActionStatus.Pending,
    summary,
    note: expect.stringContaining("Nothing has changed yet"),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildActionTools", () => {
  describe("proposal row", () => {
    test("attaches to this turn's streaming tool row for the call", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.AddRoleCandidateNote,
        {
          roleCandidateId: ROLE_CANDIDATE_ID,
          body: "Strong systems answers",
        },
      );
      await result;

      const toolRowQuery = fake.queries.find(
        (query) => query.from === copilotMessage,
      );
      expect(renderCondition(toolRowQuery?.where).params).toEqual([
        THREAD_ID,
        CopilotMessageStatus.Streaming,
        CALL_ID,
      ]);
    });

    test("without a streaming tool row nothing is stored and the turn fails", async () => {
      const { fake, result } = runTool(
        { toolRows: [] },
        CopilotToolName.CreateRole,
        { name: "Designer", description: null, category: null },
      );

      await expect(result).rejects.toThrow(
        `Proposal without a streaming tool row: ${CALL_ID}`,
      );
      await expect(result).rejects.not.toBeInstanceOf(AppError);
      expect(fake.inserts).toEqual([]);
    });
  });

  describe("set_role_candidate_status", () => {
    test("stores a pending outcome with the status the role candidate had", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.SetRoleCandidateStatus,
        {
          roleCandidateId: ROLE_CANDIDATE_ID,
          status: RoleCandidateStatus.Rejected,
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult("Mark Priya Shah as rejected on Backend Engineer"),
      );
      expect(expectOnePendingAction(fake)).toMatchObject({
        kind: CopilotActionKind.SetRoleCandidateStatus,
        input: {
          kind: CopilotActionKind.SetRoleCandidateStatus,
          roleCandidateId: ROLE_CANDIDATE_ID,
          status: RoleCandidateStatus.Rejected,
        },
        preview: {
          kind: CopilotActionKind.SetRoleCandidateStatus,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          fromStatus: RoleCandidateStatus.Active,
          toStatus: RoleCandidateStatus.Rejected,
        },
      });
    });

    test("reads the role candidate scoped to the workspace", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.SetRoleCandidateStatus,
        {
          roleCandidateId: ROLE_CANDIDATE_ID,
          status: RoleCandidateStatus.Rejected,
        },
      );
      await result;

      const roleCandidateQuery = fake.queries.find(
        (query) => query.from === roleCandidate,
      );
      expect(renderCondition(roleCandidateQuery?.where).params).toEqual([
        ROLE_CANDIDATE_ID,
        ORGANIZATION_ID,
      ]);
    });

    test("words reopening a closed role candidate as a reopen", async () => {
      const { result } = runTool(
        {
          roleCandidateTargets: [
            {
              ...ROLE_CANDIDATE_TARGET,
              roleCandidate: {
                ...ROLE_CANDIDATE_TARGET.roleCandidate,
                status: RoleCandidateStatus.Withdrawn,
              },
            },
          ],
        },
        CopilotToolName.SetRoleCandidateStatus,
        {
          roleCandidateId: ROLE_CANDIDATE_ID,
          status: RoleCandidateStatus.Active,
        },
      );

      await expect(result).resolves.toMatchObject({
        summary: "Reopen Priya Shah on Backend Engineer",
      });
    });

    test("refuses a status the role candidate already has", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.SetRoleCandidateStatus, {
          roleCandidateId: ROLE_CANDIDATE_ID,
          status: RoleCandidateStatus.Active,
        }),
        CopilotActionNoChangeError,
      );
    });

    test("refuses a role candidate id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { roleCandidateTargets: [] },
          CopilotToolName.SetRoleCandidateStatus,
          {
            roleCandidateId: "role_candidate_foreign",
            status: RoleCandidateStatus.Hired,
          },
        ),
        RoleCandidateNotFoundError,
      );
    });
  });

  describe("add_role_candidate_note", () => {
    test("stores a pending note under the database's names", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.AddRoleCandidateNote,
        {
          roleCandidateId: ROLE_CANDIDATE_ID,
          body: "Strong systems answers",
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult("Add a note on Priya Shah for Backend Engineer"),
      );
      expect(expectOnePendingAction(fake)).toMatchObject({
        kind: CopilotActionKind.AddRoleCandidateNote,
        input: {
          kind: CopilotActionKind.AddRoleCandidateNote,
          roleCandidateId: ROLE_CANDIDATE_ID,
          body: "Strong systems answers",
        },
        preview: {
          kind: CopilotActionKind.AddRoleCandidateNote,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          body: "Strong systems answers",
        },
      });
    });

    test("refuses a role candidate id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { roleCandidateTargets: [] },
          CopilotToolName.AddRoleCandidateNote,
          {
            roleCandidateId: "role_candidate_foreign",
            body: "Hello",
          },
        ),
        RoleCandidateNotFoundError,
      );
    });
  });

  describe("create_role", () => {
    test("guesses a missing category", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CreateRole, {
        name: "Platform Engineer",
        description: null,
        category: null,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          `Create the ${ROLE_CATEGORY_LABELS[RoleCategory.Engineering]} role Platform Engineer`,
        ),
      );
      expect(expectOnePendingAction(fake)).toMatchObject({
        kind: CopilotActionKind.CreateRole,
        input: {
          kind: CopilotActionKind.CreateRole,
          name: "Platform Engineer",
          description: null,
          category: RoleCategory.Engineering,
        },
        preview: {
          kind: CopilotActionKind.CreateRole,
          name: "Platform Engineer",
          description: null,
          category: RoleCategory.Engineering,
          categoryGuessed: true,
        },
      });
    });

    test("keeps a category the model chose", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CreateRole, {
        name: "Platform Engineer",
        description: "Owns the build",
        category: RoleCategory.Operations,
      });
      await result;

      expect(expectOnePendingAction(fake)).toMatchObject({
        input: { category: RoleCategory.Operations },
        preview: { category: RoleCategory.Operations, categoryGuessed: false },
      });
    });
  });

  describe("shortlist_candidate", () => {
    test("stores a pending shortlist with the candidate's other role candidates", async () => {
      const { fake, result } = runTool(
        {
          existingRoleCandidates: [
            {
              roleId: "role_2",
              roleName: "Staff Engineer",
              status: RoleCandidateStatus.Rejected,
            },
          ],
        },
        CopilotToolName.ShortlistCandidate,
        { roleId: ROLE_ID, candidateProfileId: PROFILE_ID },
      );

      await expect(result).resolves.toEqual(
        proposalResult("Shortlist Priya Shah into Backend Engineer"),
      );
      expect(expectOnePendingAction(fake)).toMatchObject({
        kind: CopilotActionKind.ShortlistCandidate,
        input: {
          kind: CopilotActionKind.ShortlistCandidate,
          roleId: ROLE_ID,
          candidateProfileId: PROFILE_ID,
        },
        preview: {
          kind: CopilotActionKind.ShortlistCandidate,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          otherRoleCandidates: [
            {
              roleName: "Staff Engineer",
              status: RoleCandidateStatus.Rejected,
            },
          ],
        },
      });
    });

    test("refuses a role id from another workspace", async () => {
      await expectRefusal(
        runTool({ roles: [] }, CopilotToolName.ShortlistCandidate, {
          roleId: "role_foreign",
          candidateProfileId: PROFILE_ID,
        }),
        RoleNotFoundError,
      );
    });

    test("refuses a closed role", async () => {
      await expectRefusal(
        runTool(
          { roles: [{ ...OPEN_ROLE, status: RoleStatus.Closed }] },
          CopilotToolName.ShortlistCandidate,
          { roleId: ROLE_ID, candidateProfileId: PROFILE_ID },
        ),
        RoleClosedError,
      );
    });

    test("refuses an unknown candidate", async () => {
      await expectRefusal(
        runTool({ candidates: [] }, CopilotToolName.ShortlistCandidate, {
          roleId: ROLE_ID,
          candidateProfileId: "prof_unknown",
        }),
        CopilotEntityNotFoundError,
      );
    });

    test("refuses a candidate who is not open to contact", async () => {
      await expectRefusal(
        runTool(
          { candidates: [{ name: "Priya Shah", isSearchable: false }] },
          CopilotToolName.ShortlistCandidate,
          { roleId: ROLE_ID, candidateProfileId: PROFILE_ID },
        ),
        CandidateNotSearchableError,
      );
    });

    test("refuses a candidate who is already a role candidate in the role", async () => {
      await expectRefusal(
        runTool(
          {
            existingRoleCandidates: [
              {
                roleId: ROLE_ID,
                roleName: "Backend Engineer",
                status: RoleCandidateStatus.Active,
              },
            ],
          },
          CopilotToolName.ShortlistCandidate,
          { roleId: ROLE_ID, candidateProfileId: PROFILE_ID },
        ),
        CandidateAlreadyInRoleError,
      );
    });
  });

  describe("issue_assessment", () => {
    test("stores a pending issue with the default invitation window resolved", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.IssueAssessment,
        ISSUE_INPUT,
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          `Issue the Payments service assessment to Priya Shah for Backend Engineer, the invitation open for ${ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS} days`,
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.IssueAssessment,
        roleCandidateId: ROLE_CANDIDATE_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        expiresInDays: ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
        dueInDays: null,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.IssueAssessment,
        candidateName: "Priya Shah",
        roleName: "Backend Engineer",
        assessmentTitle: "Payments service",
        expectedHours: 4,
        expiresInDays: ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
        dueInDays: null,
        deadlineDays: 5,
        timeLimitMinutes: null,
      });
    });

    test("a timed one carries its clock on the card", async () => {
      const { fake, result } = runTool(
        {
          roleAssessmentTargets: hostedWith({
            format: AssessmentFormat.Timed,
            timeLimitMinutes: 90,
            expectedHours: 2,
          }),
        },
        CopilotToolName.IssueAssessment,
        ISSUE_INPUT,
      );
      await result;

      expect(expectOnePendingAction(fake).preview).toMatchObject({
        expectedHours: 2,
        timeLimitMinutes: 90,
      });
    });

    test("allows a due date on the day the invitation lapses", async () => {
      const { fake, result } = runTool({}, CopilotToolName.IssueAssessment, {
        ...ISSUE_INPUT,
        expiresInDays: 3,
        dueInDays: 3,
      });
      await result;

      expect(expectOnePendingAction(fake)).toMatchObject({
        input: { expiresInDays: 3, dueInDays: 3 },
      });
    });

    test("refuses a Member", async () => {
      await expectRefusal(
        runTool(
          { members: PLAIN_MEMBERS },
          CopilotToolName.IssueAssessment,
          ISSUE_INPUT,
        ),
        OrganizationRoleRequiredError,
      );
    });

    test("refuses a role candidate id from another workspace", async () => {
      await expectRefusal(
        runTool({ roleCandidateTargets: [] }, CopilotToolName.IssueAssessment, {
          ...ISSUE_INPUT,
          roleCandidateId: "role_candidate_foreign",
        }),
        RoleCandidateNotFoundError,
      );
    });

    test("refuses a role candidate whose role is closed", async () => {
      await expectRefusal(
        runTool(
          {
            roleCandidateTargets: [
              { ...ROLE_CANDIDATE_TARGET, roleStatus: RoleStatus.Closed },
            ],
          },
          CopilotToolName.IssueAssessment,
          ISSUE_INPUT,
        ),
        RoleClosedError,
      );
    });

    test("refuses a role assessment id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { roleAssessmentTargets: [] },
          CopilotToolName.IssueAssessment,
          {
            ...ISSUE_INPUT,
            roleAssessmentId: "role_assessment_foreign",
          },
        ),
        RoleAssessmentNotFoundError,
      );
    });

    test.each([RoleAssessmentStatus.Draft, RoleAssessmentStatus.Archived])(
      "refuses a %s role assessment",
      async (status) => {
        await expectRefusal(
          runTool(
            { roleAssessmentTargets: hostedWith({ status }) },
            CopilotToolName.IssueAssessment,
            ISSUE_INPUT,
          ),
          RoleAssessmentNotActiveError,
        );
      },
    );

    test("refuses a role assessment on another of the workspace's roles", async () => {
      await expectRefusal(
        runTool(
          { roleAssessmentTargets: hostedWith({ roleId: "role_other" }) },
          CopilotToolName.IssueAssessment,
          ISSUE_INPUT,
        ),
        RoleAssessmentNotOnRoleError,
      );
    });

    test("refuses a due date for a timed one", async () => {
      await expectRefusal(
        runTool(
          {
            roleAssessmentTargets: hostedWith({
              format: AssessmentFormat.Timed,
              timeLimitMinutes: 90,
            }),
          },
          CopilotToolName.IssueAssessment,
          { ...ISSUE_INPUT, expiresInDays: 3, dueInDays: 5 },
        ),
        AssessmentTimedDueAtNotAllowedError,
      );
    });

    test("refuses work due before the invitation lapses", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.IssueAssessment, {
          ...ISSUE_INPUT,
          expiresInDays: 5,
          dueInDays: 4,
        }),
        AssessmentDueBeforeInvitationExpiryError,
      );
    });

    test("measures an early due date against the default invitation window", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.IssueAssessment, {
          ...ISSUE_INPUT,
          dueInDays: ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS - 1,
        }),
        AssessmentDueBeforeInvitationExpiryError,
      );
    });

    test("refuses a candidate with this role assessment already open", async () => {
      await expectRefusal(
        runTool(
          { openAssessments: [{ id: "asm_open" }] },
          CopilotToolName.IssueAssessment,
          ISSUE_INPUT,
        ),
        AssessmentAlreadyOpenError,
      );
    });
  });

  describe("update_role", () => {
    beforeEach(() => {
      loadRoleSettingsMock
        .mockReset()
        .mockResolvedValue({ role: ROLE_SUMMARY, roleAssessments: [] });
    });

    test("stores only the fields that change, with from and to on the card", async () => {
      const { fake, result } = runTool({}, CopilotToolName.UpdateRole, {
        roleId: ROLE_ID,
        name: "Platform Engineer",
        description: null,
        category: RoleCategory.Engineering,
        status: RoleStatus.Closed,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer: rename it Platform Engineer, close it",
        ),
      );
      expect(loadRoleSettingsMock).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: ORGANIZATION_ID,
          roleId: ROLE_ID,
        }),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRole,
        roleId: ROLE_ID,
        name: "Platform Engineer",
        status: RoleStatus.Closed,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.UpdateRole,
        roleName: "Backend Engineer",
        name: { from: "Backend Engineer", to: "Platform Engineer" },
        description: null,
        category: null,
        status: { from: RoleStatus.Open, to: RoleStatus.Closed },
      });
    });

    test("an empty description clears it", async () => {
      const { fake, result } = runTool({}, CopilotToolName.UpdateRole, {
        roleId: ROLE_ID,
        name: null,
        description: "",
        category: null,
        status: null,
      });

      await expect(result).resolves.toEqual(
        proposalResult("On Backend Engineer: clear its description"),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toMatchObject({ description: null });
      expect(values.preview).toMatchObject({
        description: { from: "Payments platform", to: null },
      });
    });

    test("refuses an edit that changes nothing", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.UpdateRole, {
          roleId: ROLE_ID,
          name: "Backend Engineer",
          description: null,
          category: null,
          status: RoleStatus.Open,
        }),
        CopilotActionNoChangeError,
      );
    });

    test("refuses a role id from another workspace", async () => {
      loadRoleSettingsMock.mockRejectedValue(new RoleNotFoundError());

      await expectRefusal(
        runTool({}, CopilotToolName.UpdateRole, {
          roleId: "role_foreign",
          name: "Anything",
          description: null,
          category: null,
          status: null,
        }),
        RoleNotFoundError,
      );
    });
  });

  describe("cancel_assessment", () => {
    beforeEach(() => {
      loadBusinessAssessmentMock.mockReset().mockResolvedValue({
        ...ASSESSMENT_DETAIL,
        status: AssessmentStatus.InProgress,
      });
    });

    test("stores a pending cancel that freezes work in progress", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CancelAssessment, {
        assessmentId: ASSESSMENT_ID,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "Cancel Priya Shah's Payments service assessment for Backend Engineer, freezing its repository",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.CancelAssessment,
        assessmentId: ASSESSMENT_ID,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.CancelAssessment,
        candidateName: "Priya Shah",
        roleName: "Backend Engineer",
        assessmentTitle: "Payments service",
        fromStatus: AssessmentStatus.InProgress,
        freezesRepository: true,
      });
    });

    test("an invitation not yet started has no repository to freeze", async () => {
      loadBusinessAssessmentMock.mockResolvedValue({
        ...ASSESSMENT_DETAIL,
        status: AssessmentStatus.Invited,
      });
      const { fake, result } = runTool({}, CopilotToolName.CancelAssessment, {
        assessmentId: ASSESSMENT_ID,
      });
      await result;

      expect(expectOnePendingAction(fake).preview).toMatchObject({
        fromStatus: AssessmentStatus.Invited,
        freezesRepository: false,
      });
    });

    test.each([
      AssessmentStatus.Completed,
      AssessmentStatus.Cancelled,
      AssessmentStatus.Declined,
    ])("refuses a %s assessment", async (status) => {
      loadBusinessAssessmentMock.mockResolvedValue({
        ...ASSESSMENT_DETAIL,
        status,
      });

      await expectRefusal(
        runTool({}, CopilotToolName.CancelAssessment, {
          assessmentId: ASSESSMENT_ID,
        }),
        AssessmentInvalidTransitionError,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool(
          {
            members: [
              {
                organizationId: ORGANIZATION_ID,
                userId: ACTOR_ID,
                role: OrganizationRole.Member,
              },
            ],
          },
          CopilotToolName.CancelAssessment,
          { assessmentId: ASSESSMENT_ID },
        ),
        OrganizationRoleRequiredError,
      );
      expect(loadBusinessAssessmentMock).not.toHaveBeenCalled();
    });
  });

  describe("complete_assessment", () => {
    beforeEach(() => {
      loadBusinessAssessmentMock
        .mockReset()
        .mockResolvedValue(ASSESSMENT_DETAIL);
    });

    test("stores a pending completion labelled from the assessment", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CompleteAssessment, {
        assessmentId: ASSESSMENT_ID,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "Complete Priya Shah's Payments service assessment for Backend Engineer",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.CompleteAssessment,
        assessmentId: ASSESSMENT_ID,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.CompleteAssessment,
        candidateName: "Priya Shah",
        roleName: "Backend Engineer",
        assessmentTitle: "Payments service",
      });
    });

    test("refuses an assessment that is not submitted", async () => {
      loadBusinessAssessmentMock.mockResolvedValue({
        ...ASSESSMENT_DETAIL,
        status: AssessmentStatus.InProgress,
      });

      await expectRefusal(
        runTool({}, CopilotToolName.CompleteAssessment, {
          assessmentId: ASSESSMENT_ID,
        }),
        AssessmentInvalidTransitionError,
      );
    });
  });

  describe("add_role_assessment", () => {
    test("stores a pending draft with the settings asked for and the default environment and evals", async () => {
      const { fake, result } = runTool({}, CopilotToolName.AddRoleAssessment, {
        ...ADD_ROLE_ASSESSMENT_INPUT,
        expectedHours: 6,
        deadlineDays: 7,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "Add the draft Rate limiter on Backend Engineer as ~6h, 7 days",
        ),
      );
      const content = {
        title: "Rate limiter",
        body: "Build a rate limiter.",
        stackTags: ["Go"],
        settings: {
          ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          expectedHours: 6,
          deadlineDays: 7,
        },
        templateRepositoryFullName: null,
        successCriteria: [],
        codeTaskReference: null,
        activate: false,
      };
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.AddRoleAssessment,
        roleId: ROLE_ID,
        ...content,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.AddRoleAssessment,
        roleName: "Backend Engineer",
        ...content,
      });
    });

    test("carries its success criteria into the draft and names them on the card", async () => {
      const { fake, result } = runTool({}, CopilotToolName.AddRoleAssessment, {
        ...ADD_ROLE_ASSESSMENT_INPUT,
        successCriteria: SUCCESS_CRITERIA,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "Add the draft Rate limiter on Backend Engineer as ~4h, 7 days, with 2 success criteria",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toMatchObject({ successCriteria: SUCCESS_CRITERIA });
      expect(values.preview).toMatchObject({
        successCriteria: SUCCESS_CRITERIA,
      });
    });

    test("a timed one derives its hours from its time limit and can go live", async () => {
      const { fake, result } = runTool({}, CopilotToolName.AddRoleAssessment, {
        ...ADD_ROLE_ASSESSMENT_INPUT,
        format: AssessmentFormat.Timed,
        expectedHours: 8,
        timeLimitMinutes: 90,
        activate: true,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "Add and activate Rate limiter on Backend Engineer as 90 min timed, start before invite expires",
        ),
      );
      expect(expectOnePendingAction(fake).input).toMatchObject({
        settings: {
          format: AssessmentFormat.Timed,
          expectedHours: 2,
          timeLimitMinutes: 90,
        },
        activate: true,
      });
    });

    test("turns the follow-up on when given questions", async () => {
      const { fake, result } = runTool({}, CopilotToolName.AddRoleAssessment, {
        ...ADD_ROLE_ASSESSMENT_INPUT,
        followUpQuestions: FOLLOW_UP_QUESTIONS,
        followUpWindowHours: 48,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "Add the draft Rate limiter on Backend Engineer as ~4h, 7 days, with a recorded follow-up of 2 questions",
        ),
      );
      expect(expectOnePendingAction(fake).input).toMatchObject({
        settings: {
          followUp: {
            enabled: true,
            windowHours: 48,
            questions: FOLLOW_UP_QUESTIONS,
          },
        },
      });
    });

    test("drops a time limit passed for a take-home", async () => {
      const { fake, result } = runTool({}, CopilotToolName.AddRoleAssessment, {
        ...ADD_ROLE_ASSESSMENT_INPUT,
        timeLimitMinutes: 60,
      });
      await result;

      expect(expectOnePendingAction(fake).input).toMatchObject({
        settings: { timeLimitMinutes: null },
      });
    });

    test("its input refuses a timed one without a time limit", () => {
      const { tools } = buildTools();
      const parsed = toolNamed(
        tools,
        CopilotToolName.AddRoleAssessment,
      ).inputSchema.safeParse({
        ...ADD_ROLE_ASSESSMENT_INPUT,
        format: AssessmentFormat.Timed,
      });

      expect(parsed.success).toBe(false);
    });

    test("carries a bug fix's type, checked repository and grader reference onto the card", async () => {
      validateTemplateRepositoryMock.mockResolvedValue({
        fullName: "Acme/Payments-Starter",
      });
      const { fake, result } = runTool({}, CopilotToolName.AddRoleAssessment, {
        ...ADD_ROLE_ASSESSMENT_INPUT,
        codeTaskType: CodeTaskType.BugFix,
        templateRepositoryFullName: "acme/payments-starter",
        codeTaskReference: BUG_FIX_REFERENCE,
        activate: true,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "Add and activate Rate limiter on Backend Engineer as ~4h, 7 days, with task type Fix a bug",
        ),
      );
      const values = expectOnePendingAction(fake);
      const typed = {
        settings: expect.objectContaining({
          codeTaskType: CodeTaskType.BugFix,
        }),
        templateRepositoryFullName: "Acme/Payments-Starter",
        codeTaskReference: BUG_FIX_REFERENCE,
      };
      expect(values.input).toMatchObject(typed);
      expect(values.preview).toMatchObject(typed);
    });

    test("refuses to go live as a bug fix with no grader reference", async () => {
      validateTemplateRepositoryMock.mockResolvedValue({
        fullName: "acme/payments-starter",
      });
      await expectRefusal(
        runTool({}, CopilotToolName.AddRoleAssessment, {
          ...ADD_ROLE_ASSESSMENT_INPUT,
          codeTaskType: CodeTaskType.BugFix,
          templateRepositoryFullName: "acme/payments-starter",
          activate: true,
        }),
        RoleAssessmentNotActiveError,
      );
    });

    test("refuses a grader reference for another task type", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.AddRoleAssessment, {
          ...ADD_ROLE_ASSESSMENT_INPUT,
          codeTaskType: CodeTaskType.Refactor,
          codeTaskReference: BUG_FIX_REFERENCE,
        }),
        AssessmentKindMismatchError,
      );
    });

    test("refuses a role the workspace does not own", async () => {
      await expectRefusal(
        runTool(
          { roles: [] },
          CopilotToolName.AddRoleAssessment,
          ADD_ROLE_ASSESSMENT_INPUT,
        ),
        RoleNotFoundError,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool(
          { members: PLAIN_MEMBERS },
          CopilotToolName.AddRoleAssessment,
          ADD_ROLE_ASSESSMENT_INPUT,
        ),
        OrganizationRoleRequiredError,
      );
    });
  });

  describe("update_role_assessment", () => {
    beforeEach(() => {
      validateTemplateRepositoryMock.mockReset();
    });

    test("stores the whole next settings, with from and to on the card", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          deadlineDays: 10,
          environment: AssessmentEnvironment.OwnHarness,
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          `On Backend Engineer's Payments service assessment: give 10 days to submit, run it on ${ASSESSMENT_ENVIRONMENT_LABELS[AssessmentEnvironment.OwnHarness].toLowerCase()}`,
        ),
      );
      const next: RoleAssessmentSettings = {
        ...HOSTED_SETTINGS,
        deadlineDays: 10,
        environment: AssessmentEnvironment.OwnHarness,
      };
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        settings: next,
      });
      // Settings alone never bump the version, even once it has been sent.
      expect(values.preview).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleName: "Backend Engineer",
        assessmentTitle: "Payments service",
        version: 2,
        bumpsVersion: false,
        title: null,
        body: null,
        stackTags: null,
        templateRepository: null,
        settings: { from: HOSTED_SETTINGS, to: next },
        successCriteria: null,
        codeTaskReference: null,
      });
    });

    test("stores a criteria-only edit as content, with the whole before and after", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        { ...ROLE_ASSESSMENT_EDIT_INPUT, successCriteria: SUCCESS_CRITERIA },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer's Payments service assessment: rewrite its success criteria",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        successCriteria: SUCCESS_CRITERIA,
      });
      expect(values.preview).toMatchObject({
        bumpsVersion: true,
        settings: null,
        successCriteria: { from: [], to: SUCCESS_CRITERIA },
      });
    });

    test("stores a grader reference edit as content, with the whole before and after", async () => {
      const { fake, result } = runTool(
        {
          roleAssessmentTargets: hostedWith({
            codeTaskType: CodeTaskType.BugFix,
          }),
        },
        CopilotToolName.UpdateRoleAssessment,
        { ...ROLE_ASSESSMENT_EDIT_INPUT, codeTaskReference: BUG_FIX_REFERENCE },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer's Payments service assessment: rewrite its grader reference",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        codeTaskReference: BUG_FIX_REFERENCE,
      });
      expect(values.preview).toMatchObject({
        bumpsVersion: true,
        codeTaskReference: { from: null, to: BUG_FIX_REFERENCE },
      });
    });

    test("refuses a grader reference that already reads that way", async () => {
      await expectRefusal(
        runTool(
          {
            roleAssessmentTargets: hostedWith({
              codeTaskType: CodeTaskType.BugFix,
              codeTaskReference: BUG_FIX_REFERENCE,
            }),
          },
          CopilotToolName.UpdateRoleAssessment,
          {
            ...ROLE_ASSESSMENT_EDIT_INPUT,
            codeTaskReference: structuredClone(BUG_FIX_REFERENCE),
          },
        ),
        CopilotActionNoChangeError,
      );
    });

    test("refuses a grader reference on a general task", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.UpdateRoleAssessment, {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          codeTaskReference: BUG_FIX_REFERENCE,
        }),
        AssessmentKindMismatchError,
      );
    });

    test("refuses criteria that already read that way", async () => {
      await expectRefusal(
        runTool(
          {
            roleAssessmentTargets: hostedWith({
              successCriteria: SUCCESS_CRITERIA,
            }),
          },
          CopilotToolName.UpdateRoleAssessment,
          { ...ROLE_ASSESSMENT_EDIT_INPUT, successCriteria: SUCCESS_CRITERIA },
        ),
        CopilotActionNoChangeError,
      );
    });

    test("stores a body edit with the whole before and after", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          bodyEdits: [
            {
              find: "Idempotent charges.",
              replace: "Idempotent charges and refunds.",
            },
          ],
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer's Payments service assessment: edit its brief",
        ),
      );
      const editedBody =
        "Build a payments service.\n\n## Requirements\n\nIdempotent charges and refunds.";
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        body: editedBody,
      });
      expect(values.preview).toMatchObject({
        bumpsVersion: true,
        title: null,
        body: { from: HOSTED_ROLE_ASSESSMENT.body, to: editedBody },
        settings: null,
      });
    });

    test("carries content and settings changes together", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          title: "Payments API",
          deadlineDays: 10,
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer's Payments service assessment: retitle it Payments API, give 10 days to submit",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        title: "Payments API",
        settings: { ...HOSTED_SETTINGS, deadlineDays: 10 },
      });
      expect(values.preview).toMatchObject({
        bumpsVersion: true,
        title: { from: "Payments service", to: "Payments API" },
        settings: { from: HOSTED_SETTINGS },
      });
    });

    test("carries only the fields that change", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          title: "Payments service",
          stackTags: ["TypeScript"],
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer's Payments service assessment: retag its stack",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        stackTags: ["TypeScript"],
      });
      expect(values.preview).toMatchObject({
        title: null,
        body: null,
        stackTags: { from: ["TypeScript", "Postgres"], to: ["TypeScript"] },
      });
    });

    test("new follow-up questions on a sent assessment make a new version", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          followUpEnabled: true,
          followUpQuestions: FOLLOW_UP_QUESTIONS,
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer's Payments service assessment: add a recorded follow-up of 2 questions within 3 days of submitting",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toMatchObject({
        settings: {
          followUp: {
            enabled: true,
            windowHours: 72,
            questions: FOLLOW_UP_QUESTIONS,
          },
        },
      });
      expect(values.preview).toMatchObject({ bumpsVersion: true });
    });

    test("a new follow-up window alone keeps the version", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        { ...ROLE_ASSESSMENT_EDIT_INPUT, followUpWindowHours: 168 },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer's Payments service assessment: allow 7 days for the follow-up",
        ),
      );
      expect(expectOnePendingAction(fake).preview).toMatchObject({
        bumpsVersion: false,
      });
    });

    test("refuses a follow-up turned on with no questions", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.UpdateRoleAssessment, {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          followUpEnabled: true,
        }),
        CopilotBriefEditError,
      );
    });

    test("a role assessment never sent keeps its version", async () => {
      const { fake, result } = runTool(
        { roleAssessmentTargets: hostedWith({ firstIssuedAt: null }) },
        CopilotToolName.UpdateRoleAssessment,
        { ...ROLE_ASSESSMENT_EDIT_INPUT, title: "Payments API" },
      );
      await result;

      expect(expectOnePendingAction(fake).preview).toMatchObject({
        bumpsVersion: false,
        title: { from: "Payments service", to: "Payments API" },
      });
    });

    test.each([
      ["is not in the brief", "Refunds."],
      ["appears more than once", "service"],
    ])("refuses an edit whose find text %s", async (_reason, find) => {
      await expectRefusal(
        runTool(
          {
            roleAssessmentTargets: hostedWith({
              body: "A service. Another service.",
            }),
          },
          CopilotToolName.UpdateRoleAssessment,
          {
            ...ROLE_ASSESSMENT_EDIT_INPUT,
            bodyEdits: [{ find, replace: "x" }],
          },
        ),
        CopilotBriefEditError,
      );
    });

    test("refuses a whole-body rewrite of a brief longer than get_role_assessment shows", async () => {
      await expectRefusal(
        runTool(
          {
            roleAssessmentTargets: hostedWith({
              body: "a".repeat(COPILOT_BRIEF_BODY_MAX_CHARS + 1),
            }),
          },
          CopilotToolName.UpdateRoleAssessment,
          { ...ROLE_ASSESSMENT_EDIT_INPUT, body: "A shorter brief." },
        ),
        CopilotBriefEditError,
      );
    });

    test("checks a new template repository and stores GitHub's casing", async () => {
      validateTemplateRepositoryMock.mockResolvedValue({
        fullName: "Acme/Payments-Template",
      });
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          templateRepositoryFullName: "acme/payments-template",
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "On Backend Engineer's Payments service assessment: change its starting repository",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        templateRepositoryFullName: "Acme/Payments-Template",
      });
      expect(values.preview).toMatchObject({
        templateRepository: { from: null, to: "Acme/Payments-Template" },
      });
    });

    test("an empty template repository clears it without asking GitHub", async () => {
      const { fake, result } = runTool(
        {
          roleAssessmentTargets: hostedWith({
            templateRepositoryFullName: "acme/starter",
          }),
        },
        CopilotToolName.UpdateRoleAssessment,
        { ...ROLE_ASSESSMENT_EDIT_INPUT, templateRepositoryFullName: " " },
      );
      await result;

      expect(validateTemplateRepositoryMock).not.toHaveBeenCalled();
      expect(expectOnePendingAction(fake).input).toMatchObject({
        templateRepositoryFullName: null,
      });
    });

    test("making it timed derives the hours from the time limit", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          format: AssessmentFormat.Timed,
          timeLimitMinutes: 120,
        },
      );
      await result;

      expect(expectOnePendingAction(fake).preview).toMatchObject({
        settings: {
          from: { format: AssessmentFormat.TakeHome, expectedHours: 4 },
          to: {
            format: AssessmentFormat.Timed,
            expectedHours: 2,
            timeLimitMinutes: 120,
          },
        },
      });
    });

    test("stores a new evals list once each", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.UpdateRoleAssessment,
        {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          enabledEvals: [AssessmentEval.Code, AssessmentEval.Code],
        },
      );
      await result;

      expect(expectOnePendingAction(fake).input).toMatchObject({
        settings: { enabledEvals: [AssessmentEval.Code] },
      });
    });

    test("refuses making it timed without a time limit", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.UpdateRoleAssessment, {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          format: AssessmentFormat.Timed,
        }),
        CopilotBriefEditError,
      );
    });

    test.each<[string, RoleAssessmentEditChange]>([
      ["a setting it already has", { deadlineDays: 5 }],
      [
        "the same evals in another order",
        {
          enabledEvals: [AssessmentEval.Steering, AssessmentEval.Code],
        },
      ],
      [
        "the title and stack it already has",
        { title: "Payments service", stackTags: ["TypeScript", "Postgres"] },
      ],
    ])("refuses %s as no change", async (_name, change) => {
      await expectRefusal(
        runTool({}, CopilotToolName.UpdateRoleAssessment, {
          ...ROLE_ASSESSMENT_EDIT_INPUT,
          ...change,
        }),
        CopilotActionNoChangeError,
      );
    });

    test("refuses an archived role assessment", async () => {
      await expectRefusal(
        runTool(
          {
            roleAssessmentTargets: hostedWith({
              status: RoleAssessmentStatus.Archived,
            }),
          },
          CopilotToolName.UpdateRoleAssessment,
          { ...ROLE_ASSESSMENT_EDIT_INPUT, deadlineDays: 10 },
        ),
        RoleAssessmentNotActiveError,
      );
    });

    test("refuses a role assessment the workspace does not own", async () => {
      await expectRefusal(
        runTool(
          { roleAssessmentTargets: [] },
          CopilotToolName.UpdateRoleAssessment,
          { ...ROLE_ASSESSMENT_EDIT_INPUT, deadlineDays: 10 },
        ),
        RoleAssessmentNotFoundError,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool(
          { members: PLAIN_MEMBERS },
          CopilotToolName.UpdateRoleAssessment,
          { ...ROLE_ASSESSMENT_EDIT_INPUT, deadlineDays: 10 },
        ),
        OrganizationRoleRequiredError,
      );
    });
  });

  describe("set_role_assessment_status", () => {
    test("stores a pending publish of a draft", async () => {
      const { fake, result } = runTool(
        {
          roleAssessmentTargets: hostedWith({
            status: RoleAssessmentStatus.Draft,
          }),
        },
        CopilotToolName.SetRoleAssessmentStatus,
        { ...ROLE_ASSESSMENT_INPUT, status: RoleAssessmentStatus.Active },
      );

      await expect(result).resolves.toEqual(
        proposalResult("Publish Payments service on Backend Engineer"),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.SetRoleAssessmentStatus,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        status: RoleAssessmentStatus.Active,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.SetRoleAssessmentStatus,
        roleName: "Backend Engineer",
        assessmentTitle: "Payments service",
        from: RoleAssessmentStatus.Draft,
        to: RoleAssessmentStatus.Active,
      });
    });

    test("names any other status in lower case", async () => {
      const { result } = runTool({}, CopilotToolName.SetRoleAssessmentStatus, {
        ...ROLE_ASSESSMENT_INPUT,
        status: RoleAssessmentStatus.Archived,
      });

      await expect(result).resolves.toEqual(
        proposalResult("Move Payments service on Backend Engineer to archived"),
      );
    });

    test("refuses a status it already has", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.SetRoleAssessmentStatus, {
          ...ROLE_ASSESSMENT_INPUT,
          status: RoleAssessmentStatus.Active,
        }),
        CopilotActionNoChangeError,
      );
    });

    test("refuses publishing an empty brief", async () => {
      await expectRefusal(
        runTool(
          {
            roleAssessmentTargets: hostedWith({
              status: RoleAssessmentStatus.Draft,
              body: " ",
            }),
          },
          CopilotToolName.SetRoleAssessmentStatus,
          { ...ROLE_ASSESSMENT_INPUT, status: RoleAssessmentStatus.Active },
        ),
        RoleAssessmentNotActiveError,
      );
    });

    test("refuses a role assessment the workspace does not own", async () => {
      await expectRefusal(
        runTool(
          { roleAssessmentTargets: [] },
          CopilotToolName.SetRoleAssessmentStatus,
          { ...ROLE_ASSESSMENT_INPUT, status: RoleAssessmentStatus.Draft },
        ),
        RoleAssessmentNotFoundError,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool(
          { members: PLAIN_MEMBERS },
          CopilotToolName.SetRoleAssessmentStatus,
          {
            ...ROLE_ASSESSMENT_INPUT,
            status: RoleAssessmentStatus.Archived,
          },
        ),
        OrganizationRoleRequiredError,
      );
    });
  });

  describe("remove_role_assessment", () => {
    test("stores a pending removal with the assessments it keeps", async () => {
      const { fake, result } = runTool(
        { sentAssessments: [{ total: 3 }] },
        CopilotToolName.RemoveRoleAssessment,
        ROLE_ASSESSMENT_INPUT,
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "Take Payments service off Backend Engineer, keeping the 3 assessments already sent",
        ),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.RemoveRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.RemoveRoleAssessment,
        roleName: "Backend Engineer",
        assessmentTitle: "Payments service",
        sentCount: 3,
      });
    });

    test("counts only the attempts on this role assessment", async () => {
      const { fake, result } = runTool(
        {},
        CopilotToolName.RemoveRoleAssessment,
        ROLE_ASSESSMENT_INPUT,
      );

      await expect(result).resolves.toEqual(
        proposalResult("Take Payments service off Backend Engineer"),
      );
      const sentQuery = fake.queries.find(
        (query) => query.from === assessment && query.limit === undefined,
      );
      expect(renderCondition(sentQuery?.where).params).toEqual([
        ROLE_ASSESSMENT_ID,
      ]);
    });

    test("refuses one already archived", async () => {
      await expectRefusal(
        runTool(
          {
            roleAssessmentTargets: hostedWith({
              status: RoleAssessmentStatus.Archived,
            }),
          },
          CopilotToolName.RemoveRoleAssessment,
          ROLE_ASSESSMENT_INPUT,
        ),
        CopilotActionNoChangeError,
      );
    });

    test("refuses a role assessment the workspace does not own", async () => {
      await expectRefusal(
        runTool(
          { roleAssessmentTargets: [] },
          CopilotToolName.RemoveRoleAssessment,
          ROLE_ASSESSMENT_INPUT,
        ),
        RoleAssessmentNotFoundError,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool(
          { members: PLAIN_MEMBERS },
          CopilotToolName.RemoveRoleAssessment,
          ROLE_ASSESSMENT_INPUT,
        ),
        OrganizationRoleRequiredError,
      );
    });
  });
});
