import { describe, expect, test, vi } from "vitest";
import { ASSESSMENT_INVITATION_DEFAULT_EXPIRY_DAYS } from "@/lib/constants/assessments";
import { COPILOT_ACTION_TTL_MS } from "@/lib/constants/copilot";
import {
  DEFAULT_ROLE_STAGES,
  ROLE_CATEGORY_LABELS,
} from "@/lib/constants/roles";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import {
  CopilotActionKind,
  CopilotActionStatus,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { LeadStatus } from "@/lib/enums/leads";
import { OrganizationRole } from "@/lib/enums/organizations";
import { RoleCategory, RoleStageKind, RoleStatus } from "@/lib/enums/roles";
import {
  AssessmentAlreadyOpenError,
  AssessmentDueBeforeInvitationExpiryError,
  BriefNotActiveError,
  BriefNotFoundError,
} from "@/lib/errors/assessments";
import { AppError } from "@/lib/errors/common";
import {
  CopilotActionNoChangeError,
  CopilotEntityNotFoundError,
} from "@/lib/errors/copilot";
import {
  LeadAlreadyInRoleError,
  LeadCandidateNotSearchableError,
  LeadNotActiveError,
  LeadNotFoundError,
} from "@/lib/errors/leads";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import {
  RoleClosedError,
  RoleNotFoundError,
  RoleStageNotFoundError,
} from "@/lib/errors/roles";
import type { ToolDefinition, ToolExecutionContext } from "@/lib/types/ai";
import type { RoleStageSummary } from "@/lib/types/roles";
import {
  assessment,
  assessmentBrief,
  candidateProfile,
  copilotAction,
  copilotMessage,
  lead,
  member,
  role,
  roleStage,
} from "@/server/db/schema";
import type {
  AssessmentBrief,
  Lead,
  OrganizationMember,
  Role,
} from "@/server/db/types";
import { buildActionTools } from "@/server/services/copilot/build-action-tools";
import {
  fakeCopilotDatabase,
  renderCondition,
  type FakeCopilotDatabase,
  type StagedCopilotRows,
} from "./_fake-copilot-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadTargetRow = {
  lead: Pick<
    Lead,
    | "id"
    | "organizationId"
    | "roleId"
    | "candidateProfileId"
    | "currentStageId"
    | "status"
  >;
  candidateName: string;
  roleName: string;
  roleStatus: RoleStatus;
  stageName: string;
};

type RoleRow = Pick<Role, "id" | "organizationId" | "name" | "status">;

type CandidateRow = {
  name: string;
  isSearchable: boolean;
};

type ExistingLeadRow = {
  roleId: string;
  roleName: string;
  stageName: string;
};

type MemberRow = Pick<OrganizationMember, "organizationId" | "userId" | "role">;

type BriefRow = Pick<
  AssessmentBrief,
  | "id"
  | "organizationId"
  | "title"
  | "status"
  | "expectedHours"
  | "deadlineDays"
>;

type IdRow = {
  id: string;
};

// What each table answers; a test overrides only the rows its case turns on.
type WorkspaceRows = {
  leadTargets: LeadTargetRow[];
  stages: RoleStageSummary[];
  roles: RoleRow[];
  candidates: CandidateRow[];
  existingLeads: ExistingLeadRow[];
  members: MemberRow[];
  briefs: BriefRow[];
  openAssessments: IdRow[];
  toolRows: IdRow[];
};

type BuiltTools = {
  fake: FakeCopilotDatabase;
  tools: ToolDefinition<CopilotToolName>[];
};

type RunningTool = BuiltTools & {
  result: Promise<unknown>;
};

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
const SOURCED_STAGE_ID = "stage_sourced";
const INTRO_STAGE_ID = "stage_intro";

const NOW = new Date("2026-09-26T12:00:00.000Z");

const CONTEXT: ToolExecutionContext = { callId: CALL_ID };

const STAGES: RoleStageSummary[] = [
  {
    id: SOURCED_STAGE_ID,
    name: "Sourced",
    kind: RoleStageKind.Sourced,
    position: 1000,
  },
  {
    id: INTRO_STAGE_ID,
    name: "Intro call",
    kind: RoleStageKind.Call,
    position: 2000,
  },
];

const LEAD_TARGET: LeadTargetRow = {
  lead: {
    id: LEAD_ID,
    organizationId: ORGANIZATION_ID,
    roleId: ROLE_ID,
    candidateProfileId: PROFILE_ID,
    currentStageId: SOURCED_STAGE_ID,
    status: LeadStatus.Active,
  },
  candidateName: "Priya Shah",
  roleName: "Backend Engineer",
  roleStatus: RoleStatus.Open,
  stageName: "Sourced",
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
  expectedHours: 4,
  deadlineDays: 5,
};

