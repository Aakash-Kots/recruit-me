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
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  CopilotActionKind,
  CopilotActionStatus,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { OrganizationRole } from "@/lib/enums/organizations";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import {
  AssessmentAlreadyOpenError,
  AssessmentDueBeforeInvitationExpiryError,
  AssessmentInvalidTransitionError,
  BriefNotActiveError,
  BriefNotFoundError,
  BriefNotOnRoleError,
} from "@/lib/errors/assessments";
import { AppError } from "@/lib/errors/common";
import {
  CopilotActionNoChangeError,
  CopilotBriefEditError,
  CopilotEntityNotFoundError,
} from "@/lib/errors/copilot";
import {
  LeadAlreadyInRoleError,
  LeadCandidateNotSearchableError,
  LeadNotFoundError,
} from "@/lib/errors/leads";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import {
  BriefAlreadyOnRoleError,
  RoleAssessmentNotFoundError,
  RoleClosedError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import type { ToolDefinition, ToolExecutionContext } from "@/lib/types/ai";
import type { AssessmentBusinessDetail } from "@/lib/types/assessments";
import type {
  RoleAssessmentSettings,
  UpdateRoleAssessmentToolInput,
} from "@/lib/schemas";
import type { RoleSummary } from "@/lib/types/roles";
import {
  assessment,
  assessmentBrief,
  candidateProfile,
  copilotAction,
  copilotMessage,
  lead,
  member,
  role,
  roleAssessment,
} from "@/server/db/schema";
import type {
  AssessmentBrief,
  Lead,
  OrganizationMember,
  Role,
  RoleAssessment,
} from "@/server/db/types";
import { buildActionTools } from "@/server/services/copilot/build-action-tools";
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
vi.mock(
  "@/server/services/assessment-briefs/validate-template-repository",
  () => ({ validateTemplateRepository: validateTemplateRepositoryMock }),
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadTargetRow = {
  lead: Pick<
    Lead,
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

type ExistingLeadRow = {
  roleId: string;
  roleName: string;
  status: LeadStatus;
};

type MemberRow = Pick<OrganizationMember, "organizationId" | "userId" | "role">;

type BriefRow = Pick<
  AssessmentBrief,
  | "id"
  | "organizationId"
  | "title"
  | "status"
  | "body"
  | "stackTags"
  | "templateRepositoryFullName"
  | "version"
  | "firstIssuedAt"
>;

type RoleAssessmentRow = Pick<
  RoleAssessment,
  | "id"
  | "organizationId"
  | "roleId"
  | "briefId"
  | "format"
  | "expectedHours"
  | "deadlineDays"
  | "timeLimitMinutes"
  | "startWindowHours"
  | "environment"
  | "enabledEvals"
  | "archivedAt"
>;

type IdRow = {
  id: string;
};

type CountRow = {
  total: number;
};

// What each table answers; a test overrides only the rows its case turns on.
type WorkspaceRows = {
  leadTargets: LeadTargetRow[];
  roles: RoleRow[];
  candidates: CandidateRow[];
  existingLeads: ExistingLeadRow[];
  members: MemberRow[];
  briefs: BriefRow[];
  /** The role's active assessment of the brief; empty stands in for a brief the role does not give out. */
  roleAssessments: RoleAssessmentRow[];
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
const LEAD_ID = "lead_1";
const ROLE_ID = "role_1";
const PROFILE_ID = "prof_1";
const BRIEF_ID = "brief_1";

const NOW = new Date("2026-09-26T12:00:00.000Z");

const CONTEXT: ToolExecutionContext = { callId: CALL_ID };

const LEAD_TARGET: LeadTargetRow = {
  lead: {
    id: LEAD_ID,
    organizationId: ORGANIZATION_ID,
    roleId: ROLE_ID,
    candidateProfileId: PROFILE_ID,
    status: LeadStatus.Active,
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

const ACTIVE_BRIEF: BriefRow = {
  id: BRIEF_ID,
  organizationId: ORGANIZATION_ID,
  title: "Payments service",
  status: AssessmentBriefStatus.Active,
  body: "Build a payments service.\n\n## Requirements\n\nIdempotent charges.",
  stackTags: ["TypeScript", "Postgres"],
  templateRepositoryFullName: null,
  version: 2,
  firstIssuedAt: new Date("2026-09-20T12:00:00.000Z"),
};

const ROLE_ASSESSMENT_ID = "role_assessment_1";

const HOSTED_SETTINGS: RoleAssessmentSettings = {
  format: AssessmentFormat.TakeHome,
  expectedHours: 4,
  deadlineDays: 5,
  timeLimitMinutes: null,
  startWindowHours: null,
  environment: AssessmentEnvironment.Local,
  enabledEvals: [AssessmentEval.CodeQuality, AssessmentEval.AiCollaboration],
};

const HOSTED_ROLE_ASSESSMENT: RoleAssessmentRow = {
  id: ROLE_ASSESSMENT_ID,
  organizationId: ORGANIZATION_ID,
  roleId: ROLE_ID,
  briefId: BRIEF_ID,
  ...HOSTED_SETTINGS,
  archivedAt: null,
};

const ASSESSMENT_ID = "asm_1";

const PLAIN_MEMBERS: MemberRow[] = [
  {
    organizationId: ORGANIZATION_ID,
    userId: ACTOR_ID,
    role: OrganizationRole.Member,
  },
];

const NEW_BRIEF_INPUT = {
  title: "Rate limiter",
  body: "Build a rate limiter.",
  format: AssessmentFormat.TakeHome,
  expectedHours: null,
  timeLimitMinutes: null,
  deadlineDays: null,
  stackTags: ["Go"],
  roleId: ROLE_ID,
  activate: false,
};

const BRIEF_EDIT_INPUT = {
  briefId: BRIEF_ID,
  title: null,
  body: null,
  bodyEdits: null,
  stackTags: null,
  templateRepositoryFullName: null,
};

const ROLE_ASSESSMENT_INPUT = { roleId: ROLE_ID, briefId: BRIEF_ID };

const ADD_ROLE_ASSESSMENT_INPUT = {
  ...ROLE_ASSESSMENT_INPUT,
  format: AssessmentFormat.TakeHome,
  expectedHours: null,
  timeLimitMinutes: null,
  deadlineDays: null,
};

const ROLE_ASSESSMENT_EDIT_INPUT = {
  ...ROLE_ASSESSMENT_INPUT,
  format: null,
  expectedHours: null,
  timeLimitMinutes: null,
  deadlineDays: null,
  startWindowHours: null,
  environment: null,
  enabledEvals: null,
};

const ROLE_SUMMARY: RoleSummary = {
  id: ROLE_ID,
  name: "Backend Engineer",
  description: "Payments platform",
  status: RoleStatus.Open,
  category: RoleCategory.Engineering,
  activeLeadCount: 3,
  createdAt: NOW,
};

const ASSESSMENT_DETAIL = {
  id: ASSESSMENT_ID,
  leadId: LEAD_ID,
  status: AssessmentStatus.Submitted,
  briefTitle: "Payments service",
  candidateName: "Priya Shah",
  environment: AssessmentEnvironment.Workbench,
  roleId: ROLE_ID,
  roleName: "Backend Engineer",
} as AssessmentBusinessDetail;

const DEFAULT_ROWS: WorkspaceRows = {
  leadTargets: [LEAD_TARGET],
  roles: [OPEN_ROLE],
  candidates: [{ name: "Priya Shah", isSearchable: true }],
  existingLeads: [],
  members: [
    {
      organizationId: ORGANIZATION_ID,
      userId: ACTOR_ID,
      role: OrganizationRole.Admin,
    },
  ],
  briefs: [ACTIVE_BRIEF],
  roleAssessments: [HOSTED_ROLE_ASSESSMENT],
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
      // The lead target read joins the candidate; the shortlist's other-leads read does not.
      [
        lead,
        (query) =>
          query.joins.includes(candidateProfile)
            ? rows.leadTargets
            : rows.existingLeads,
      ],
      [role, rows.roles],
      [candidateProfile, rows.candidates],
      [member, rows.members],
      [assessmentBrief, rows.briefs],
      [roleAssessment, rows.roleAssessments],
      // The open-assessment read takes one row; the sent count is unbounded.
      [
        assessment,
        (query) =>
          query.limit === undefined ? rows.sentAssessments : rows.openAssessments,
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
function expectOnePendingAction(fake: FakeCopilotDatabase): Record<string, unknown> {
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
      const { fake, result } = runTool({}, CopilotToolName.AddLeadNote, {
        leadId: LEAD_ID,
        body: "Strong systems answers",
      });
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

  describe("set_lead_status", () => {
    test("stores a pending outcome with the status the lead had", async () => {
      const { fake, result } = runTool({}, CopilotToolName.SetLeadStatus, {
        leadId: LEAD_ID,
        status: LeadStatus.Rejected,
      });

      await expect(result).resolves.toEqual(
        proposalResult("Mark Priya Shah as rejected on Backend Engineer"),
      );
      expect(expectOnePendingAction(fake)).toMatchObject({
        kind: CopilotActionKind.SetLeadStatus,
        input: {
          kind: CopilotActionKind.SetLeadStatus,
          leadId: LEAD_ID,
          status: LeadStatus.Rejected,
        },
        preview: {
          kind: CopilotActionKind.SetLeadStatus,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          fromStatus: LeadStatus.Active,
          toStatus: LeadStatus.Rejected,
        },
      });
    });

    test("reads the lead scoped to the workspace", async () => {
      const { fake, result } = runTool({}, CopilotToolName.SetLeadStatus, {
        leadId: LEAD_ID,
        status: LeadStatus.Rejected,
      });
      await result;

      const leadQuery = fake.queries.find((query) => query.from === lead);
      expect(renderCondition(leadQuery?.where).params).toEqual([
        LEAD_ID,
        ORGANIZATION_ID,
      ]);
    });

    test("words reopening a closed lead as a reopen", async () => {
      const { result } = runTool(
        {
          leadTargets: [
            {
              ...LEAD_TARGET,
              lead: { ...LEAD_TARGET.lead, status: LeadStatus.Withdrawn },
            },
          ],
        },
        CopilotToolName.SetLeadStatus,
        { leadId: LEAD_ID, status: LeadStatus.Active },
      );

      await expect(result).resolves.toMatchObject({
        summary: "Reopen Priya Shah on Backend Engineer",
      });
    });

    test("refuses a status the lead already has", async () => {
      await expectRefusal(
        runTool(
          {},
          CopilotToolName.SetLeadStatus,
          { leadId: LEAD_ID, status: LeadStatus.Active },
        ),
        CopilotActionNoChangeError,
      );
    });

    test("refuses a lead id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { leadTargets: [] },
          CopilotToolName.SetLeadStatus,
          { leadId: "lead_foreign", status: LeadStatus.Hired },
        ),
        LeadNotFoundError,
      );
    });
  });

  describe("add_lead_note", () => {
    test("stores a pending note under the database's names", async () => {
      const { fake, result } = runTool({}, CopilotToolName.AddLeadNote, {
        leadId: LEAD_ID,
        body: "Strong systems answers",
      });

      await expect(result).resolves.toEqual(
        proposalResult("Add a note on Priya Shah for Backend Engineer"),
      );
      expect(expectOnePendingAction(fake)).toMatchObject({
        kind: CopilotActionKind.AddLeadNote,
        input: {
          kind: CopilotActionKind.AddLeadNote,
          leadId: LEAD_ID,
          body: "Strong systems answers",
        },
        preview: {
          kind: CopilotActionKind.AddLeadNote,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          body: "Strong systems answers",
        },
      });
    });

    test("refuses a lead id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { leadTargets: [] },
          CopilotToolName.AddLeadNote,
          { leadId: "lead_foreign", body: "Hello" },
        ),
        LeadNotFoundError,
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
    test("stores a pending shortlist with the candidate's other leads", async () => {
      const { fake, result } = runTool(
        {
          existingLeads: [
            {
              roleId: "role_2",
              roleName: "Staff Engineer",
              status: LeadStatus.Rejected,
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
          otherLeads: [
            { roleName: "Staff Engineer", status: LeadStatus.Rejected },
          ],
        },
      });
    });

    test("refuses a role id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { roles: [] },
          CopilotToolName.ShortlistCandidate,
          { roleId: "role_foreign", candidateProfileId: PROFILE_ID },
        ),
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
        runTool(
          { candidates: [] },
          CopilotToolName.ShortlistCandidate,
          { roleId: ROLE_ID, candidateProfileId: "prof_unknown" },
        ),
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
        LeadCandidateNotSearchableError,
      );
    });

    test("refuses a candidate who is already a lead in the role", async () => {
      await expectRefusal(
        runTool(
          {
            existingLeads: [
              {
                roleId: ROLE_ID,
                roleName: "Backend Engineer",
                status: LeadStatus.Active,
              },
            ],
          },
          CopilotToolName.ShortlistCandidate,
          { roleId: ROLE_ID, candidateProfileId: PROFILE_ID },
        ),
        LeadAlreadyInRoleError,
      );
    });
  });

  describe("issue_assessment", () => {
    test("stores a pending issue with the default invitation window resolved", async () => {
      const { fake, result } = runTool({}, CopilotToolName.IssueAssessment, {
        leadId: LEAD_ID,
        briefId: BRIEF_ID,
        expiresInDays: null,
        dueInDays: null,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          `Issue the Payments service assessment to Priya Shah for Backend Engineer, the invitation open for ${ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS} days`,
        ),
      );
      expect(expectOnePendingAction(fake)).toMatchObject({
        kind: CopilotActionKind.IssueAssessment,
        input: {
          kind: CopilotActionKind.IssueAssessment,
          leadId: LEAD_ID,
          briefId: BRIEF_ID,
          expiresInDays: ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
          dueInDays: null,
        },
        preview: {
          kind: CopilotActionKind.IssueAssessment,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          briefTitle: "Payments service",
          expectedHours: 4,
          expiresInDays: ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS,
          dueInDays: null,
          briefDeadlineDays: 5,
        },
      });
    });

    test("allows a due date on the day the invitation lapses", async () => {
      const { fake, result } = runTool({}, CopilotToolName.IssueAssessment, {
        leadId: LEAD_ID,
        briefId: BRIEF_ID,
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
          {
            members: [
              {
                organizationId: ORGANIZATION_ID,
                userId: ACTOR_ID,
                role: OrganizationRole.Member,
              },
            ],
          },
          CopilotToolName.IssueAssessment,
          { leadId: LEAD_ID, briefId: BRIEF_ID, expiresInDays: null, dueInDays: null },
        ),
        OrganizationRoleRequiredError,
      );
    });

    test("refuses a lead id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { leadTargets: [] },
          CopilotToolName.IssueAssessment,
          {
            leadId: "lead_foreign",
            briefId: BRIEF_ID,
            expiresInDays: null,
            dueInDays: null,
          },
        ),
        LeadNotFoundError,
      );
    });

    test("refuses a lead whose role is closed", async () => {
      await expectRefusal(
        runTool(
          { leadTargets: [{ ...LEAD_TARGET, roleStatus: RoleStatus.Closed }] },
          CopilotToolName.IssueAssessment,
          { leadId: LEAD_ID, briefId: BRIEF_ID, expiresInDays: null, dueInDays: null },
        ),
        RoleClosedError,
      );
    });

    test("refuses a brief id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { briefs: [] },
          CopilotToolName.IssueAssessment,
          {
            leadId: LEAD_ID,
            briefId: "brief_foreign",
            expiresInDays: null,
            dueInDays: null,
          },
        ),
        BriefNotFoundError,
      );
    });

    test.each([AssessmentBriefStatus.Draft, AssessmentBriefStatus.Archived])(
      "refuses a %s brief",
      async (status) => {
        await expectRefusal(
          runTool(
            { briefs: [{ ...ACTIVE_BRIEF, status }] },
            CopilotToolName.IssueAssessment,
            {
              leadId: LEAD_ID,
              briefId: BRIEF_ID,
              expiresInDays: null,
              dueInDays: null,
            },
          ),
          BriefNotActiveError,
        );
      },
    );

    test("refuses a brief not on the lead's role", async () => {
      await expectRefusal(
        runTool(
          { roleAssessments: [] },
          CopilotToolName.IssueAssessment,
          {
            leadId: LEAD_ID,
            briefId: BRIEF_ID,
            expiresInDays: null,
            dueInDays: null,
          },
        ),
        BriefNotOnRoleError,
      );
    });

    test("refuses work due before the invitation lapses", async () => {
      await expectRefusal(
        runTool(
          {},
          CopilotToolName.IssueAssessment,
          { leadId: LEAD_ID, briefId: BRIEF_ID, expiresInDays: 5, dueInDays: 4 },
        ),
        AssessmentDueBeforeInvitationExpiryError,
      );
    });

    test("measures an early due date against the default invitation window", async () => {
      await expectRefusal(
        runTool(
          {},
          CopilotToolName.IssueAssessment,
          {
            leadId: LEAD_ID,
            briefId: BRIEF_ID,
            expiresInDays: null,
            dueInDays: ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS - 1,
          },
        ),
        AssessmentDueBeforeInvitationExpiryError,
      );
    });

    test("refuses a candidate with this brief already open", async () => {
      await expectRefusal(
        runTool(
          { openAssessments: [{ id: "asm_open" }] },
          CopilotToolName.IssueAssessment,
          { leadId: LEAD_ID, briefId: BRIEF_ID, expiresInDays: null, dueInDays: null },
        ),
        AssessmentAlreadyOpenError,
      );
    });
  });

  describe("update_role", () => {
    beforeEach(() => {
      loadRoleSettingsMock
        .mockReset()
        .mockResolvedValue({ role: ROLE_SUMMARY, briefs: [], availableBriefs: [] });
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
        proposalResult("On Backend Engineer: rename it Platform Engineer, close it"),
      );
      expect(loadRoleSettingsMock).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: ORGANIZATION_ID, roleId: ROLE_ID }),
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
      loadBusinessAssessmentMock
        .mockReset()
        .mockResolvedValue({ ...ASSESSMENT_DETAIL, status: AssessmentStatus.InProgress });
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
        briefTitle: "Payments service",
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
      loadBusinessAssessmentMock.mockResolvedValue({ ...ASSESSMENT_DETAIL, status });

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
      loadBusinessAssessmentMock.mockReset().mockResolvedValue(ASSESSMENT_DETAIL);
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
        briefTitle: "Payments service",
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

  describe("create_brief", () => {
    test("stores a pending draft on the role with the default settings", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CreateBrief, NEW_BRIEF_INPUT);

      await expect(result).resolves.toEqual(
        proposalResult("Create the draft brief Rate limiter on Backend Engineer"),
      );
      const values = expectOnePendingAction(fake);
      const brief = {
        title: "Rate limiter",
        body: "Build a rate limiter.",
        stackTags: ["Go"],
      };
      expect(values.input).toEqual({
        kind: CopilotActionKind.CreateBrief,
        ...brief,
        role: { roleId: ROLE_ID, settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS },
        activate: false,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.CreateBrief,
        ...brief,
        role: {
          roleName: "Backend Engineer",
          settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        },
        activate: false,
      });
    });

    test("derives a timed role assessment's hours from its time limit", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CreateBrief, {
        ...NEW_BRIEF_INPUT,
        format: AssessmentFormat.Timed,
        expectedHours: 8,
        timeLimitMinutes: 90,
        activate: true,
      });

      await expect(result).resolves.toEqual(
        proposalResult("Create and activate brief Rate limiter on Backend Engineer"),
      );
      expect(expectOnePendingAction(fake).preview).toMatchObject({
        role: {
          settings: {
            format: AssessmentFormat.Timed,
            expectedHours: 2,
            timeLimitMinutes: 90,
          },
        },
        activate: true,
      });
    });

    test("without a role it carries no settings", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CreateBrief, {
        ...NEW_BRIEF_INPUT,
        roleId: null,
        deadlineDays: 9,
      });

      await expect(result).resolves.toEqual(
        proposalResult("Create the draft brief Rate limiter"),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toMatchObject({ role: null });
      expect(values.preview).toMatchObject({ role: null });
    });

    test("drops a time limit passed for a take-home", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CreateBrief, {
        ...NEW_BRIEF_INPUT,
        timeLimitMinutes: 60,
      });
      await result;

      expect(expectOnePendingAction(fake).input).toMatchObject({
        role: { settings: { timeLimitMinutes: null } },
      });
    });

    test("refuses a role the workspace does not own", async () => {
      await expectRefusal(
        runTool({ roles: [] }, CopilotToolName.CreateBrief, NEW_BRIEF_INPUT),
        RoleNotFoundError,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool({ members: PLAIN_MEMBERS }, CopilotToolName.CreateBrief, NEW_BRIEF_INPUT),
        OrganizationRoleRequiredError,
      );
    });

    test("its input refuses a timed role assessment without a time limit", () => {
      const { tools } = buildTools();
      const parsed = toolNamed(tools, CopilotToolName.CreateBrief).inputSchema.safeParse({
        ...NEW_BRIEF_INPUT,
        format: AssessmentFormat.Timed,
      });

      expect(parsed.success).toBe(false);
    });
  });

  describe("update_brief", () => {
    beforeEach(() => {
      validateTemplateRepositoryMock.mockReset();
    });

    test("stores a body edit with the whole before and after", async () => {
      const { fake, result } = runTool({}, CopilotToolName.UpdateBrief, {
        ...BRIEF_EDIT_INPUT,
        bodyEdits: [
          { find: "Idempotent charges.", replace: "Idempotent charges and refunds." },
        ],
      });

      await expect(result).resolves.toEqual(
        proposalResult("On Payments service: edit its body"),
      );
      const editedBody =
        "Build a payments service.\n\n## Requirements\n\nIdempotent charges and refunds.";
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateBrief,
        briefId: BRIEF_ID,
        body: editedBody,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.UpdateBrief,
        briefTitle: "Payments service",
        version: 2,
        bumpsVersion: true,
        title: null,
        body: { from: ACTIVE_BRIEF.body, to: editedBody },
        stackTags: null,
        templateRepository: null,
      });
    });

    test("carries only the fields that change", async () => {
      const { fake, result } = runTool({}, CopilotToolName.UpdateBrief, {
        ...BRIEF_EDIT_INPUT,
        title: "Payments service",
        stackTags: ["TypeScript"],
      });

      await expect(result).resolves.toEqual(
        proposalResult("On Payments service: retag its stack"),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateBrief,
        briefId: BRIEF_ID,
        stackTags: ["TypeScript"],
      });
      expect(values.preview).toMatchObject({
        title: null,
        body: null,
        stackTags: { from: ["TypeScript", "Postgres"], to: ["TypeScript"] },
      });
    });

    test("a brief never sent keeps its version", async () => {
      const { fake, result } = runTool(
        { briefs: [{ ...ACTIVE_BRIEF, firstIssuedAt: null }] },
        CopilotToolName.UpdateBrief,
        { ...BRIEF_EDIT_INPUT, title: "Payments API" },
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
          { briefs: [{ ...ACTIVE_BRIEF, body: "A service. Another service." }] },
          CopilotToolName.UpdateBrief,
          { ...BRIEF_EDIT_INPUT, bodyEdits: [{ find, replace: "x" }] },
        ),
        CopilotBriefEditError,
      );
    });

    test("refuses a whole-body rewrite of a brief longer than get_brief shows", async () => {
      await expectRefusal(
        runTool(
          {
            briefs: [
              { ...ACTIVE_BRIEF, body: "a".repeat(COPILOT_BRIEF_BODY_MAX_CHARS + 1) },
            ],
          },
          CopilotToolName.UpdateBrief,
          { ...BRIEF_EDIT_INPUT, body: "A shorter brief." },
        ),
        CopilotBriefEditError,
      );
    });

    test("refuses an edit that changes nothing", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.UpdateBrief, {
          ...BRIEF_EDIT_INPUT,
          title: "Payments service",
          stackTags: ["TypeScript", "Postgres"],
        }),
        CopilotActionNoChangeError,
      );
    });

    test("refuses a brief the workspace does not own", async () => {
      await expectRefusal(
        runTool({ briefs: [] }, CopilotToolName.UpdateBrief, {
          ...BRIEF_EDIT_INPUT,
          title: "Payments API",
        }),
        BriefNotFoundError,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool({ members: PLAIN_MEMBERS }, CopilotToolName.UpdateBrief, {
          ...BRIEF_EDIT_INPUT,
          title: "Payments API",
        }),
        OrganizationRoleRequiredError,
      );
    });

    test("checks a new template repository and stores GitHub's casing", async () => {
      validateTemplateRepositoryMock.mockResolvedValue({
        fullName: "Acme/Payments-Template",
      });
      const { fake, result } = runTool({}, CopilotToolName.UpdateBrief, {
        ...BRIEF_EDIT_INPUT,
        templateRepositoryFullName: "acme/payments-template",
      });

      await expect(result).resolves.toEqual(
        proposalResult("On Payments service: change its starting repository"),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateBrief,
        briefId: BRIEF_ID,
        templateRepositoryFullName: "Acme/Payments-Template",
      });
      expect(values.preview).toMatchObject({
        templateRepository: { from: null, to: "Acme/Payments-Template" },
      });
    });

    test("an empty template repository clears it without asking GitHub", async () => {
      const { fake, result } = runTool(
        {
          briefs: [
            { ...ACTIVE_BRIEF, templateRepositoryFullName: "acme/starter" },
          ],
        },
        CopilotToolName.UpdateBrief,
        { ...BRIEF_EDIT_INPUT, templateRepositoryFullName: " " },
      );
      await result;

      expect(validateTemplateRepositoryMock).not.toHaveBeenCalled();
      expect(expectOnePendingAction(fake).input).toMatchObject({
        templateRepositoryFullName: null,
      });
    });
  });

  describe("set_brief_status", () => {
    test("stores a pending publish of a draft", async () => {
      const { fake, result } = runTool(
        { briefs: [{ ...ACTIVE_BRIEF, status: AssessmentBriefStatus.Draft }] },
        CopilotToolName.SetBriefStatus,
        { briefId: BRIEF_ID, status: AssessmentBriefStatus.Active },
      );

      await expect(result).resolves.toEqual(
        proposalResult("Publish Payments service"),
      );
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.SetBriefStatus,
        briefId: BRIEF_ID,
        status: AssessmentBriefStatus.Active,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.SetBriefStatus,
        briefTitle: "Payments service",
        from: AssessmentBriefStatus.Draft,
        to: AssessmentBriefStatus.Active,
      });
    });

    test("refuses a status the brief already has", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.SetBriefStatus, {
          briefId: BRIEF_ID,
          status: AssessmentBriefStatus.Active,
        }),
        CopilotActionNoChangeError,
      );
    });

    test("refuses publishing an empty brief", async () => {
      await expectRefusal(
        runTool(
          {
            briefs: [
              { ...ACTIVE_BRIEF, status: AssessmentBriefStatus.Draft, body: " " },
            ],
          },
          CopilotToolName.SetBriefStatus,
          { briefId: BRIEF_ID, status: AssessmentBriefStatus.Active },
        ),
        BriefNotActiveError,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool({ members: PLAIN_MEMBERS }, CopilotToolName.SetBriefStatus, {
          briefId: BRIEF_ID,
          status: AssessmentBriefStatus.Archived,
        }),
        OrganizationRoleRequiredError,
      );
    });
  });

  describe("add_role_assessment", () => {
    test("stores a pending add with the settings asked for and the default environment and evals", async () => {
      const { fake, result } = runTool(
        {
          roleAssessments: [],
          briefs: [{ ...ACTIVE_BRIEF, status: AssessmentBriefStatus.Draft }],
        },
        CopilotToolName.AddRoleAssessment,
        { ...ADD_ROLE_ASSESSMENT_INPUT, expectedHours: 6, deadlineDays: 7 },
      );

      await expect(result).resolves.toEqual(
        proposalResult("Add Payments service to Backend Engineer as ~6h, 7 days"),
      );
      const settings: RoleAssessmentSettings = {
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        expectedHours: 6,
        deadlineDays: 7,
      };
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.AddRoleAssessment,
        roleId: ROLE_ID,
        briefId: BRIEF_ID,
        settings,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.AddRoleAssessment,
        roleName: "Backend Engineer",
        briefTitle: "Payments service",
        briefStatus: AssessmentBriefStatus.Draft,
        settings,
      });
    });

    test("derives a timed one's hours from its time limit", async () => {
      const { fake, result } = runTool(
        { roleAssessments: [] },
        CopilotToolName.AddRoleAssessment,
        {
          ...ADD_ROLE_ASSESSMENT_INPUT,
          format: AssessmentFormat.Timed,
          timeLimitMinutes: 90,
        },
      );

      await expect(result).resolves.toEqual(
        proposalResult(
          "Add Payments service to Backend Engineer as 90 min timed, start before invite expires",
        ),
      );
      expect(expectOnePendingAction(fake).input).toMatchObject({
        settings: {
          format: AssessmentFormat.Timed,
          expectedHours: 2,
          timeLimitMinutes: 90,
        },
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

    test("refuses an archived brief", async () => {
      await expectRefusal(
        runTool(
          {
            roleAssessments: [],
            briefs: [{ ...ACTIVE_BRIEF, status: AssessmentBriefStatus.Archived }],
          },
          CopilotToolName.AddRoleAssessment,
          ADD_ROLE_ASSESSMENT_INPUT,
        ),
        BriefNotActiveError,
      );
    });

    test("refuses a brief already on the role", async () => {
      await expectRefusal(
        runTool({}, CopilotToolName.AddRoleAssessment, ADD_ROLE_ASSESSMENT_INPUT),
        BriefAlreadyOnRoleError,
      );
    });

    test.each<[string, Partial<WorkspaceRows>, ErrorClass]>([
      ["role", { roles: [] }, RoleNotFoundError],
      ["brief", { briefs: [] }, BriefNotFoundError],
    ])("refuses a %s the workspace does not own", async (_name, rows, errorClass) => {
      await expectRefusal(
        runTool(
          { roleAssessments: [], ...rows },
          CopilotToolName.AddRoleAssessment,
          ADD_ROLE_ASSESSMENT_INPUT,
        ),
        errorClass,
      );
    });

    test("refuses a member who is not an Owner or Admin", async () => {
      await expectRefusal(
        runTool(
          { roleAssessments: [], members: PLAIN_MEMBERS },
          CopilotToolName.AddRoleAssessment,
          ADD_ROLE_ASSESSMENT_INPUT,
        ),
        OrganizationRoleRequiredError,
      );
    });
  });

  describe("update_role_assessment", () => {
    test("stores the whole next settings, with from and to on the card", async () => {
      const { fake, result } = runTool({}, CopilotToolName.UpdateRoleAssessment, {
        ...ROLE_ASSESSMENT_EDIT_INPUT,
        deadlineDays: 10,
        environment: AssessmentEnvironment.Workbench,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          `On Backend Engineer's Payments service assessment: give 10 days to submit, run it on ${ASSESSMENT_ENVIRONMENT_LABELS[AssessmentEnvironment.Workbench].toLowerCase()}`,
        ),
      );
      const next: RoleAssessmentSettings = {
        ...HOSTED_SETTINGS,
        deadlineDays: 10,
        environment: AssessmentEnvironment.Workbench,
      };
      const values = expectOnePendingAction(fake);
      expect(values.input).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        settings: next,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleName: "Backend Engineer",
        briefTitle: "Payments service",
        settings: { from: HOSTED_SETTINGS, to: next },
      });
    });

    test("making it timed derives the hours from the time limit", async () => {
      const { fake, result } = runTool({}, CopilotToolName.UpdateRoleAssessment, {
        ...ROLE_ASSESSMENT_EDIT_INPUT,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 120,
      });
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
      const { fake, result } = runTool({}, CopilotToolName.UpdateRoleAssessment, {
        ...ROLE_ASSESSMENT_EDIT_INPUT,
        enabledEvals: [AssessmentEval.CodeQuality, AssessmentEval.CodeQuality],
      });
      await result;

      expect(expectOnePendingAction(fake).input).toMatchObject({
        settings: { enabledEvals: [AssessmentEval.CodeQuality] },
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
          enabledEvals: [AssessmentEval.AiCollaboration, AssessmentEval.CodeQuality],
        },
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

    test("refuses a brief the role does not give out", async () => {
      await expectRefusal(
        runTool(
          { roleAssessments: [] },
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
        roleId: ROLE_ID,
        briefId: BRIEF_ID,
      });
      expect(values.preview).toEqual({
        kind: CopilotActionKind.RemoveRoleAssessment,
        roleName: "Backend Engineer",
        briefTitle: "Payments service",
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
      expect(renderCondition(sentQuery?.where).params).toEqual([ROLE_ASSESSMENT_ID]);
    });

    test("refuses a brief that is not on the role", async () => {
      await expectRefusal(
        runTool(
          { roleAssessments: [] },
          CopilotToolName.RemoveRoleAssessment,
          ROLE_ASSESSMENT_INPUT,
        ),
        BriefNotOnRoleError,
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
