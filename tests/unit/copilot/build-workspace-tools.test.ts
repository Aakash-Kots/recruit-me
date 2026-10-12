import { beforeEach, describe, expect, test, vi } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import {
  COPILOT_BRIEF_BODY_MAX_CHARS,
  COPILOT_ROLE_CANDIDATE_NOTE_SNIPPET_MAX_CHARS,
  COPILOT_LIST_LIMIT_DEFAULT,
  COPILOT_RESUME_DESCRIPTION_MAX_CHARS,
  COPILOT_RESUME_MAX_CHARS,
} from "@/lib/constants/copilot";
import {
  RoleAssessmentStatus,
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { RankingWeightPreset } from "@/lib/enums/ranking";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { CopilotCompareKind, CopilotToolName } from "@/lib/enums/copilot";
import {
  RoleCandidateAssessmentMilestone,
  RoleCandidateSource,
  RoleCandidateStatus,
  RoleCandidateTimelineEntryKind,
} from "@/lib/enums/role-candidates";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import { toCandidateSimulationExercise } from "@/lib/helpers/simulations/to-candidate-simulation-exercise";
import type { RoleAssessmentSettings } from "@/lib/schemas";
import type { ToolDefinition, ToolExecutionContext } from "@/lib/types/ai";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type {
  CandidatePersonDetail,
  WorkspaceCandidate,
} from "@/lib/types/candidates";
import type {
  RoleCandidatePerson,
  RoleCandidateDetail,
} from "@/lib/types/role-candidates";
import type {
  RoleAssessmentDetail,
  RoleAssessmentSummary,
  RoleCandidate,
  RoleCandidates,
  RoleSummary,
} from "@/lib/types/roles";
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
  loadRoleCandidatesMock,
  loadRoleCandidateDetailMock,
  listRoleCandidateAssessmentsMock,
  listRoleAssessmentsMock,
  loadRoleAssessmentMock,
  listWorkspaceCandidatesMock,
  loadCandidatePersonMock,
  loadCandidateResumeMock,
  listOrganizationAssessmentsMock,
  compareCopilotSubjectsMock,
  readRoleAssessmentsMock,
} = vi.hoisted(() => ({
  listRolesMock: vi.fn(),
  loadRoleCandidatesMock: vi.fn(),
  loadRoleCandidateDetailMock: vi.fn(),
  listRoleCandidateAssessmentsMock: vi.fn(),
  listRoleAssessmentsMock: vi.fn(),
  loadRoleAssessmentMock: vi.fn(),
  listWorkspaceCandidatesMock: vi.fn(),
  loadCandidatePersonMock: vi.fn(),
  loadCandidateResumeMock: vi.fn(),
  listOrganizationAssessmentsMock: vi.fn(),
  compareCopilotSubjectsMock: vi.fn(),
  readRoleAssessmentsMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/roles/list-roles", () => ({
  listRoles: listRolesMock,
}));
vi.mock("@/server/services/roles/load-role-candidates", () => ({
  loadRoleCandidates: loadRoleCandidatesMock,
}));
vi.mock("@/server/services/role-candidates/load-role-candidate-detail", () => ({
  loadRoleCandidateDetail: loadRoleCandidateDetailMock,
}));
vi.mock(
  "@/server/services/assessments/list-role-candidate-assessments",
  () => ({
    listRoleCandidateAssessments: listRoleCandidateAssessmentsMock,
  }),
);
vi.mock("@/server/services/roles/list-role-assessments", () => ({
  listRoleAssessments: listRoleAssessmentsMock,
}));
vi.mock("@/server/services/roles/load-role-assessment", () => ({
  loadRoleAssessment: loadRoleAssessmentMock,
}));
vi.mock("@/server/services/candidates/list-workspace-candidates", () => ({
  listWorkspaceCandidates: listWorkspaceCandidatesMock,
}));
vi.mock("@/server/services/candidates/load-candidate-person", () => ({
  loadCandidatePerson: loadCandidatePersonMock,
}));
vi.mock(
  "@/server/services/resume/load-candidate-resume-for-organization",
  () => ({
    loadCandidateResumeForOrganization: loadCandidateResumeMock,
  }),
);
vi.mock("@/server/services/assessments/list-organization-assessments", () => ({
  listOrganizationAssessments: listOrganizationAssessmentsMock,
}));
vi.mock("@/server/services/copilot/compare-copilot-subjects", () => ({
  compareCopilotSubjects: compareCopilotSubjectsMock,
}));
vi.mock("@/server/services/roles/helpers", () => ({
  readRoleAssessments: readRoleAssessmentsMock,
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
  activeCandidateCount: 3,
  createdAt: CREATED_AT,
};

const CLOSED_ROLE: RoleSummary = {
  ...OPEN_ROLE,
  id: "role_2",
  name: "Product Designer",
  status: RoleStatus.Closed,
  category: RoleCategory.Design,
  activeCandidateCount: 0,
};

const PRIYA: RoleCandidatePerson = {
  candidateProfileId: "prof_1",
  userId: "usr_priya",
  name: "Priya Shah",
  image: null,
  headline: "Backend engineer",
  location: "London",
  yearsExperience: 6,
  isSearchable: true,
};

const SAM: RoleCandidatePerson = {
  ...PRIYA,
  candidateProfileId: "prof_2",
  userId: "usr_sam",
  name: "Sam Okafor",
  headline: null,
};

const PRIYA_CARD: RoleCandidate = {
  roleCandidateId: "role_candidate_1",
  candidate: PRIYA,
  languages: ["Go", "TypeScript"],
  status: RoleCandidateStatus.Active,
  assessments: [],
  createdAt: new Date("2026-09-20T09:00:00.000Z"),
  updatedAt: new Date("2026-09-25T10:00:00.000Z"),
};

const SAM_CARD: RoleCandidate = {
  roleCandidateId: "role_candidate_2",
  candidate: SAM,
  languages: [],
  status: RoleCandidateStatus.Rejected,
  assessments: [],
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
};

const ROLE_CANDIDATES: RoleCandidates = {
  role: OPEN_ROLE,
  roleAssessments: [],
  candidates: [PRIYA_CARD, SAM_CARD],
};

const LONG_NOTE = "n".repeat(
  COPILOT_ROLE_CANDIDATE_NOTE_SNIPPET_MAX_CHARS + 50,
);

const ROLE_CANDIDATE_DETAIL: RoleCandidateDetail = {
  roleCandidate: {
    roleCandidateId: "role_candidate_1",
    roleId: "role_1",
    roleName: "Backend Engineer",
    status: RoleCandidateStatus.Active,
    source: RoleCandidateSource.Search,
    ownerName: "Alex Recruiter",
    createdAt: CREATED_AT,
  },
  candidate: PRIYA,
  verdicts: [],
  repositories: [],
  citedEvidence: [],
  timeline: [
    {
      kind: RoleCandidateTimelineEntryKind.StatusChanged,
      id: "entry_3",
      occurredAt: new Date("2026-09-24T10:00:00.000Z"),
      status: RoleCandidateStatus.Active,
    },
    {
      kind: RoleCandidateTimelineEntryKind.Assessment,
      id: "entry_2",
      occurredAt: new Date("2026-09-22T10:00:00.000Z"),
      assessmentId: "asm_1",
      briefTitle: "Payments service",
      milestone: RoleCandidateAssessmentMilestone.Submitted,
    },
    {
      kind: RoleCandidateTimelineEntryKind.Created,
      id: "entry_1",
      occurredAt: CREATED_AT,
      actorName: "Alex Recruiter",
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
};

const ROLE_ASSESSMENT_SETTINGS: RoleAssessmentSettings = {
  kind: AssessmentKind.Code,
  codeTaskType: null,
  format: AssessmentFormat.TakeHome,
  expectedHours: 4,
  deadlineDays: 5,
  timeLimitMinutes: null,
  startWindowHours: null,
  environment: AssessmentEnvironment.OwnHarness,
  enabledEvals: [AssessmentEval.Code],
  aiKeyProviders: [],
  aiBudgetUsd: null,
  followUp: ROLE_ASSESSMENT_DEFAULT_SETTINGS.followUp,
  rankingWeightPreset: RankingWeightPreset.Balanced,
};

const ACTIVE_ROLE_ASSESSMENT: RoleAssessmentSummary = {
  id: "role_assessment_1",
  roleId: "role_1",
  title: "Payments service",
  status: RoleAssessmentStatus.Active,
  stackTags: ["go"],
  templateRepositoryFullName: null,
  version: 2,
  firstIssuedAt: CREATED_AT,
  settings: ROLE_ASSESSMENT_SETTINGS,
  exercises: null,
  exercisesLastTestedHash: null,
  successCriteria: [],
  codeTaskReference: null,
  publishBlocker: null,
  updatedAt: CREATED_AT,
};

const DRAFT_ROLE_ASSESSMENT: RoleAssessmentSummary = {
  ...ACTIVE_ROLE_ASSESSMENT,
  id: "role_assessment_2",
  roleId: "role_2",
  title: "Design critique",
  status: RoleAssessmentStatus.Draft,
  version: 1,
  firstIssuedAt: null,
  settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
};

const PRIYA_ROLE_CANDIDATE = {
  roleCandidateId: "role_candidate_1",
  roleId: "role_1",
  roleName: "Backend Engineer",
  status: RoleCandidateStatus.Active,
  latestAssessmentStatus: AssessmentStatus.InProgress,
  updatedAt: new Date("2026-09-25T10:00:00.000Z"),
};

const SAM_ROLE_CANDIDATE = {
  ...PRIYA_ROLE_CANDIDATE,
  roleCandidateId: "role_candidate_2",
  roleId: "role_2",
  roleName: "Product Designer",
  status: RoleCandidateStatus.Rejected,
  latestAssessmentStatus: null,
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
  overrides: Partial<Omit<AssessmentSummary, "kind" | "environment">>,
): AssessmentSummary {
  return {
    id: "asm_1",
    roleCandidateId: "role_candidate_1",
    status: AssessmentStatus.InProgress,
    roleAssessmentId: "role_assessment_1",
    briefTitle: "Payments service",
    roleAssessmentVersion: 1,
    expectedHours: 4,
    candidateName: "Priya Shah",
    kind: AssessmentKind.Code,
    environment: AssessmentEnvironment.OwnHarness,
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

function roleAssessmentDetail(body: string): RoleAssessmentDetail {
  return {
    roleAssessment: ACTIVE_ROLE_ASSESSMENT,
    roleName: "Backend Engineer",
    body,
  };
}

function workspaceCandidate(
  candidate: RoleCandidatePerson,
  overrides: Partial<WorkspaceCandidate> = {},
): WorkspaceCandidate {
  return {
    candidate,
    roleCandidates: [],
    latestAssessment: null,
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

function experience(
  title: string,
  description: string | null,
): ResumeExperience {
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
    loadRoleCandidatesMock.mockReset().mockResolvedValue(ROLE_CANDIDATES);
    loadRoleCandidateDetailMock
      .mockReset()
      .mockResolvedValue(ROLE_CANDIDATE_DETAIL);
    listRoleCandidateAssessmentsMock.mockReset().mockResolvedValue([]);
    listRoleAssessmentsMock.mockReset().mockResolvedValue([
      { roleId: "role_1", roleAssessments: [ACTIVE_ROLE_ASSESSMENT] },
      { roleId: "role_2", roleAssessments: [DRAFT_ROLE_ASSESSMENT] },
    ]);
    loadRoleAssessmentMock
      .mockReset()
      .mockResolvedValue(roleAssessmentDetail("Build a ledger."));
    listWorkspaceCandidatesMock.mockReset().mockResolvedValue([]);
    loadCandidatePersonMock.mockReset();
    loadCandidateResumeMock.mockReset();
    listOrganizationAssessmentsMock.mockReset().mockResolvedValue([]);
    compareCopilotSubjectsMock.mockReset();
    readRoleAssessmentsMock
      .mockReset()
      .mockResolvedValue([ACTIVE_ROLE_ASSESSMENT, DRAFT_ROLE_ASSESSMENT]);
  });

  test("registers the ten read tools", () => {
    expect(buildTools().map((tool) => tool.name)).toEqual([
      CopilotToolName.ListRoles,
      CopilotToolName.GetRole,
      CopilotToolName.GetRoleCandidate,
      CopilotToolName.ListRoleAssessments,
      CopilotToolName.GetRoleAssessment,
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
      expect(listRoleAssessmentsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleIds: ["role_1", "role_2"],
        database: DATABASE,
      });
      expect(rows).toEqual([
        {
          roleId: "role_1",
          name: "Backend Engineer",
          category: RoleCategory.Engineering,
          status: RoleStatus.Open,
          activeCandidateCount: 3,
          assessments: [
            {
              roleAssessmentId: "role_assessment_1",
              title: "Payments service",
              status: RoleAssessmentStatus.Active,
            },
          ],
          createdAt: CREATED_AT.toISOString(),
        },
        {
          roleId: "role_2",
          name: "Product Designer",
          category: RoleCategory.Design,
          status: RoleStatus.Closed,
          activeCandidateCount: 0,
          assessments: [
            {
              roleAssessmentId: "role_assessment_2",
              title: "Design critique",
              status: RoleAssessmentStatus.Draft,
            },
          ],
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
      expect(listRoleAssessmentsMock).toHaveBeenCalledWith(
        expect.objectContaining({ roleIds: ["role_2"] }),
      );
    });
  });

  describe("get_role", () => {
    test("projects the role's assessments and candidates in order, with their attempts", async () => {
      loadRoleCandidatesMock.mockResolvedValue({
        ...ROLE_CANDIDATES,
        roleAssessments: [
          ACTIVE_ROLE_ASSESSMENT,
          {
            ...ACTIVE_ROLE_ASSESSMENT,
            id: "role_assessment_old",
            title: "Ledger rewrite",
            status: RoleAssessmentStatus.Archived,
            settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          },
        ],
        candidates: [
          {
            ...PRIYA_CARD,
            assessments: [
              assessmentSummary({
                id: "asm_1",
                status: AssessmentStatus.Submitted,
              }),
            ],
          },
          SAM_CARD,
        ],
      });

      const role = await toolNamed(CopilotToolName.GetRole).execute(
        { roleId: "role_1", status: null },
        CONTEXT,
      );

      expect(loadRoleCandidatesMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleId: "role_1",
        database: DATABASE,
      });
      expect(role).toEqual({
        roleId: "role_1",
        name: "Backend Engineer",
        status: RoleStatus.Open,
        assessments: [
          {
            roleAssessmentId: "role_assessment_1",
            title: "Payments service",
            status: RoleAssessmentStatus.Active,
            settings: ROLE_ASSESSMENT_SETTINGS,
          },
          {
            roleAssessmentId: "role_assessment_old",
            title: "Ledger rewrite",
            status: RoleAssessmentStatus.Archived,
            settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
          },
        ],
        candidates: [
          {
            roleCandidateId: "role_candidate_1",
            candidateProfileId: "prof_1",
            candidateName: "Priya Shah",
            status: RoleCandidateStatus.Active,
            assessments: [
              {
                assessmentId: "asm_1",
                title: "Payments service",
                status: AssessmentStatus.Submitted,
              },
            ],
            addedAt: "2026-09-20T09:00:00.000Z",
          },
          {
            roleCandidateId: "role_candidate_2",
            candidateProfileId: "prof_2",
            candidateName: "Sam Okafor",
            status: RoleCandidateStatus.Rejected,
            assessments: [],
            addedAt: CREATED_AT.toISOString(),
          },
        ],
      });
    });

    test("keeps only candidates with the asked decision", async () => {
      const role = await toolNamed(CopilotToolName.GetRole).execute(
        { roleId: "role_1", status: RoleCandidateStatus.Rejected },
        CONTEXT,
      );

      expect(role).toMatchObject({
        candidates: [{ roleCandidateId: "role_candidate_2" }],
      });
      expect((role as { candidates: unknown[] }).candidates).toHaveLength(1);
    });
  });

  describe("get_role_candidate", () => {
    test("projects the role candidate, its history, notes and open assessments", async () => {
      listRoleCandidateAssessmentsMock.mockResolvedValue([
        assessmentSummary({ id: "asm_live" }),
        assessmentSummary({
          id: "asm_invited",
          status: AssessmentStatus.Invited,
          briefTitle: "Design critique",
          dueAt: null,
        }),
        assessmentSummary({
          id: "asm_done",
          status: AssessmentStatus.Completed,
        }),
        assessmentSummary({
          id: "asm_declined",
          status: AssessmentStatus.Declined,
        }),
      ]);

      const detail = await toolNamed(CopilotToolName.GetRoleCandidate).execute(
        { roleCandidateId: "role_candidate_1" },
        CONTEXT,
      );

      expect(loadRoleCandidateDetailMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleCandidateId: "role_candidate_1",
        database: DATABASE,
      });
      expect(listRoleCandidateAssessmentsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleCandidateId: "role_candidate_1",
        database: DATABASE,
      });
      expect(detail).toEqual({
        roleCandidateId: "role_candidate_1",
        roleId: "role_1",
        roleName: "Backend Engineer",
        candidateProfileId: "prof_1",
        candidateName: "Priya Shah",
        headline: "Backend engineer",
        status: RoleCandidateStatus.Active,
        timeline: [
          {
            occurredAt: "2026-09-24T10:00:00.000Z",
            actorName: null,
            text: "Marked Active",
          },
          {
            occurredAt: "2026-09-22T10:00:00.000Z",
            actorName: null,
            text: "Payments service assessment submitted",
          },
          {
            occurredAt: CREATED_AT.toISOString(),
            actorName: "Alex Recruiter",
            text: "Added to the role",
          },
        ],
        notes: [
          {
            authorName: "Alex Recruiter",
            createdAt: "2026-09-23T08:00:00.000Z",
            body: LONG_NOTE.slice(
              0,
              COPILOT_ROLE_CANDIDATE_NOTE_SNIPPET_MAX_CHARS,
            ),
          },
        ],
        openAssessments: [
          {
            assessmentId: "asm_live",
            title: "Payments service",
            status: AssessmentStatus.InProgress,
            dueAt: "2026-10-01T17:00:00.000Z",
          },
          {
            assessmentId: "asm_invited",
            title: "Design critique",
            status: AssessmentStatus.Invited,
            dueAt: null,
          },
        ],
      });
    });
  });

  describe("list_role_assessments", () => {
    test("projects every role's assessments with their role", async () => {
      const rows = await toolNamed(CopilotToolName.ListRoleAssessments).execute(
        { roleId: null, status: null },
        CONTEXT,
      );

      expect(readRoleAssessmentsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        roleIds: ["role_1", "role_2"],
        includeArchived: false,
        database: DATABASE,
      });
      expect(rows).toEqual([
        {
          roleAssessmentId: "role_assessment_1",
          roleId: "role_1",
          roleName: "Backend Engineer",
          title: "Payments service",
          kind: AssessmentKind.Code,
          status: RoleAssessmentStatus.Active,
          version: 2,
          stackTags: ["go"],
        },
        {
          roleAssessmentId: "role_assessment_2",
          roleId: "role_2",
          roleName: "Product Designer",
          title: "Design critique",
          kind: AssessmentKind.Code,
          status: RoleAssessmentStatus.Draft,
          version: 1,
          stackTags: ["go"],
        },
      ]);
    });

    test("reads only the asked role's and keeps only the asked status", async () => {
      const rows = await toolNamed(CopilotToolName.ListRoleAssessments).execute(
        { roleId: "role_1", status: RoleAssessmentStatus.Active },
        CONTEXT,
      );

      expect(readRoleAssessmentsMock).toHaveBeenCalledWith(
        expect.objectContaining({
          roleIds: ["role_1"],
          includeArchived: false,
        }),
      );
      expect(rows).toEqual([
        expect.objectContaining({ roleAssessmentId: "role_assessment_1" }),
      ]);
    });

    test("reads archived ones only when asked for them", async () => {
      readRoleAssessmentsMock.mockResolvedValue([
        ACTIVE_ROLE_ASSESSMENT,
        {
          ...ACTIVE_ROLE_ASSESSMENT,
          id: "role_assessment_old",
          status: RoleAssessmentStatus.Archived,
        },
      ]);

      const rows = await toolNamed(CopilotToolName.ListRoleAssessments).execute(
        { roleId: null, status: RoleAssessmentStatus.Archived },
        CONTEXT,
      );

      expect(readRoleAssessmentsMock).toHaveBeenCalledWith(
        expect.objectContaining({ includeArchived: true }),
      );
      expect(rows).toEqual([
        expect.objectContaining({ roleAssessmentId: "role_assessment_old" }),
      ]);
    });
  });

  describe("get_role_assessment", () => {
    test("projects the role assessment with its role, settings and whole short body", async () => {
      const detail = await toolNamed(CopilotToolName.GetRoleAssessment).execute(
        { roleAssessmentId: "role_assessment_1" },
        CONTEXT,
      );

      expect(loadRoleAssessmentMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleAssessmentId: "role_assessment_1",
        database: DATABASE,
      });
      expect(detail).toEqual({
        roleAssessmentId: "role_assessment_1",
        roleId: "role_1",
        roleName: "Backend Engineer",
        title: "Payments service",
        status: RoleAssessmentStatus.Active,
        stackTags: ["go"],
        templateRepositoryFullName: null,
        version: 2,
        isIssued: true,
        settings: ROLE_ASSESSMENT_SETTINGS,
        body: "Build a ledger.",
        bodyTruncated: false,
        exercises: null,
        successCriteria: [],
        codeTaskReference: null,
      });
    });

    test("shows a simulation's scenario only as the candidate sees it", async () => {
      const [exercise] = SIMULATION_SCENARIO_TEMPLATES.map(
        (template) => template.exercise,
      );
      if (exercise === undefined) throw new Error("No simulation template");
      loadRoleAssessmentMock.mockResolvedValue({
        ...roleAssessmentDetail(""),
        roleAssessment: { ...ACTIVE_ROLE_ASSESSMENT, exercises: [exercise] },
      });

      const detail = await toolNamed(CopilotToolName.GetRoleAssessment).execute(
        { roleAssessmentId: "role_assessment_1" },
        CONTEXT,
      );

      expect(detail).toMatchObject({
        exercises: [toCandidateSimulationExercise(exercise)],
      });
      for (const key of ["persona", "hiddenFacts", "resolution", "mustDos"]) {
        expect(JSON.stringify(detail)).not.toContain(`"${key}"`);
      }
    });

    test("clips a long body and says so", async () => {
      const longBody = "b".repeat(COPILOT_BRIEF_BODY_MAX_CHARS + 1);
      loadRoleAssessmentMock.mockResolvedValue(roleAssessmentDetail(longBody));

      const detail = await toolNamed(CopilotToolName.GetRoleAssessment).execute(
        { roleAssessmentId: "role_assessment_1" },
        CONTEXT,
      );

      expect(detail).toMatchObject({
        body: longBody.slice(0, COPILOT_BRIEF_BODY_MAX_CHARS),
        bodyTruncated: true,
      });
    });

    test("a body of exactly the limit is not truncated", async () => {
      loadRoleAssessmentMock.mockResolvedValue(
        roleAssessmentDetail("b".repeat(COPILOT_BRIEF_BODY_MAX_CHARS)),
      );

      const detail = await toolNamed(CopilotToolName.GetRoleAssessment).execute(
        { roleAssessmentId: "role_assessment_1" },
        CONTEXT,
      );

      expect(detail).toMatchObject({ bodyTruncated: false });
    });
  });

  describe("list_candidates", () => {
    const ALL_FILTERS_OFF = {
      query: null,
      roleId: null,
      roleCandidateStatus: null,
      cursor: null,
      limit: null,
    };

    test("projects each candidate with their role candidates and latest assessment", async () => {
      listWorkspaceCandidatesMock.mockResolvedValue([
        workspaceCandidate(PRIYA, {
          roleCandidates: [PRIYA_ROLE_CANDIDATE],
          latestAssessment: assessmentSummary({ id: "asm_1" }),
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
            roleCandidates: [
              {
                roleCandidateId: "role_candidate_1",
                roleId: "role_1",
                roleName: "Backend Engineer",
                status: RoleCandidateStatus.Active,
                latestAssessmentStatus: AssessmentStatus.InProgress,
                updatedAt: "2026-09-25T10:00:00.000Z",
              },
            ],
            latestAssessment: {
              assessmentId: "asm_1",
              roleCandidateId: "role_candidate_1",
              title: "Payments service",
              status: AssessmentStatus.InProgress,
              dueAt: "2026-10-01T17:00:00.000Z",
              isOverdue: false,
              submittedAt: null,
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
      const byHeadline = await toolNamed(
        CopilotToolName.ListCandidates,
      ).execute({ ...ALL_FILTERS_OFF, query: "backend" }, CONTEXT);

      expect(byName).toMatchObject({
        candidates: [{ candidateProfileId: "prof_2" }],
        totalCount: 1,
      });
      expect(byHeadline).toMatchObject({
        candidates: [{ candidateProfileId: "prof_1" }],
        totalCount: 1,
      });
    });

    test("filters by role and by role candidate status", async () => {
      listWorkspaceCandidatesMock.mockResolvedValue([
        workspaceCandidate(PRIYA, { roleCandidates: [PRIYA_ROLE_CANDIDATE] }),
        workspaceCandidate(SAM, { roleCandidates: [SAM_ROLE_CANDIDATE] }),
      ]);

      const byRole = await toolNamed(CopilotToolName.ListCandidates).execute(
        { ...ALL_FILTERS_OFF, roleId: "role_2" },
        CONTEXT,
      );
      const byStatus = await toolNamed(CopilotToolName.ListCandidates).execute(
        { ...ALL_FILTERS_OFF, roleCandidateStatus: RoleCandidateStatus.Active },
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

      const first = await tool.execute(
        { ...ALL_FILTERS_OFF, limit: 2 },
        CONTEXT,
      );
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
      roleCandidates: [
        {
          ...PRIYA_ROLE_CANDIDATE,
          ownerName: "Alex Recruiter",
          noteCount: 2,
          latestNote: {
            body: LONG_NOTE,
            createdAt: new Date("2026-09-23T08:00:00.000Z"),
          },
        },
      ],
      assessments: [assessmentSummary({ id: "asm_1" })],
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
        database: DATABASE,
      });
      expect(detail).toMatchObject({
        candidateProfileId: "prof_1",
        githubLogin: "priya-codes",
        roleCandidates: [
          {
            roleCandidateId: "role_candidate_1",
            ownerName: "Alex Recruiter",
            noteCount: 2,
            latestNote: {
              createdAt: "2026-09-23T08:00:00.000Z",
              body: LONG_NOTE.slice(
                0,
                COPILOT_ROLE_CANDIDATE_NOTE_SNIPPET_MAX_CHARS,
              ),
            },
          },
        ],
        assessments: [{ assessmentId: "asm_1" }],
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
      loadCandidatePersonMock.mockRejectedValue(
        new Error("Candidate not found"),
      );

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
          skills: [
            { name: "Go" } as ResumeSkill,
            { name: "SQL" } as ResumeSkill,
          ],
          links: [
            { label: "GitHub", url: "https://github.com/priya" } as ResumeLink,
          ],
        }),
      );

      const resume = await toolNamed(
        CopilotToolName.GetCandidateResume,
      ).execute({ candidateProfileId: "prof_1" }, CONTEXT);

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
      const longDescription = "d".repeat(
        COPILOT_RESUME_DESCRIPTION_MAX_CHARS + 1,
      );
      loadCandidateResumeMock.mockResolvedValue(
        resumeWith({
          experiences: [experience("Staff engineer", longDescription)],
        }),
      );

      const resume = await toolNamed(
        CopilotToolName.GetCandidateResume,
      ).execute({ candidateProfileId: "prof_1" }, CONTEXT);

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

      const resume = await toolNamed(
        CopilotToolName.GetCandidateResume,
      ).execute({ candidateProfileId: "prof_1" }, CONTEXT);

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
      roleAssessmentId: null,
      updatedWithinDays: null,
      limit: null,
    };

    test("passes the filters through, turning days into an instant", async () => {
      await toolNamed(CopilotToolName.ListAssessments).execute(
        {
          status: AssessmentStatus.Submitted,
          roleAssessmentId: "role_assessment_1",
          updatedWithinDays: 7,
          limit: null,
        },
        CONTEXT,
      );

      expect(listOrganizationAssessmentsMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        status: AssessmentStatus.Submitted,
        roleAssessmentId: "role_assessment_1",
        updatedSince: new Date("2026-09-19T12:00:00.000Z"),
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
        roleAssessmentId: undefined,
        updatedSince: undefined,
        database: DATABASE,
      });
    });

    test("projects the first page of assessments", async () => {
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
      const list = await toolNamed(CopilotToolName.ListAssessments).execute(
        { ...ALL_FILTERS_OFF, limit: 2 },
        CONTEXT,
      );

      expect(list).toEqual({
        assessments: [
          {
            assessmentId: "asm_1",
            roleCandidateId: "role_candidate_1",
            candidateName: "Priya Shah",
            title: "Payments service",
            status: AssessmentStatus.Submitted,
            kind: AssessmentKind.Code,
            environment: AssessmentEnvironment.OwnHarness,
            dueAt: "2026-10-01T17:00:00.000Z",
            isOverdue: false,
            submittedAt: submittedAt.toISOString(),
            updatedAt: CREATED_AT.toISOString(),
          },
          expect.objectContaining({ assessmentId: "asm_2" }),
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
        database: DATABASE,
      });
      expect(result).toBe(comparison);
    });
  });
});