const DEFAULT_ROWS: WorkspaceRows = {
  leadTargets: [LEAD_TARGET],
  stages: STAGES,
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
  openAssessments: [],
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
      [roleStage, rows.stages],
      [role, rows.roles],
      [candidateProfile, rows.candidates],
      [member, rows.members],
      [assessmentBrief, rows.briefs],
      [assessment, rows.openAssessments],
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

  describe("move_lead_stage", () => {
    test("stores a pending move labelled from the database", async () => {
      const { fake, result } = runTool({}, CopilotToolName.MoveLeadStage, {
        leadId: LEAD_ID,
        toStageId: INTRO_STAGE_ID,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          "Move Priya Shah from Sourced to Intro call on Backend Engineer",
        ),
      );
      expect(expectOnePendingAction(fake)).toMatchObject({
        kind: CopilotActionKind.MoveLeadStage,
        input: {
          kind: CopilotActionKind.MoveLeadStage,
          leadId: LEAD_ID,
          toStageId: INTRO_STAGE_ID,
        },
        preview: {
          kind: CopilotActionKind.MoveLeadStage,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          fromStage: { id: SOURCED_STAGE_ID, name: "Sourced" },
          toStage: { id: INTRO_STAGE_ID, name: "Intro call" },
        },
      });
    });

    test("reads the lead scoped to the workspace", async () => {
      const { fake, result } = runTool({}, CopilotToolName.MoveLeadStage, {
        leadId: LEAD_ID,
        toStageId: INTRO_STAGE_ID,
      });
      await result;

      const leadQuery = fake.queries.find((query) => query.from === lead);
      expect(renderCondition(leadQuery?.where).params).toEqual([
        LEAD_ID,
        ORGANIZATION_ID,
      ]);
    });

    test("refuses a lead id from another workspace", async () => {
      await expectRefusal(
        runTool(
          { leadTargets: [] },
          CopilotToolName.MoveLeadStage,
          { leadId: "lead_foreign", toStageId: INTRO_STAGE_ID },
        ),
        LeadNotFoundError,
      );
    });

    test("refuses to move a lead that is no longer active", async () => {
      await expectRefusal(
        runTool(
          {
            leadTargets: [
              {
                ...LEAD_TARGET,
                lead: { ...LEAD_TARGET.lead, status: LeadStatus.Rejected },
              },
            ],
          },
          CopilotToolName.MoveLeadStage,
          { leadId: LEAD_ID, toStageId: INTRO_STAGE_ID },
        ),
        LeadNotActiveError,
      );
    });

    test("refuses a stage that belongs to another role", async () => {
      await expectRefusal(
        runTool(
          {},
          CopilotToolName.MoveLeadStage,
          { leadId: LEAD_ID, toStageId: "stage_other_role" },
        ),
        RoleStageNotFoundError,
      );
    });

    test("refuses a move to the stage the lead already stands in", async () => {
      await expectRefusal(
        runTool(
          {},
          CopilotToolName.MoveLeadStage,
          { leadId: LEAD_ID, toStageId: SOURCED_STAGE_ID },
        ),
        CopilotActionNoChangeError,
      );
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
          stageName: "Sourced",
          fromStatus: LeadStatus.Active,
          toStatus: LeadStatus.Rejected,
        },
      });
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
    test("guesses a missing category and lists the default stages", async () => {
      const { fake, result } = runTool({}, CopilotToolName.CreateRole, {
        name: "Platform Engineer",
        description: null,
        category: null,
      });

      await expect(result).resolves.toEqual(
        proposalResult(
          `Create the ${ROLE_CATEGORY_LABELS[RoleCategory.Engineering]} role Platform Engineer with the default stages`,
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
          stageNames: DEFAULT_ROLE_STAGES.map((stage) => stage.name),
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
    test("stores a pending shortlist into the first stage with the other leads", async () => {
      const { fake, result } = runTool(
        {
          existingLeads: [
            { roleId: "role_2", roleName: "Staff Engineer", stageName: "Offer" },
          ],
        },
        CopilotToolName.ShortlistCandidate,
        { roleId: ROLE_ID, candidateProfileId: PROFILE_ID },
      );

      await expect(result).resolves.toEqual(
        proposalResult("Shortlist Priya Shah into Backend Engineer at Sourced"),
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
          firstStageName: "Sourced",
          otherLeads: [{ roleName: "Staff Engineer", stageName: "Offer" }],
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
              { roleId: ROLE_ID, roleName: "Backend Engineer", stageName: "Sourced" },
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
});
