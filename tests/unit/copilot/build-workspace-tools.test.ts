import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  COPILOT_BRIEF_BODY_MAX_CHARS,
  COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS,
} from "@/lib/constants/copilot";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { CopilotToolName } from "@/lib/enums/copilot";
import {
  LeadSource,
  LeadStatus,
  LeadTimelineEntryKind,
} from "@/lib/enums/leads";
import { RoleCategory, RoleStageKind, RoleStatus } from "@/lib/enums/roles";
import type { ToolDefinition, ToolExecutionContext } from "@/lib/types/ai";
import type {
  AssessmentBriefDetail,
  AssessmentBriefListItem,
  AssessmentSummary,
} from "@/lib/types/assessments";
import type { CallView } from "@/lib/types/calls";
import type {
  BoardLead,
  LeadCandidateSummary,
  LeadDetail,
} from "@/lib/types/leads";
import type { RoleBoard, RoleSummary } from "@/lib/types/roles";
import type { DbOrTransaction } from "@/server/db/client";
import { buildWorkspaceTools } from "@/server/services/copilot/build-workspace-tools";

const {
  listRolesMock,
  loadRoleBoardMock,
  loadLeadDetailMock,
  listLeadAssessmentsMock,
  listBriefsMock,
  loadBriefMock,
} = vi.hoisted(() => ({
  listRolesMock: vi.fn(),
  loadRoleBoardMock: vi.fn(),
  loadLeadDetailMock: vi.fn(),
  listLeadAssessmentsMock: vi.fn(),
  listBriefsMock: vi.fn(),
  loadBriefMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/roles/list-roles", () => ({
  listRoles: listRolesMock,
}));
vi.mock("@/server/services/roles/load-role-board", () => ({
  loadRoleBoard: loadRoleBoardMock,
}));
vi.mock("@/server/services/leads/load-lead-detail", () => ({
  loadLeadDetail: loadLeadDetailMock,
}));
vi.mock("@/server/services/assessments/list-lead-assessments", () => ({
  listLeadAssessments: listLeadAssessmentsMock,
}));
vi.mock("@/server/services/assessment-briefs/list-briefs", () => ({
  listBriefs: listBriefsMock,
}));
vi.mock("@/server/services/assessment-briefs/load-brief", () => ({
  loadBrief: loadBriefMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const ACTOR_ID = "usr_recruiter";
const NOW = new Date("2026-09-26T12:00:00.000Z");
const DATABASE = { name: "read replica" } as unknown as DbOrTransaction;

const CONTEXT: ToolExecutionContext = { callId: "call_1" };

const CREATED_AT = new Date("2026-09-01T09:00:00.000Z");

const OPEN_ROLE: RoleSummary = {
  id: "role_1",
  name: "Backend Engineer",
  description: "Payments platform",
  status: RoleStatus.Open,
  category: RoleCategory.Engineering,
  stageCount: 5,
  activeLeadCount: 3,
  createdAt: CREATED_AT,
};

const CLOSED_ROLE: RoleSummary = {
  ...OPEN_ROLE,
  id: "role_2",
  name: "Product Designer",
  status: RoleStatus.Closed,
  category: RoleCategory.Design,
  stageCount: 4,
  activeLeadCount: 0,
};

const PRIYA: LeadCandidateSummary = {
  candidateProfileId: "prof_1",
  userId: "usr_priya",
  name: "Priya Shah",
  image: null,
  headline: "Backend engineer",
  location: "London",
  yearsExperience: 6,
  isSearchable: true,
};

const SAM: LeadCandidateSummary = {
  ...PRIYA,
  candidateProfileId: "prof_2",
  userId: "usr_sam",
  name: "Sam Okafor",
  headline: null,
};

const PRIYA_CARD: BoardLead = {
  leadId: "lead_1",
  candidate: PRIYA,
  languages: ["Go", "TypeScript"],
  daysInStage: 12,
};

const SAM_CARD: BoardLead = {
  leadId: "lead_2",
  candidate: SAM,
  languages: [],
  daysInStage: 2,
};

const BOARD: RoleBoard = {
  role: OPEN_ROLE,
  stages: [
    {
      id: "stage_sourced",
      name: "Sourced",
      kind: RoleStageKind.Sourced,
      position: 1000,
      leads: [PRIYA_CARD, SAM_CARD],
    },
    {
      id: "stage_intro",
      name: "Intro call",
      kind: RoleStageKind.Call,
      position: 2000,
      leads: [],
    },
  ],
};

const LONG_NOTE = "n".repeat(COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS + 50);

const LEAD_DETAIL: LeadDetail = {
  lead: {
    leadId: "lead_1",
    roleId: "role_1",
    roleName: "Backend Engineer",
    status: LeadStatus.Active,
    source: LeadSource.Search,
    currentStage: {
      id: "stage_intro",
      name: "Intro call",
      kind: RoleStageKind.Call,
      position: 2000,
    },
    ownerName: "Alex Recruiter",
    daysInStage: 4,
    createdAt: CREATED_AT,
  },
  candidate: PRIYA,
  stages: [
    {
      id: "stage_sourced",
      name: "Sourced",
      kind: RoleStageKind.Sourced,
      position: 1000,
    },
    {
      id: "stage_intro",
      name: "Intro call",
      kind: RoleStageKind.Call,
      position: 2000,
    },
  ],
  verdicts: [],
  repositories: [],
  citedEvidence: [],
  timeline: [
    {
      kind: LeadTimelineEntryKind.Call,
      id: "call_entry",
      occurredAt: new Date("2026-09-25T15:00:00.000Z"),
      actorName: "Alex Recruiter",
      call: {} as CallView,
      isUpcoming: false,
    },
    {
      kind: LeadTimelineEntryKind.StatusChanged,
      id: "entry_3",
      occurredAt: new Date("2026-09-24T10:00:00.000Z"),
      actorName: "Alex Recruiter",
      stageName: "Intro call",
      status: LeadStatus.Active,
    },
    {
      kind: LeadTimelineEntryKind.StageChanged,
      id: "entry_2",
      occurredAt: new Date("2026-09-22T10:00:00.000Z"),
      actorName: null,
      fromStageName: null,
      toStageName: "Intro call",
    },
    {
      kind: LeadTimelineEntryKind.Created,
      id: "entry_1",
      occurredAt: CREATED_AT,
      actorName: "Alex Recruiter",
      stageName: "Sourced",
    },
  ],
  notes: [
    {
      id: "note_1",
      body: LONG_NOTE,
      authorUserId: "usr_alex",
      authorName: "Alex Recruiter",
      createdAt: new Date("2026-09-23T08:00:00.000Z"),
      updatedAt: new Date("2026-09-23T08:00:00.000Z"),
    },
  ],
  callLinks: [],
  members: [],
};

const BRIEF_LIST_ITEM: AssessmentBriefListItem = {
  id: "brief_1",
  title: "Payments service",
  status: AssessmentBriefStatus.Active,
  expectedHours: 4,
  deadlineDays: 5,
  stackTags: ["go"],
  templateRepositoryFullName: null,
  environment: AssessmentEnvironment.Workbench,
  version: 2,
  criterionCount: 3,
  firstIssuedAt: CREATED_AT,
  updatedAt: CREATED_AT,
  issuedCount: 7,
  liveCount: 2,
};

const DRAFT_BRIEF_LIST_ITEM: AssessmentBriefListItem = {
  ...BRIEF_LIST_ITEM,
  id: "brief_2",
  title: "Design critique",
  status: AssessmentBriefStatus.Draft,
  issuedCount: 0,
  liveCount: 0,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildTools(): ToolDefinition<CopilotToolName>[] {
  return buildWorkspaceTools({
    organizationId: ORGANIZATION_ID,
    actorUserId: ACTOR_ID,
    now: NOW,
    database: DATABASE,
  });
}

function toolNamed(name: CopilotToolName): ToolDefinition<CopilotToolName> {
  const tool = buildTools().find((candidate) => candidate.name === name);
  if (tool === undefined) throw new Error(`no tool named ${name}`);
  return tool;
}

function assessmentSummary(
  overrides: Partial<AssessmentSummary>,
): AssessmentSummary {
  return {
    id: "asm_1",
    leadId: "lead_1",
    status: AssessmentStatus.InProgress,
    briefId: "brief_1",
    briefTitle: "Payments service",
    expectedHours: 4,
    candidateName: "Priya Shah",
    environment: AssessmentEnvironment.Workbench,
    dueAt: new Date("2026-10-01T17:00:00.000Z"),
    isOverdue: false,
    invitationExpiresAt: null,
    displayTimeZone: "Europe/London",
    milestones: {
      invitedAt: CREATED_AT,
      acceptedAt: null,
      startedAt: null,
      submittedAt: null,
      completedAt: null,
      closedAt: null,
    },
    updatedAt: CREATED_AT,
    ...overrides,
  };
}

function briefDetail(body: string): AssessmentBriefDetail {
  return {
    brief: BRIEF_LIST_ITEM,
    body,
    criteria: [
      {
        id: "crit_1",
        title: "Correctness",
        description: "It works",
        weight: 2,
        position: 1,
        weightShare: 2 / 3,
      },
      {
        id: "crit_2",
        title: "Code quality",
        description: "It reads well",
        weight: 1,
        position: 2,
        weightShare: 1 / 3,
      },
    ],
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildWorkspaceTools", () => {
  beforeEach(() => {
    listRolesMock.mockReset().mockResolvedValue([OPEN_ROLE, CLOSED_ROLE]);
    loadRoleBoardMock.mockReset().mockResolvedValue(BOARD);
    loadLeadDetailMock.mockReset().mockResolvedValue(LEAD_DETAIL);
    listLeadAssessmentsMock.mockReset().mockResolvedValue([]);
    listBriefsMock
      .mockReset()
      .mockResolvedValue([BRIEF_LIST_ITEM, DRAFT_BRIEF_LIST_ITEM]);
    loadBriefMock.mockReset().mockResolvedValue(briefDetail("Build a ledger."));
  });

  test("registers the five read tools", () => {
    expect(buildTools().map((tool) => tool.name)).toEqual([
      CopilotToolName.ListRoles,
      CopilotToolName.GetRolePipeline,
      CopilotToolName.GetLead,
      CopilotToolName.ListBriefs,
      CopilotToolName.GetBrief,
    ]);
  });

  describe("list_roles", () => {
    test("projects every role to its compact row", async () => {
      const rows = await toolNamed(CopilotToolName.ListRoles).execute(
        { status: null },
        CONTEXT,
      );

      expect(listRolesMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        database: DATABASE,
      });
      expect(rows).toEqual([
        {
          roleId: "role_1",
          name: "Backend Engineer",
          category: RoleCategory.Engineering,
          status: RoleStatus.Open,
          stageCount: 5,
          activeLeadCount: 3,
          createdAt: CREATED_AT.toISOString(),
        },
        {
          roleId: "role_2",
          name: "Product Designer",
          category: RoleCategory.Design,
          status: RoleStatus.Closed,
          stageCount: 4,
          activeLeadCount: 0,
          createdAt: CREATED_AT.toISOString(),
        },
      ]);
    });

    test("keeps only roles with the asked status", async () => {
      const rows = await toolNamed(CopilotToolName.ListRoles).execute(
        { status: RoleStatus.Closed },
        CONTEXT,
      );

      expect(rows).toEqual([expect.objectContaining({ roleId: "role_2" })]);
    });
  });

  describe("get_role_pipeline", () => {
    test("projects the board's stages and leads in order", async () => {
      const pipeline = await toolNamed(CopilotToolName.GetRolePipeline).execute(
        { roleId: "role_1", stalledForDays: null },
        CONTEXT,
      );

      expect(loadRoleBoardMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleId: "role_1",
        now: NOW,
        database: DATABASE,
      });
      expect(pipeline).toEqual({
        roleId: "role_1",
        name: "Backend Engineer",
        status: RoleStatus.Open,
        stages: [
          {
            stageId: "stage_sourced",
            name: "Sourced",
            kind: RoleStageKind.Sourced,
            leads: [
              {
                leadId: "lead_1",
                candidateProfileId: "prof_1",
                candidateName: "Priya Shah",
                daysInStage: 12,
              },
              {
                leadId: "lead_2",
                candidateProfileId: "prof_2",
                candidateName: "Sam Okafor",
                daysInStage: 2,
              },
            ],
          },
          {
            stageId: "stage_intro",
            name: "Intro call",
            kind: RoleStageKind.Call,
            leads: [],
          },
        ],
      });
    });

    test("keeps only leads stalled at least the asked days, and every stage", async () => {
      const pipeline = await toolNamed(CopilotToolName.GetRolePipeline).execute(
        { roleId: "role_1", stalledForDays: 12 },
        CONTEXT,
      );

      expect(pipeline).toMatchObject({
        stages: [
          { stageId: "stage_sourced", leads: [{ leadId: "lead_1" }] },
          { stageId: "stage_intro", leads: [] },
        ],
      });
    });
  });

  describe("get_lead", () => {
    test("projects the lead, its stages, history, notes and open assessments", async () => {
      listLeadAssessmentsMock.mockResolvedValue([
        assessmentSummary({ id: "asm_live" }),
        assessmentSummary({
          id: "asm_invited",
          status: AssessmentStatus.Invited,
          briefTitle: "Design critique",
          dueAt: null,
        }),
        assessmentSummary({ id: "asm_done", status: AssessmentStatus.Completed }),
        assessmentSummary({ id: "asm_declined", status: AssessmentStatus.Declined }),
      ]);

      const detail = await toolNamed(CopilotToolName.GetLead).execute(
        { leadId: "lead_1" },
        CONTEXT,
      );

      expect(loadLeadDetailMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        leadId: "lead_1",
        now: NOW,
        database: DATABASE,
      });
      expect(listLeadAssessmentsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        leadId: "lead_1",
        database: DATABASE,
      });
      expect(detail).toEqual({
        leadId: "lead_1",
        roleId: "role_1",
        roleName: "Backend Engineer",
        candidateProfileId: "prof_1",
        candidateName: "Priya Shah",
        headline: "Backend engineer",
        status: LeadStatus.Active,
        currentStage: { stageId: "stage_intro", name: "Intro call" },
        stages: [
          { stageId: "stage_sourced", name: "Sourced" },
          { stageId: "stage_intro", name: "Intro call" },
        ],
        daysInStage: 4,
        timeline: [
          {
            occurredAt: "2026-09-24T10:00:00.000Z",
            actorName: "Alex Recruiter",
            text: "Marked Active at Intro call",
          },
          {
            occurredAt: "2026-09-22T10:00:00.000Z",
            actorName: null,
            text: "Moved from a deleted stage to Intro call",
          },
          {
            occurredAt: CREATED_AT.toISOString(),
            actorName: "Alex Recruiter",
            text: "Added at Sourced",
          },
        ],
        notes: [
          {
            authorName: "Alex Recruiter",
            createdAt: "2026-09-23T08:00:00.000Z",
            body: LONG_NOTE.slice(0, COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS),
          },
        ],
        openAssessments: [
          {
            assessmentId: "asm_live",
            briefTitle: "Payments service",
            status: AssessmentStatus.InProgress,
            dueAt: "2026-10-01T17:00:00.000Z",
          },
          {
            assessmentId: "asm_invited",
            briefTitle: "Design critique",
            status: AssessmentStatus.Invited,
            dueAt: null,
          },
        ],
      });
    });
  });

  describe("list_briefs", () => {
    test("projects every brief to its compact row", async () => {
      const rows = await toolNamed(CopilotToolName.ListBriefs).execute(
        { status: null },
        CONTEXT,
      );

      expect(listBriefsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        database: DATABASE,
      });
      expect(rows).toEqual([
        {
          briefId: "brief_1",
          title: "Payments service",
          status: AssessmentBriefStatus.Active,
          expectedHours: 4,
          deadlineDays: 5,
          issuedCount: 7,
          liveCount: 2,
        },
        {
          briefId: "brief_2",
          title: "Design critique",
          status: AssessmentBriefStatus.Draft,
          expectedHours: 4,
          deadlineDays: 5,
          issuedCount: 0,
          liveCount: 0,
        },
      ]);
    });

    test("keeps only briefs with the asked status", async () => {
      const rows = await toolNamed(CopilotToolName.ListBriefs).execute(
        { status: AssessmentBriefStatus.Active },
        CONTEXT,
      );

      expect(rows).toEqual([expect.objectContaining({ briefId: "brief_1" })]);
    });
  });

  describe("get_brief", () => {
    test("projects the brief with its whole short body and rubric headings", async () => {
      const detail = await toolNamed(CopilotToolName.GetBrief).execute(
        { briefId: "brief_1" },
        CONTEXT,
      );

      expect(loadBriefMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        briefId: "brief_1",
        database: DATABASE,
      });
      expect(detail).toEqual({
        briefId: "brief_1",
        title: "Payments service",
        status: AssessmentBriefStatus.Active,
        expectedHours: 4,
        deadlineDays: 5,
        body: "Build a ledger.",
        bodyTruncated: false,
        rubricHeadings: ["Correctness", "Code quality"],
      });
    });

    test("clips a long body and says so", async () => {
      const longBody = "b".repeat(COPILOT_BRIEF_BODY_MAX_CHARS + 1);
      loadBriefMock.mockResolvedValue(briefDetail(longBody));

      const detail = await toolNamed(CopilotToolName.GetBrief).execute(
        { briefId: "brief_1" },
        CONTEXT,
      );

      expect(detail).toMatchObject({
        body: longBody.slice(0, COPILOT_BRIEF_BODY_MAX_CHARS),
        bodyTruncated: true,
      });
    });

    test("a body of exactly the limit is not truncated", async () => {
      loadBriefMock.mockResolvedValue(
        briefDetail("b".repeat(COPILOT_BRIEF_BODY_MAX_CHARS)),
      );

      const detail = await toolNamed(CopilotToolName.GetBrief).execute(
        { briefId: "brief_1" },
        CONTEXT,
      );

      expect(detail).toMatchObject({ bodyTruncated: false });
    });
  });
});
