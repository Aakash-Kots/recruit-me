import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  COPILOT_BRIEF_BODY_MAX_CHARS,
  COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS,
  COPILOT_LIST_LIMIT_DEFAULT,
  COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
  COPILOT_RESUME_MAX_CHARS,
} from "@/lib/constants/copilot";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { CallKind } from "@/lib/enums/calls";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { CopilotCompareKind, CopilotToolName } from "@/lib/enums/copilot";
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
  CandidatePersonDetail,
  WorkspaceCandidate,
} from "@/lib/types/candidates";
import type {
  BoardLead,
  LeadCandidateSummary,
  LeadDetail,
} from "@/lib/types/leads";
import type { RoleBoard, RoleSummary } from "@/lib/types/roles";
import type { DbOrTransaction } from "@/server/db/client";
import type {
  ResumeEducation,
  ResumeExperience,
  ResumeLink,
  ResumeSkill,
} from "@/server/db/types";
import { buildWorkspaceTools } from "@/server/services/copilot/build-workspace-tools";
import type { OrganizationCandidateResume } from "@/server/services/resume/load-candidate-resume-for-organization";

const {
  listRolesMock,
  loadRoleBoardMock,
  loadLeadDetailMock,
  listLeadAssessmentsMock,
  listBriefsMock,
  loadBriefMock,
  listWorkspaceCandidatesMock,
  loadCandidatePersonMock,
  loadCandidateResumeMock,
  listOrganizationAssessmentsMock,
  findHumanReviewedAssessmentIdsMock,
  compareCopilotSubjectsMock,
} = vi.hoisted(() => ({
  listRolesMock: vi.fn(),
  loadRoleBoardMock: vi.fn(),
  loadLeadDetailMock: vi.fn(),
  listLeadAssessmentsMock: vi.fn(),
  listBriefsMock: vi.fn(),
  loadBriefMock: vi.fn(),
  listWorkspaceCandidatesMock: vi.fn(),
  loadCandidatePersonMock: vi.fn(),
  loadCandidateResumeMock: vi.fn(),
  listOrganizationAssessmentsMock: vi.fn(),
  findHumanReviewedAssessmentIdsMock: vi.fn(),
  compareCopilotSubjectsMock: vi.fn(),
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
vi.mock("@/server/services/candidates/list-workspace-candidates", () => ({
  listWorkspaceCandidates: listWorkspaceCandidatesMock,
}));
vi.mock("@/server/services/candidates/load-candidate-person", () => ({
  loadCandidatePerson: loadCandidatePersonMock,
}));
vi.mock("@/server/services/resume/load-candidate-resume-for-organization", () => ({
  loadCandidateResumeForOrganization: loadCandidateResumeMock,
}));
vi.mock("@/server/services/assessments/list-organization-assessments", () => ({
  listOrganizationAssessments: listOrganizationAssessmentsMock,
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  findHumanReviewedAssessmentIds: findHumanReviewedAssessmentIdsMock,
}));
vi.mock("@/server/services/copilot/compare-copilot-subjects", () => ({
  compareCopilotSubjects: compareCopilotSubjectsMock,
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
  format: AssessmentFormat.TakeHome,
  timeLimitMinutes: null,
  startWindowHours: null,
  enabledEvals: [AssessmentEval.CodeQuality],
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

const PRIYA_LEAD = {
  leadId: "lead_1",
  roleId: "role_1",
  roleName: "Backend Engineer",
  stageName: "Intro call",
  stageIndex: 2,
  stageCount: 5,
  status: LeadStatus.Active,
  updatedAt: new Date("2026-09-25T10:00:00.000Z"),
};

const PRIYA_CALL = {
  callId: "call_9",
  leadId: "lead_1",
  kind: CallKind.Technical,
  scheduledAt: new Date("2026-09-30T14:00:00.000Z"),
};

const SAM_LEAD = {
  ...PRIYA_LEAD,
  leadId: "lead_2",
  roleId: "role_2",
  roleName: "Product Designer",
  stageName: "Sourced",
  stageIndex: 1,
  stageCount: 4,
  status: LeadStatus.Rejected,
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
    format: AssessmentFormat.TakeHome,
    dueAt: new Date("2026-10-01T17:00:00.000Z"),
    startBy: null,
    isOverdue: false,
    collectionReason: null,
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

function workspaceCandidate(
  candidate: LeadCandidateSummary,
  overrides: Partial<WorkspaceCandidate> = {},
): WorkspaceCandidate {
  return {
    candidate,
    leads: [],
    latestAssessment: null,
    nextCall: null,
    ...overrides,
  };
}

function resumeWith(
  overrides: Partial<OrganizationCandidateResume>,
): OrganizationCandidateResume {
  return {
    originalFilename: "priya.pdf",
    summaryText: "Backend engineer who ships.",
    experiences: [],
    education: [],
    skills: [],
    projects: [],
    certifications: [],
    links: [],
    ...overrides,
  };
}

function experience(title: string, description: string | null): ResumeExperience {
  return {
    title,
    companyName: "Acme",
    startedOn: new Date("2022-01-01T00:00:00.000Z"),
    endedOn: null,
    isCurrent: true,
    description,
  } as ResumeExperience;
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
    listWorkspaceCandidatesMock.mockReset().mockResolvedValue([]);
    loadCandidatePersonMock.mockReset();
    loadCandidateResumeMock.mockReset();
    listOrganizationAssessmentsMock.mockReset().mockResolvedValue([]);
    findHumanReviewedAssessmentIdsMock.mockReset().mockResolvedValue(new Set());
    compareCopilotSubjectsMock.mockReset();
  });

  test("registers the ten read tools", () => {
    expect(buildTools().map((tool) => tool.name)).toEqual([
      CopilotToolName.ListRoles,
      CopilotToolName.GetRolePipeline,
      CopilotToolName.GetLead,
      CopilotToolName.ListBriefs,
      CopilotToolName.GetBrief,
      CopilotToolName.ListCandidates,
      CopilotToolName.GetCandidate,
      CopilotToolName.GetCandidateResume,
      CopilotToolName.ListAssessments,
      CopilotToolName.Compare,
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
          format: AssessmentFormat.TakeHome,
          timeLimitMinutes: null,
          issuedCount: 7,
          liveCount: 2,
        },
        {
          briefId: "brief_2",
          title: "Design critique",
          status: AssessmentBriefStatus.Draft,
          expectedHours: 4,
          deadlineDays: 5,
          format: AssessmentFormat.TakeHome,
          timeLimitMinutes: null,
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
        format: AssessmentFormat.TakeHome,
        timeLimitMinutes: null,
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

  describe("list_candidates", () => {
    const ALL_FILTERS_OFF = {
      query: null,
      roleId: null,
      leadStatus: null,
      cursor: null,
      limit: null,
    };

    test("projects each candidate with their leads, latest assessment and next call", async () => {
      listWorkspaceCandidatesMock.mockResolvedValue([
        workspaceCandidate(PRIYA, {
          leads: [PRIYA_LEAD],
          latestAssessment: assessmentSummary({ id: "asm_1" }),
          nextCall: PRIYA_CALL,
        }),
      ]);

      const page = await toolNamed(CopilotToolName.ListCandidates).execute(
        ALL_FILTERS_OFF,
        CONTEXT,
      );

      expect(listWorkspaceCandidatesMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        database: DATABASE,
      });
      expect(page).toEqual({
        candidates: [
          {
            candidateProfileId: "prof_1",
            name: "Priya Shah",
            headline: "Backend engineer",
            location: "London",
            leads: [
              {
                leadId: "lead_1",
                roleId: "role_1",
                roleName: "Backend Engineer",
                stageName: "Intro call",
                stageIndex: 2,
                stageCount: 5,
                status: LeadStatus.Active,
                updatedAt: "2026-09-25T10:00:00.000Z",
              },
            ],
            latestAssessment: {
              assessmentId: "asm_1",
              leadId: "lead_1",
              briefTitle: "Payments service",
              status: AssessmentStatus.InProgress,
              dueAt: "2026-10-01T17:00:00.000Z",
              isOverdue: false,
              submittedAt: null,
            },
            nextCall: {
              leadId: "lead_1",
              kind: CallKind.Technical,
              scheduledAt: "2026-09-30T14:00:00.000Z",
            },
          },
        ],
        nextCursor: null,
        totalCount: 1,
      });
    });

    test("filters by name or headline text, ignoring case", async () => {
      listWorkspaceCandidatesMock.mockResolvedValue([
        workspaceCandidate(PRIYA),
        workspaceCandidate(SAM),
      ]);

      const byName = await toolNamed(CopilotToolName.ListCandidates).execute(
        { ...ALL_FILTERS_OFF, query: "OKAFOR" },
        CONTEXT,
      );
      const byHeadline = await toolNamed(CopilotToolName.ListCandidates).execute(
        { ...ALL_FILTERS_OFF, query: "backend" },
        CONTEXT,
      );

      expect(byName).toMatchObject({
        candidates: [{ candidateProfileId: "prof_2" }],
        totalCount: 1,
      });
      expect(byHeadline).toMatchObject({
        candidates: [{ candidateProfileId: "prof_1" }],
        totalCount: 1,
      });
    });

    test("filters by role and by lead status", async () => {
      listWorkspaceCandidatesMock.mockResolvedValue([
        workspaceCandidate(PRIYA, { leads: [PRIYA_LEAD] }),
        workspaceCandidate(SAM, { leads: [SAM_LEAD] }),
      ]);

      const byRole = await toolNamed(CopilotToolName.ListCandidates).execute(
        { ...ALL_FILTERS_OFF, roleId: "role_2" },
        CONTEXT,
      );
      const byStatus = await toolNamed(CopilotToolName.ListCandidates).execute(
        { ...ALL_FILTERS_OFF, leadStatus: LeadStatus.Active },
        CONTEXT,
      );

      expect(byRole).toMatchObject({
        candidates: [{ candidateProfileId: "prof_2" }],
      });
      expect(byStatus).toMatchObject({
        candidates: [{ candidateProfileId: "prof_1" }],
      });
    });

    test("pages by cursor until the list runs out", async () => {
      const people = Array.from({ length: 5 }, (_, index) =>
        workspaceCandidate({
          ...PRIYA,
          candidateProfileId: `prof_${index}`,
        }),
      );
      listWorkspaceCandidatesMock.mockResolvedValue(people);
      const tool = toolNamed(CopilotToolName.ListCandidates);

      const first = await tool.execute({ ...ALL_FILTERS_OFF, limit: 2 }, CONTEXT);
      const last = await tool.execute(
        { ...ALL_FILTERS_OFF, limit: 2, cursor: "4" },
        CONTEXT,
      );

      expect(first).toMatchObject({
        candidates: [
          { candidateProfileId: "prof_0" },
          { candidateProfileId: "prof_1" },
        ],
        nextCursor: "2",
        totalCount: 5,
      });
      expect(last).toMatchObject({
        candidates: [{ candidateProfileId: "prof_4" }],
        nextCursor: null,
      });
    });

    test("uses the default page size when no limit is given", async () => {
      listWorkspaceCandidatesMock.mockResolvedValue(
        Array.from({ length: COPILOT_LIST_LIMIT_DEFAULT + 1 }, (_, index) =>
          workspaceCandidate({ ...PRIYA, candidateProfileId: `prof_${index}` }),
        ),
      );

      const page = await toolNamed(CopilotToolName.ListCandidates).execute(
        ALL_FILTERS_OFF,
        CONTEXT,
      );

      expect(page).toMatchObject({
        nextCursor: String(COPILOT_LIST_LIMIT_DEFAULT),
      });
    });
  });

  describe("get_candidate", () => {
    const PERSON: CandidatePersonDetail = {
      candidate: PRIYA,
      githubLogin: "priya-codes",
      leads: [
        {
          ...PRIYA_LEAD,
          ownerName: "Alex Recruiter",
          daysInStage: 4,
          noteCount: 2,
          latestNote: {
            body: LONG_NOTE,
            createdAt: new Date("2026-09-23T08:00:00.000Z"),
          },
        },
      ],
      assessments: [assessmentSummary({ id: "asm_1" })],
      nextCall: null,
      evidence: {
        verdicts: [
          {
            profileClaimId: "claim_1",
            claimType: ClaimType.Technology,
            statement: "Built a payments ledger in Go",
            subject: "Go",
            verdict: ClaimVerdict.Corroborated,
            confidence: 0.93,
            rationale: "Commits in priya-codes/ledger",
            adjudicatedAt: "2026-09-20T00:00:00.000Z",
          },
        ],
        repositories: [],
        citedEvidence: [],
      },
      resume: null,
    };

    test("projects the person with clipped notes and verdicts stripped of confidence", async () => {
      loadCandidatePersonMock.mockResolvedValue(PERSON);

      const detail = await toolNamed(CopilotToolName.GetCandidate).execute(
        { candidateProfileId: "prof_1" },
        CONTEXT,
      );

      expect(loadCandidatePersonMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        candidateProfileId: "prof_1",
        now: NOW,
        database: DATABASE,
      });
      expect(detail).toMatchObject({
        candidateProfileId: "prof_1",
        githubLogin: "priya-codes",
        leads: [
          {
            leadId: "lead_1",
            ownerName: "Alex Recruiter",
            daysInStage: 4,
            noteCount: 2,
            latestNote: {
              createdAt: "2026-09-23T08:00:00.000Z",
              body: LONG_NOTE.slice(0, COPILOT_LEAD_NOTE_SNIPPET_MAX_CHARS),
            },
          },
        ],
        assessments: [{ assessmentId: "asm_1" }],
        nextCall: null,
        resumeFilename: null,
        claimVerification: {
          claims: [
            {
              statement: "Built a payments ledger in Go",
              verdict: ClaimVerdict.Corroborated,
            },
          ],
        },
      });
      expect(JSON.stringify(detail)).not.toContain("confidence");
      expect(JSON.stringify(detail)).not.toContain("rationale");
    });

    test("a candidate the workspace does not track fails the call", async () => {
      loadCandidatePersonMock.mockRejectedValue(new Error("Candidate not found"));

      await expect(
        toolNamed(CopilotToolName.GetCandidate).execute(
          { candidateProfileId: "prof_foreign" },
          CONTEXT,
        ),
      ).rejects.toThrow("Candidate not found");
    });
  });

  describe("get_candidate_resume", () => {
    test("projects every section in the resume's own order", async () => {
      loadCandidateResumeMock.mockResolvedValue(
        resumeWith({
          experiences: [experience("Staff engineer", "Led payments")],
          education: [
            {
              institution: "UCL",
              credential: "BSc",
              fieldOfStudy: "Computer Science",
              startedOn: null,
              endedOn: null,
            } as ResumeEducation,
          ],
          skills: [{ name: "Go" } as ResumeSkill, { name: "SQL" } as ResumeSkill],
          links: [{ label: "GitHub", url: "https://github.com/priya" } as ResumeLink],
        }),
      );

      const resume = await toolNamed(CopilotToolName.GetCandidateResume).execute(
        { candidateProfileId: "prof_1" },
        CONTEXT,
      );

      expect(loadCandidateResumeMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        candidateProfileId: "prof_1",
        database: DATABASE,
      });
      expect(resume).toEqual({
        filename: "priya.pdf",
        summary: "Backend engineer who ships.",
        experiences: [
          {
            title: "Staff engineer",
            company: "Acme",
            startedOn: "2022-01-01T00:00:00.000Z",
            endedOn: null,
            isCurrent: true,
            description: "Led payments",
          },
        ],
        education: [
          {
            institution: "UCL",
            credential: "BSc",
            fieldOfStudy: "Computer Science",
            startedOn: null,
            endedOn: null,
          },
        ],
        skills: ["Go", "SQL"],
        projects: [],
        certifications: [],
        links: [{ label: "GitHub", url: "https://github.com/priya" }],
        truncated: false,
      });
    });

    test("clips a long description and says so", async () => {
      const longDescription = "d".repeat(COPILOT_RESUME_DESCRIPTION_MAX_CHARS + 1);
      loadCandidateResumeMock.mockResolvedValue(
        resumeWith({ experiences: [experience("Staff engineer", longDescription)] }),
      );

      const resume = await toolNamed(CopilotToolName.GetCandidateResume).execute(
        { candidateProfileId: "prof_1" },
        CONTEXT,
      );

      expect(resume).toMatchObject({
        experiences: [
          {
            description: longDescription.slice(
              0,
              COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
            ),
          },
        ],
        truncated: true,
      });
    });

    test("stops at the budget, keeping a leading prefix of each section", async () => {
      const entryDescription = "d".repeat(COPILOT_RESUME_DESCRIPTION_MAX_CHARS);
      const experiences = Array.from({ length: 20 }, (_, index) =>
        experience(`Role ${index}`, entryDescription),
      );
      loadCandidateResumeMock.mockResolvedValue(
        resumeWith({ experiences, skills: [{ name: "Go" } as ResumeSkill] }),
      );

      const resume = await toolNamed(CopilotToolName.GetCandidateResume).execute(
        { candidateProfileId: "prof_1" },
        CONTEXT,
      );

      const kept = (resume as { experiences: { title: string }[] }).experiences;
      expect(kept.length).toBeGreaterThan(0);
      expect(kept.length).toBeLessThan(experiences.length);
      expect(kept.map((entry) => entry.title)).toEqual(
        experiences.slice(0, kept.length).map((entry) => entry.title),
      );
      expect(JSON.stringify(resume).length).toBeLessThan(
        COPILOT_RESUME_MAX_CHARS + 1_000,
      );
      expect(resume).toMatchObject({ truncated: true });
    });
  });

  describe("list_assessments", () => {
    const ALL_FILTERS_OFF = {
      status: null,
      briefId: null,
      updatedWithinDays: null,
      needsHumanReview: null,
      limit: null,
    };

    test("passes the filters through, turning days into an instant", async () => {
      await toolNamed(CopilotToolName.ListAssessments).execute(
        {
          status: AssessmentStatus.Submitted,
          briefId: "brief_1",
          updatedWithinDays: 7,
          needsHumanReview: true,
          limit: null,
        },
        CONTEXT,
      );

      expect(listOrganizationAssessmentsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        status: AssessmentStatus.Submitted,
        briefId: "brief_1",
        updatedSince: new Date("2026-09-19T12:00:00.000Z"),
        needsHumanReview: true,
        database: DATABASE,
      });
    });

    test("leaves every filter off when none is given", async () => {
      await toolNamed(CopilotToolName.ListAssessments).execute(
        ALL_FILTERS_OFF,
        CONTEXT,
      );

      expect(listOrganizationAssessmentsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        status: undefined,
        briefId: undefined,
        updatedSince: undefined,
        needsHumanReview: false,
        database: DATABASE,
      });
    });

    test("projects the page and marks which ones a reviewer has scored", async () => {
      const submittedAt = new Date("2026-09-24T09:00:00.000Z");
      listOrganizationAssessmentsMock.mockResolvedValue([
        assessmentSummary({
          id: "asm_1",
          status: AssessmentStatus.Submitted,
          milestones: {
            invitedAt: CREATED_AT,
            acceptedAt: CREATED_AT,
            startedAt: CREATED_AT,
            submittedAt,
            completedAt: null,
            closedAt: null,
          },
        }),
        assessmentSummary({ id: "asm_2" }),
        assessmentSummary({ id: "asm_3" }),
      ]);
      findHumanReviewedAssessmentIdsMock.mockResolvedValue(new Set(["asm_1"]));

      const list = await toolNamed(CopilotToolName.ListAssessments).execute(
        { ...ALL_FILTERS_OFF, limit: 2 },
        CONTEXT,
      );

      expect(findHumanReviewedAssessmentIdsMock).toHaveBeenCalledWith({
        assessmentIds: ["asm_1", "asm_2"],
        database: DATABASE,
      });
      expect(list).toEqual({
        assessments: [
          {
            assessmentId: "asm_1",
            leadId: "lead_1",
            candidateName: "Priya Shah",
            briefTitle: "Payments service",
            status: AssessmentStatus.Submitted,
            environment: AssessmentEnvironment.Workbench,
            dueAt: "2026-10-01T17:00:00.000Z",
            isOverdue: false,
            submittedAt: submittedAt.toISOString(),
            hasHumanReview: true,
            updatedAt: CREATED_AT.toISOString(),
          },
          expect.objectContaining({ assessmentId: "asm_2", hasHumanReview: false }),
        ],
        totalCount: 3,
      });
    });
  });

  describe("compare", () => {
    test("hands the ids through in the order given", async () => {
      const comparison = {
        kind: CopilotCompareKind.Candidate,
        subjects: [],
        rows: [],
      };
      compareCopilotSubjectsMock.mockResolvedValue(comparison);

      const result = await toolNamed(CopilotToolName.Compare).execute(
        {
          kind: CopilotCompareKind.Candidate,
          ids: ["prof_2", "prof_1"],
          fields: null,
        },
        CONTEXT,
      );

      expect(compareCopilotSubjectsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        kind: CopilotCompareKind.Candidate,
        ids: ["prof_2", "prof_1"],
        fields: null,
        now: NOW,
        database: DATABASE,
      });
      expect(result).toBe(comparison);
    });
  });
});
