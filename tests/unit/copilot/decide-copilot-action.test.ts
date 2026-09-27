import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  CopilotActionDecision,
  CopilotActionKind,
  CopilotActionStatus,
} from "@/lib/enums/copilot";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { LeadSource, LeadStatus } from "@/lib/enums/leads";
import { OrganizationRole } from "@/lib/enums/organizations";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import {
  CopilotActionNotFoundError,
  CopilotActionStaleError,
  CopilotReadOnlyError,
} from "@/lib/errors/copilot";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { LeadNotFoundError } from "@/lib/errors/leads";
import {
  RoleAssessmentNotFoundError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import type {
  CopilotActionInput,
  CopilotActionPreview,
  CopilotActionView,
  RoleAssessmentSettings,
} from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  assessmentBrief,
  copilotAction,
  copilotThread,
  lead,
  member,
  role,
  roleAssessment,
} from "@/server/db/schema";
import type {
  Assessment,
  AssessmentBrief,
  CopilotAction,
  Lead,
  Role,
  RoleAssessment,
} from "@/server/db/types";
import { decideCopilotAction } from "@/server/services/copilot/decide-copilot-action";
import {
  fakeCopilotDatabase,
  renderCondition,
  type FakeCopilotDatabase,
} from "./_fake-copilot-database";

const {
  setLeadStatusMock,
  addLeadNoteMock,
  createRoleMock,
  createLeadMock,
  issueAssessmentMock,
  updateRoleMock,
  cancelAssessmentMock,
  completeAssessmentMock,
  createBriefMock,
  updateBriefMock,
  setBriefStatusMock,
  addRoleAssessmentMock,
  removeRoleAssessmentMock,
  updateRoleAssessmentMock,
} = vi.hoisted(() => ({
  setLeadStatusMock: vi.fn(),
  addLeadNoteMock: vi.fn(),
  createRoleMock: vi.fn(),
  createLeadMock: vi.fn(),
  issueAssessmentMock: vi.fn(),
  updateRoleMock: vi.fn(),
  cancelAssessmentMock: vi.fn(),
  completeAssessmentMock: vi.fn(),
  createBriefMock: vi.fn(),
  updateBriefMock: vi.fn(),
  setBriefStatusMock: vi.fn(),
  addRoleAssessmentMock: vi.fn(),
  removeRoleAssessmentMock: vi.fn(),
  updateRoleAssessmentMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/leads/set-lead-status", () => ({
  setLeadStatus: setLeadStatusMock,
}));
vi.mock("@/server/services/leads/add-lead-note", () => ({
  addLeadNote: addLeadNoteMock,
}));
vi.mock("@/server/services/roles/create-role", () => ({
  createRole: createRoleMock,
}));
vi.mock("@/server/services/leads/create-lead", () => ({
  createLead: createLeadMock,
}));
vi.mock("@/server/services/assessments/issue-assessment", () => ({
  issueAssessment: issueAssessmentMock,
}));
vi.mock("@/server/services/roles/update-role", () => ({
  updateRole: updateRoleMock,
}));
vi.mock("@/server/services/assessments/cancel-assessment", () => ({
  cancelAssessment: cancelAssessmentMock,
}));
vi.mock("@/server/services/assessments/complete-assessment", () => ({
  completeAssessment: completeAssessmentMock,
}));
vi.mock("@/server/services/assessment-briefs/create-brief", () => ({
  createBrief: createBriefMock,
}));
vi.mock("@/server/services/assessment-briefs/update-brief", () => ({
  updateBrief: updateBriefMock,
}));
vi.mock("@/server/services/assessment-briefs/set-brief-status", () => ({
  setBriefStatus: setBriefStatusMock,
}));
vi.mock("@/server/services/roles/add-role-assessment", () => ({
  addRoleAssessment: addRoleAssessmentMock,
}));
vi.mock("@/server/services/roles/remove-role-assessment", () => ({
  removeRoleAssessment: removeRoleAssessmentMock,
}));
vi.mock("@/server/services/roles/update-role-assessment", () => ({
  updateRoleAssessment: updateRoleAssessmentMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadRow = Pick<Lead, "id" | "organizationId" | "roleId" | "status">;

type RoleRow = Pick<
  Role,
  "id" | "organizationId" | "name" | "description" | "category" | "status"
>;

type AssessmentRow = Pick<
  Assessment,
  "id" | "organizationId" | "leadId" | "status"
>;

type BriefRow = Pick<
  AssessmentBrief,
  | "id"
  | "organizationId"
  | "title"
  | "status"
  | "body"
  | "stackTags"
  | "templateRepositoryFullName"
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

// A role assessment is read joined to its brief.
type HostedRoleAssessmentRow = {
  row: RoleAssessmentRow;
  brief: BriefRow;
};

// What the database answers for one decision; the claim and any later update
// answer from `updateResults` in call order.
type DecisionScenario = {
  deciderRole?: OrganizationRole;
  threadAuthorId?: string;
  storedActions?: CopilotAction[];
  leads?: LeadRow[];
  roles?: RoleRow[];
  assessments?: AssessmentRow[];
  briefs?: BriefRow[];
  roleAssessments?: HostedRoleAssessmentRow[];
  updateResults: unknown[][];
};

// `outer` is what the caller passes in; the executor must be handed the
// transaction instead, which the fake answers with `fake.database`.
type StagedDecision = {
  fake: FakeCopilotDatabase;
  outer: DbOrTransaction;
};

type DecideInput = {
  staged: StagedDecision;
  decision: CopilotActionDecision;
  timeZone?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const THREAD_ID = "thread_1";
const ACTION_ID = "act_1";
const ACTOR_ID = "usr_recruiter";
const OTHER_USER_ID = "usr_other";
const LEAD_ID = "lead_1";
const ROLE_ID = "role_1";
const ASSESSMENT_ID = "asmt_1";

const NOW = new Date("2026-09-26T12:00:00.000Z");
const PROPOSED_AT = new Date("2026-09-26T11:00:00.000Z");
const EXPIRES_AT = new Date("2026-09-27T11:00:00.000Z");

const REJECT_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.SetLeadStatus,
  leadId: LEAD_ID,
  status: LeadStatus.Rejected,
};

const REJECT_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.SetLeadStatus,
  candidateName: "Priya Shah",
  roleName: "Backend Engineer",
  fromStatus: LeadStatus.Active,
  toStatus: LeadStatus.Rejected,
};

const ACTIVE_LEAD: LeadRow = {
  id: LEAD_ID,
  organizationId: ORGANIZATION_ID,
  roleId: ROLE_ID,
  status: LeadStatus.Active,
};

const DESIGNER_ROLE: RoleRow = {
  id: ROLE_ID,
  organizationId: ORGANIZATION_ID,
  name: "Designer",
  description: "Owns the design system",
  category: RoleCategory.Design,
  status: RoleStatus.Open,
};

const CLOSE_ROLE_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.UpdateRole,
  roleId: ROLE_ID,
  status: RoleStatus.Closed,
};

const CLOSE_ROLE_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.UpdateRole,
  roleName: "Designer",
  name: null,
  description: null,
  category: null,
  status: { from: RoleStatus.Open, to: RoleStatus.Closed },
};

const IN_PROGRESS_ASSESSMENT: AssessmentRow = {
  id: ASSESSMENT_ID,
  organizationId: ORGANIZATION_ID,
  leadId: LEAD_ID,
  status: AssessmentStatus.InProgress,
};

const CANCEL_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.CancelAssessment,
  assessmentId: ASSESSMENT_ID,
};

const CANCEL_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.CancelAssessment,
  candidateName: "Priya Shah",
  roleName: "Backend Engineer",
  briefTitle: "Rate limiter",
  fromStatus: AssessmentStatus.InProgress,
  freezesRepository: true,
};

const BRIEF_ID = "brief_1";

const PAYMENTS_BRIEF: BriefRow = {
  id: BRIEF_ID,
  organizationId: ORGANIZATION_ID,
  title: "Payments service",
  status: AssessmentBriefStatus.Draft,
  body: "Build a ledger.",
  stackTags: ["Go"],
  templateRepositoryFullName: "acme/payments-template",
};

const PUBLISH_BRIEF_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.SetBriefStatus,
  briefId: BRIEF_ID,
  status: AssessmentBriefStatus.Active,
};

const PUBLISH_BRIEF_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.SetBriefStatus,
  briefTitle: "Payments service",
  from: AssessmentBriefStatus.Draft,
  to: AssessmentBriefStatus.Active,
};

const ROLE_ASSESSMENT_ID = "role_assessment_1";

const HOSTED_SETTINGS: RoleAssessmentSettings = {
  format: AssessmentFormat.TakeHome,
  expectedHours: 4,
  deadlineDays: 5,
  timeLimitMinutes: null,
  startWindowHours: null,
  environment: AssessmentEnvironment.Workbench,
  enabledEvals: [AssessmentEval.CodeQuality, AssessmentEval.AiCollaboration],
};

const NEXT_SETTINGS: RoleAssessmentSettings = {
  ...HOSTED_SETTINGS,
  deadlineDays: 10,
};

const HOSTED_ROLE_ASSESSMENT: HostedRoleAssessmentRow = {
  row: {
    id: ROLE_ASSESSMENT_ID,
    organizationId: ORGANIZATION_ID,
    roleId: ROLE_ID,
    briefId: BRIEF_ID,
    ...HOSTED_SETTINGS,
    archivedAt: null,
  },
  brief: PAYMENTS_BRIEF,
};

const CREATE_BRIEF_SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  expectedHours: 3,
  deadlineDays: 7,
};

const CREATE_BRIEF_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.CreateBrief,
  title: "Rate limiter",
  body: "Build a rate limiter.",
  stackTags: ["Go"],
  role: { roleId: ROLE_ID, settings: CREATE_BRIEF_SETTINGS },
  activate: false,
};

const CREATE_BRIEF_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.CreateBrief,
  title: "Rate limiter",
  body: "Build a rate limiter.",
  stackTags: ["Go"],
  role: { roleName: "Designer", settings: CREATE_BRIEF_SETTINGS },
  activate: false,
};

const EDIT_BRIEF_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.UpdateBrief,
  briefId: BRIEF_ID,
  body: "Build a ledger with refunds.",
};

const EDIT_BRIEF_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.UpdateBrief,
  briefTitle: "Payments service",
  version: 2,
  bumpsVersion: true,
  title: null,
  body: { from: "Build a ledger.", to: "Build a ledger with refunds." },
  stackTags: null,
  templateRepository: null,
};

const ADD_ROLE_ASSESSMENT_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.AddRoleAssessment,
  roleId: ROLE_ID,
  briefId: BRIEF_ID,
  settings: HOSTED_SETTINGS,
};

const ADD_ROLE_ASSESSMENT_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.AddRoleAssessment,
  roleName: "Designer",
  briefTitle: "Payments service",
  briefStatus: AssessmentBriefStatus.Active,
  settings: HOSTED_SETTINGS,
};

const REMOVE_ROLE_ASSESSMENT_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.RemoveRoleAssessment,
  roleId: ROLE_ID,
  briefId: BRIEF_ID,
};

const REMOVE_ROLE_ASSESSMENT_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.RemoveRoleAssessment,
  roleName: "Designer",
  briefTitle: "Payments service",
  sentCount: 2,
};

const UPDATE_ROLE_ASSESSMENT_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.UpdateRoleAssessment,
  roleAssessmentId: ROLE_ASSESSMENT_ID,
  settings: NEXT_SETTINGS,
};

const UPDATE_ROLE_ASSESSMENT_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.UpdateRoleAssessment,
  roleName: "Designer",
  briefTitle: "Payments service",
  settings: { from: HOSTED_SETTINGS, to: NEXT_SETTINGS },
};

const COMPLETE_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.CompleteAssessment,
  assessmentId: ASSESSMENT_ID,
};

const COMPLETE_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.CompleteAssessment,
  candidateName: "Priya Shah",
  roleName: "Backend Engineer",
  briefTitle: "Rate limiter",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function actionRow(overrides: Partial<CopilotAction> = {}): CopilotAction {
  return {
    id: ACTION_ID,
    organizationId: ORGANIZATION_ID,
    threadId: THREAD_ID,
    messageId: "msg_tool_1",
    callId: "call_1",
    kind: CopilotActionKind.SetLeadStatus,
    status: CopilotActionStatus.Pending,
    input: REJECT_INPUT,
    preview: REJECT_PREVIEW,
    outcome: null,
    errorCode: null,
    errorMessage: null,
    proposedByUserId: ACTOR_ID,
    decidedByUserId: null,
    proposedAt: PROPOSED_AT,
    expiresAt: EXPIRES_AT,
    decidedAt: null,
    ...overrides,
  };
}

function claimedRow(overrides: Partial<CopilotAction> = {}): CopilotAction {
  return actionRow({
    status: CopilotActionStatus.Confirmed,
    decidedByUserId: ACTOR_ID,
    decidedAt: NOW,
    ...overrides,
  });
}

function toView(row: CopilotAction): CopilotActionView {
  return {
    id: row.id,
    callId: row.callId,
    status: row.status as CopilotActionStatus,
    preview: row.preview,
    outcome: row.outcome,
    errorMessage: row.errorMessage,
    proposedAt: row.proposedAt,
    expiresAt: row.expiresAt,
    decidedAt: row.decidedAt,
  };
}

function stageDecision({
  deciderRole = OrganizationRole.Member,
  threadAuthorId = ACTOR_ID,
  storedActions = [],
  leads = [ACTIVE_LEAD],
  roles = [],
  assessments = [],
  briefs = [],
  roleAssessments = [],
  updateResults,
}: DecisionScenario): StagedDecision {
  const fake = fakeCopilotDatabase({
    rowsByTable: new Map<unknown, unknown[]>([
      [
        member,
        [{ organizationId: ORGANIZATION_ID, userId: ACTOR_ID, role: deciderRole }],
      ],
      [copilotThread, [{ createdByUserId: threadAuthorId }]],
      [copilotAction, storedActions],
      [lead, leads],
      [role, roles],
      [assessment, assessments],
      [assessmentBrief, briefs],
      [roleAssessment, roleAssessments],
    ]),
    updateResults,
  });
  // Inherits the fake's builders, so writes are still recorded, but is a different
  // object from the handle the fake passes into a transaction.
  const outer: DbOrTransaction = Object.create(fake.database);
  return { fake, outer };
}

function decide({
  staged,
  decision,
  timeZone = "Europe/London",
}: DecideInput): Promise<CopilotActionView> {
  return decideCopilotAction({
    organizationId: ORGANIZATION_ID,
    threadId: THREAD_ID,
    actorUserId: ACTOR_ID,
    actionId: ACTION_ID,
    decision,
    timeZone,
    database: staged.outer,
  });
}

function expectNoExecutorRan(): void {
  for (const executor of [
    setLeadStatusMock,
    addLeadNoteMock,
    createRoleMock,
    createLeadMock,
    issueAssessmentMock,
    updateRoleMock,
    cancelAssessmentMock,
    completeAssessmentMock,
    createBriefMock,
    updateBriefMock,
    setBriefStatusMock,
    addRoleAssessmentMock,
    removeRoleAssessmentMock,
    updateRoleAssessmentMock,
  ]) {
    expect(executor).not.toHaveBeenCalled();
  }
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("decideCopilotAction", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    setLeadStatusMock.mockReset().mockResolvedValue(undefined);
    addLeadNoteMock.mockReset().mockResolvedValue({ id: "note_1" });
    createRoleMock.mockReset().mockResolvedValue({ id: "role_new" });
    createLeadMock.mockReset().mockResolvedValue({ leadId: "lead_new" });
    issueAssessmentMock.mockReset();
    updateRoleMock.mockReset().mockResolvedValue(undefined);
    cancelAssessmentMock.mockReset().mockResolvedValue(undefined);
    completeAssessmentMock.mockReset().mockResolvedValue(undefined);
    createBriefMock.mockReset().mockResolvedValue({ id: "brief_new" });
    updateBriefMock.mockReset().mockResolvedValue({ brief: { version: 3 } });
    setBriefStatusMock
      .mockReset()
      .mockResolvedValue({ status: AssessmentBriefStatus.Active });
    addRoleAssessmentMock.mockReset().mockResolvedValue(undefined);
    removeRoleAssessmentMock.mockReset().mockResolvedValue({ isArchived: true });
    updateRoleAssessmentMock.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("confirm", () => {
    test("claims the action, sets the status as the decider inside the transaction and stores the outcome", async () => {
      const settled = claimedRow({
        outcome: { kind: CopilotActionKind.SetLeadStatus, leadId: LEAD_ID },
      });
      const staged = stageDecision({
        updateResults: [[claimedRow()], [settled]],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(setLeadStatusMock).toHaveBeenCalledTimes(1);
      expect(setLeadStatusMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        leadId: LEAD_ID,
        status: LeadStatus.Rejected,
        database: staged.fake.database,
      });
      expect(setLeadStatusMock.mock.calls[0]?.[0].database).not.toBe(staged.outer);

      const [claim, settle] = staged.fake.updates;
      expect(staged.fake.updates).toHaveLength(2);
      expect(claim?.table).toBe(copilotAction);
      expect(claim?.set).toEqual({
        status: CopilotActionStatus.Confirmed,
        decidedByUserId: ACTOR_ID,
        decidedAt: NOW,
      });
      expect(settle?.set).toEqual({
        outcome: { kind: CopilotActionKind.SetLeadStatus, leadId: LEAD_ID },
      });
      expect(renderCondition(settle?.where).params).toEqual([ACTION_ID]);
      expect(staged.fake.transactions).toBe(1);
      expect(staged.fake.failedTransactions).toBe(0);
      expect(view).toEqual(toView(settled));
    });

    test("claims only a pending, unexpired action of this thread and workspace", async () => {
      const staged = stageDecision({ updateResults: [[claimedRow()], []] });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      const claim = renderCondition(staged.fake.updates[0]?.where);
      expect(claim.sql).toContain('"copilot_action"."expires_at" >');
      expect(claim.params).toEqual([
        ACTION_ID,
        THREAD_ID,
        ORGANIZATION_ID,
        CopilotActionStatus.Pending,
        NOW.toISOString(),
      ]);
    });

    test("sets a lead's status and returns the outcome when the settle returns no row", async () => {
      const input: CopilotActionInput = {
        kind: CopilotActionKind.SetLeadStatus,
        leadId: LEAD_ID,
        status: LeadStatus.Hired,
      };
      const claimed = claimedRow({
        kind: CopilotActionKind.SetLeadStatus,
        input,
        preview: {
          kind: CopilotActionKind.SetLeadStatus,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          fromStatus: LeadStatus.Active,
          toStatus: LeadStatus.Hired,
        },
      });
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(setLeadStatusMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        leadId: LEAD_ID,
        status: LeadStatus.Hired,
        database: staged.fake.database,
      });
      expect(view).toEqual(
        toView({
          ...claimed,
          outcome: { kind: CopilotActionKind.SetLeadStatus, leadId: LEAD_ID },
        }),
      );
    });

    test("writes a note in the decider's name and records the note id", async () => {
      const claimed = claimedRow({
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
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(addLeadNoteMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        leadId: LEAD_ID,
        body: "Strong systems answers",
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.AddLeadNote,
        leadId: LEAD_ID,
        noteId: "note_1",
      });
    });

    test("creates a role and records its id", async () => {
      const claimed = claimedRow({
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
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(createRoleMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        name: "Platform Engineer",
        description: null,
        category: RoleCategory.Engineering,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.CreateRole,
        roleId: "role_new",
      });
    });

    test("shortlists a candidate as a copilot-sourced lead", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.ShortlistCandidate,
        input: {
          kind: CopilotActionKind.ShortlistCandidate,
          roleId: "role_1",
          candidateProfileId: "prof_1",
        },
        preview: {
          kind: CopilotActionKind.ShortlistCandidate,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          otherLeads: [],
        },
      });
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(createLeadMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleId: "role_1",
        candidateProfileId: "prof_1",
        source: LeadSource.Copilot,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.ShortlistCandidate,
        leadId: "lead_new",
      });
    });
  });

  describe("issue_assessment deadlines", () => {
    // New York leaves daylight saving on 1 November, so a week from 30 October
    // lands an hour later in UTC than naive 24-hour days would.
    const BEFORE_DST_END = new Date("2026-10-30T16:00:00.000Z");

    function issueRow(dueInDays: number | null): CopilotAction {
      return claimedRow({
        kind: CopilotActionKind.IssueAssessment,
        decidedAt: BEFORE_DST_END,
        input: {
          kind: CopilotActionKind.IssueAssessment,
          leadId: LEAD_ID,
          briefId: "brief_1",
          expiresInDays: 7,
          dueInDays,
        },
        preview: {
          kind: CopilotActionKind.IssueAssessment,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          briefTitle: "Payments service",
          expectedHours: 4,
          expiresInDays: 7,
          dueInDays,
          briefDeadlineDays: 5,
          briefTimeLimitMinutes: null,
        },
      });
    }

    test("counts days from the confirm in the decider's time zone", async () => {
      vi.setSystemTime(BEFORE_DST_END);
      issueAssessmentMock.mockResolvedValue({
        id: "asm_1",
        invitationExpiresAt: new Date("2026-11-06T17:00:00.000Z"),
        dueAt: new Date("2026-11-09T17:00:00.000Z"),
      });
      const staged = stageDecision({ updateResults: [[issueRow(10)], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
        timeZone: "America/New_York",
      });

      expect(issueAssessmentMock).toHaveBeenCalledTimes(1);
      const call = issueAssessmentMock.mock.calls[0]?.[0];
      expect(call).toMatchObject({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        leadId: LEAD_ID,
        briefId: "brief_1",
        timeZone: "America/New_York",
        database: staged.fake.database,
      });
      expect(call.invitationExpiresAt.getTime()).toBe(
        Date.parse("2026-11-06T17:00:00.000Z"),
      );
      expect(call.dueAt.getTime()).toBe(Date.parse("2026-11-09T17:00:00.000Z"));
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.IssueAssessment,
        assessmentId: "asm_1",
        invitationExpiresAt: "2026-11-06T17:00:00.000Z",
        dueAt: "2026-11-09T17:00:00.000Z",
        timeZone: "America/New_York",
      });
    });

    test("leaves the due date to acceptance and falls back to the proposed expiry", async () => {
      vi.setSystemTime(BEFORE_DST_END);
      issueAssessmentMock.mockResolvedValue({
        id: "asm_1",
        invitationExpiresAt: null,
        dueAt: null,
      });
      const staged = stageDecision({ updateResults: [[issueRow(null)], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
        timeZone: "America/New_York",
      });

      expect(issueAssessmentMock.mock.calls[0]?.[0].dueAt).toBeNull();
      const outcome = view.outcome;
      if (outcome?.kind !== CopilotActionKind.IssueAssessment) {
        throw new Error("expected an issue_assessment outcome");
      }
      expect(outcome).toMatchObject({
        assessmentId: "asm_1",
        dueAt: null,
        timeZone: "America/New_York",
      });
      expect(Date.parse(outcome.invitationExpiresAt)).toBe(
        Date.parse("2026-11-06T17:00:00.000Z"),
      );
    });
  });

  describe("claim lost", () => {
    test("a second decision is a no-op that returns the action as it stands", async () => {
      const alreadyConfirmed = claimedRow({
        outcome: { kind: CopilotActionKind.SetLeadStatus, leadId: LEAD_ID },
      });
      const staged = stageDecision({
        storedActions: [alreadyConfirmed],
        updateResults: [[]],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expectNoExecutorRan();
      expect(staged.fake.updates).toHaveLength(1);
      const reread = staged.fake.queries.find(
        (query) => query.from === copilotAction,
      );
      expect(renderCondition(reread?.where).params).toEqual([
        ACTION_ID,
        THREAD_ID,
        ORGANIZATION_ID,
      ]);
      expect(view).toEqual(toView(alreadyConfirmed));
    });

    test("an expired action cannot be confirmed and stays as stored", async () => {
      const expired = actionRow({
        expiresAt: new Date("2026-09-26T11:30:00.000Z"),
      });
      const staged = stageDecision({
        storedActions: [expired],
        updateResults: [[]],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expectNoExecutorRan();
      expect(staged.fake.updates).toHaveLength(1);
      expect(view).toEqual(toView(expired));
    });

    test("an action that is not on this thread is not found", async () => {
      const staged = stageDecision({ storedActions: [], updateResults: [[]] });

      await expect(
        decide({ staged, decision: CopilotActionDecision.Confirm }),
      ).rejects.toThrow(CopilotActionNotFoundError);
      expect(staged.fake.updates).toHaveLength(1);
    });
  });

  describe("dismiss", () => {
    test("marks the action dismissed and runs nothing", async () => {
      const dismissed = actionRow({
        status: CopilotActionStatus.Dismissed,
        decidedByUserId: ACTOR_ID,
        decidedAt: NOW,
      });
      const staged = stageDecision({ updateResults: [[dismissed]] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Dismiss,
      });

      expectNoExecutorRan();
      expect(staged.fake.updates).toHaveLength(1);
      expect(staged.fake.updates[0]?.set).toEqual({
        status: CopilotActionStatus.Dismissed,
        decidedByUserId: ACTOR_ID,
        decidedAt: NOW,
      });
      expect(view).toEqual(toView(dismissed));
    });
  });

  describe("failure", () => {
    test("a domain refusal rolls the change back and marks the action failed", async () => {
      setLeadStatusMock.mockRejectedValue(new LeadNotFoundError());
      const error = new LeadNotFoundError();
      const failed = actionRow({
        status: CopilotActionStatus.Failed,
        errorCode: error.code,
        errorMessage: error.message,
        decidedByUserId: ACTOR_ID,
        decidedAt: NOW,
      });
      const staged = stageDecision({
        updateResults: [[claimedRow()], [failed]],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(staged.fake.failedTransactions).toBe(1);
      expect(staged.fake.updates).toHaveLength(2);
      const failure = staged.fake.updates[1];
      expect(failure?.set).toEqual({
        status: CopilotActionStatus.Failed,
        errorCode: error.code,
        errorMessage: error.message,
        decidedByUserId: ACTOR_ID,
        decidedAt: NOW,
      });
      // The claim rolled back, so the failure is written against the still-pending row.
      expect(renderCondition(failure?.where).params).toEqual([
        ACTION_ID,
        THREAD_ID,
        ORGANIZATION_ID,
        CopilotActionStatus.Pending,
      ]);
      expect(view).toEqual(toView(failed));
      expect(view.status).toBe(CopilotActionStatus.Failed);
    });

    test("a failure that loses the race returns the action as it stands", async () => {
      setLeadStatusMock.mockRejectedValue(new LeadNotFoundError());
      const dismissedMeanwhile = actionRow({
        status: CopilotActionStatus.Dismissed,
        decidedByUserId: OTHER_USER_ID,
        decidedAt: NOW,
      });
      const staged = stageDecision({
        storedActions: [dismissedMeanwhile],
        updateResults: [[claimedRow()], []],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(view).toEqual(toView(dismissedMeanwhile));
    });

    test("an unexpected error is rethrown and the action is not marked failed", async () => {
      setLeadStatusMock.mockRejectedValue(new Error("connection reset"));
      const staged = stageDecision({ updateResults: [[claimedRow()]] });

      await expect(
        decide({ staged, decision: CopilotActionDecision.Confirm }),
      ).rejects.toThrow("connection reset");
      expect(staged.fake.failedTransactions).toBe(1);
      expect(staged.fake.updates).toHaveLength(1);
    });

    test("a lead whose status changed since the proposal fails the action as stale", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.SetLeadStatus,
        input: {
          kind: CopilotActionKind.SetLeadStatus,
          leadId: LEAD_ID,
          status: LeadStatus.Hired,
        },
        preview: {
          kind: CopilotActionKind.SetLeadStatus,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          fromStatus: LeadStatus.Active,
          toStatus: LeadStatus.Hired,
        },
      });
      const staged = stageDecision({
        leads: [{ ...ACTIVE_LEAD, status: LeadStatus.Rejected }],
        updateResults: [[claimed]],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(setLeadStatusMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
        errorMessage: "Priya Shah is now rejected",
      });
    });

    test("a lead that is gone fails the action as not found", async () => {
      const staged = stageDecision({ leads: [], updateResults: [[claimedRow()]] });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(setLeadStatusMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new LeadNotFoundError().code,
      });
    });
  });

  describe("role and assessment actions", () => {
    test("closes a role, keeping the fields the edit leaves alone as they stand", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.UpdateRole,
        input: CLOSE_ROLE_INPUT,
        preview: CLOSE_ROLE_PREVIEW,
      });
      const staged = stageDecision({
        roles: [{ ...DESIGNER_ROLE, name: "Product Designer" }],
        updateResults: [[claimed], []],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(updateRoleMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleId: ROLE_ID,
        name: "Product Designer",
        description: "Owns the design system",
        category: RoleCategory.Design,
        status: RoleStatus.Closed,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.UpdateRole,
        roleId: ROLE_ID,
      });
    });

    test("a role edit that clears the description passes null through", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.UpdateRole,
        input: {
          kind: CopilotActionKind.UpdateRole,
          roleId: ROLE_ID,
          description: null,
        },
        preview: {
          kind: CopilotActionKind.UpdateRole,
          roleName: "Designer",
          name: null,
          description: { from: "Owns the design system", to: null },
          category: null,
          status: null,
        },
      });
      const staged = stageDecision({
        roles: [DESIGNER_ROLE],
        updateResults: [[claimed], []],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleMock.mock.calls[0]?.[0]).toMatchObject({
        name: "Designer",
        description: null,
        status: RoleStatus.Open,
      });
    });

    test("cancels an assessment as the decider", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.CancelAssessment,
        input: CANCEL_INPUT,
        preview: CANCEL_PREVIEW,
      });
      const staged = stageDecision({
        assessments: [IN_PROGRESS_ASSESSMENT],
        updateResults: [[claimed], []],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(cancelAssessmentMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        assessmentId: ASSESSMENT_ID,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.CancelAssessment,
        assessmentId: ASSESSMENT_ID,
      });
    });

    test("completes a submitted assessment and records both ids", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.CompleteAssessment,
        input: COMPLETE_INPUT,
        preview: COMPLETE_PREVIEW,
      });
      const staged = stageDecision({
        assessments: [
          { ...IN_PROGRESS_ASSESSMENT, status: AssessmentStatus.Submitted },
        ],
        updateResults: [[claimed], []],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(completeAssessmentMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        assessmentId: ASSESSMENT_ID,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.CompleteAssessment,
        assessmentId: ASSESSMENT_ID,
        leadId: LEAD_ID,
      });
    });

    test("a role whose edited field changed since the proposal fails the action as stale", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.UpdateRole,
        input: CLOSE_ROLE_INPUT,
        preview: CLOSE_ROLE_PREVIEW,
      });
      const staged = stageDecision({
        roles: [{ ...DESIGNER_ROLE, status: RoleStatus.Closed }],
        updateResults: [[claimed]],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
        errorMessage: "Designer has been edited since this was proposed",
      });
    });

    test("a role that is gone fails the action as not found", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.UpdateRole,
        input: CLOSE_ROLE_INPUT,
        preview: CLOSE_ROLE_PREVIEW,
      });
      const staged = stageDecision({ updateResults: [[claimed]] });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new RoleNotFoundError().code,
      });
    });

    test("a cancel whose assessment moved on since the proposal fails as stale", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.CancelAssessment,
        input: CANCEL_INPUT,
        preview: CANCEL_PREVIEW,
      });
      const staged = stageDecision({
        assessments: [
          { ...IN_PROGRESS_ASSESSMENT, status: AssessmentStatus.Submitted },
        ],
        updateResults: [[claimed]],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(cancelAssessmentMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
        errorMessage: "Priya Shah's assessment is now submitted",
      });
    });

    test("a completion of an assessment that is no longer submitted fails as stale", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.CompleteAssessment,
        input: COMPLETE_INPUT,
        preview: COMPLETE_PREVIEW,
      });
      const staged = stageDecision({
        assessments: [
          { ...IN_PROGRESS_ASSESSMENT, status: AssessmentStatus.Completed },
        ],
        updateResults: [[claimed]],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(completeAssessmentMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
        errorMessage: "Priya Shah's assessment is now completed",
      });
    });

    test("an assessment that is gone fails the action as not found", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.CancelAssessment,
        input: CANCEL_INPUT,
        preview: CANCEL_PREVIEW,
      });
      const staged = stageDecision({ updateResults: [[claimed]] });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(cancelAssessmentMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new AssessmentNotFoundError().code,
      });
    });
  });

  describe("brief actions", () => {
    test("writes a brief into the empty draft the service creates, leaving it a draft", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.CreateBrief,
        input: CREATE_BRIEF_INPUT,
        preview: CREATE_BRIEF_PREVIEW,
      });
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(createBriefMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        title: "Rate limiter",
        role: { roleId: ROLE_ID, settings: CREATE_BRIEF_SETTINGS },
        database: staged.fake.database,
      });
      expect(updateBriefMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        briefId: "brief_new",
        title: "Rate limiter",
        body: "Build a rate limiter.",
        stackTags: ["Go"],
        templateRepositoryFullName: null,
        database: staged.fake.database,
      });
      expect(setBriefStatusMock).not.toHaveBeenCalled();
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.CreateBrief,
        briefId: "brief_new",
        status: AssessmentBriefStatus.Draft,
        roleId: ROLE_ID,
      });
    });

    test("activates the brief after its body is written when the card says so", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.CreateBrief,
        input: { ...CREATE_BRIEF_INPUT, activate: true },
        preview: { ...CREATE_BRIEF_PREVIEW, activate: true },
      });
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(setBriefStatusMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        briefId: "brief_new",
        status: AssessmentBriefStatus.Active,
        database: staged.fake.database,
      });
      expect(updateBriefMock.mock.invocationCallOrder[0]).toBeLessThan(
        setBriefStatusMock.mock.invocationCallOrder[0] ?? 0,
      );
      expect(view.outcome).toMatchObject({
        status: AssessmentBriefStatus.Active,
      });
    });

    test("edits a brief onto the live row, keeping what the card leaves alone", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.UpdateBrief,
        input: EDIT_BRIEF_INPUT,
        preview: EDIT_BRIEF_PREVIEW,
      });
      const staged = stageDecision({
        briefs: [{ ...PAYMENTS_BRIEF, title: "Payments API" }],
        updateResults: [[claimed], []],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(updateBriefMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        briefId: BRIEF_ID,
        title: "Payments API",
        body: "Build a ledger with refunds.",
        stackTags: ["Go"],
        templateRepositoryFullName: "acme/payments-template",
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.UpdateBrief,
        briefId: BRIEF_ID,
        version: 3,
      });
    });

    test("a brief whose edited field changed since the proposal fails the action as stale", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.UpdateBrief,
        input: EDIT_BRIEF_INPUT,
        preview: EDIT_BRIEF_PREVIEW,
      });
      const staged = stageDecision({
        briefs: [{ ...PAYMENTS_BRIEF, body: "Build a ledger in Rust." }],
        updateResults: [[claimed]],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateBriefMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
        errorMessage: "Payments service has been edited since this was proposed",
      });
    });

    test("an edit to the template repository carries the new one through", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.UpdateBrief,
        input: {
          kind: CopilotActionKind.UpdateBrief,
          briefId: BRIEF_ID,
          templateRepositoryFullName: null,
        },
        preview: {
          ...EDIT_BRIEF_PREVIEW,
          body: null,
          templateRepository: { from: "acme/payments-template", to: null },
        },
      });
      const staged = stageDecision({
        briefs: [PAYMENTS_BRIEF],
        updateResults: [[claimed], []],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateBriefMock).toHaveBeenCalledWith(
        expect.objectContaining({ templateRepositoryFullName: null }),
      );
    });

    test("publishes a brief through the status service", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.SetBriefStatus,
        input: PUBLISH_BRIEF_INPUT,
        preview: PUBLISH_BRIEF_PREVIEW,
      });
      const staged = stageDecision({
        briefs: [PAYMENTS_BRIEF],
        updateResults: [[claimed], []],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(setBriefStatusMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        briefId: BRIEF_ID,
        status: AssessmentBriefStatus.Active,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.SetBriefStatus,
        briefId: BRIEF_ID,
        status: AssessmentBriefStatus.Active,
      });
    });

    test("a brief whose status changed since the proposal fails the action as stale", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.SetBriefStatus,
        input: PUBLISH_BRIEF_INPUT,
        preview: PUBLISH_BRIEF_PREVIEW,
      });
      const staged = stageDecision({
        briefs: [{ ...PAYMENTS_BRIEF, status: AssessmentBriefStatus.Archived }],
        updateResults: [[claimed]],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(setBriefStatusMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorMessage: "Payments service is now archived",
      });
    });

    test("creating a brief with no role passes no role and records none", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.CreateBrief,
        input: { ...CREATE_BRIEF_INPUT, role: null },
        preview: { ...CREATE_BRIEF_PREVIEW, role: null },
      });
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(createBriefMock).toHaveBeenCalledWith(
        expect.objectContaining({ role: undefined }),
      );
      expect(view.outcome).toMatchObject({ roleId: null });
    });
  });

  describe("role assessment actions", () => {
    test("adds a role assessment with the card's settings as the decider", async () => {
      const staged = stageDecision({
        updateResults: [
          [
            claimedRow({
              kind: CopilotActionKind.AddRoleAssessment,
              input: ADD_ROLE_ASSESSMENT_INPUT,
              preview: ADD_ROLE_ASSESSMENT_PREVIEW,
            }),
          ],
          [],
        ],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(addRoleAssessmentMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleId: ROLE_ID,
        briefId: BRIEF_ID,
        settings: HOSTED_SETTINGS,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.AddRoleAssessment,
        roleId: ROLE_ID,
        briefId: BRIEF_ID,
      });
    });

    test.each([true, false])(
      "removing a role assessment records whether it was archived (%s)",
      async (isArchived) => {
        removeRoleAssessmentMock.mockResolvedValue({ isArchived });
        const staged = stageDecision({
          updateResults: [
            [
              claimedRow({
                kind: CopilotActionKind.RemoveRoleAssessment,
                input: REMOVE_ROLE_ASSESSMENT_INPUT,
                preview: REMOVE_ROLE_ASSESSMENT_PREVIEW,
              }),
            ],
            [],
          ],
        });

        const view = await decide({
          staged,
          decision: CopilotActionDecision.Confirm,
        });

        expect(removeRoleAssessmentMock).toHaveBeenCalledWith({
          organizationId: ORGANIZATION_ID,
          actorUserId: ACTOR_ID,
          roleId: ROLE_ID,
          briefId: BRIEF_ID,
          database: staged.fake.database,
        });
        expect(view.outcome).toEqual({
          kind: CopilotActionKind.RemoveRoleAssessment,
          roleId: ROLE_ID,
          briefId: BRIEF_ID,
          isArchived,
        });
      },
    );

    test("updates a role assessment to the card's settings and records its role and brief", async () => {
      const staged = stageDecision({
        roleAssessments: [HOSTED_ROLE_ASSESSMENT],
        updateResults: [
          [
            claimedRow({
              kind: CopilotActionKind.UpdateRoleAssessment,
              input: UPDATE_ROLE_ASSESSMENT_INPUT,
              preview: UPDATE_ROLE_ASSESSMENT_PREVIEW,
            }),
          ],
          [],
        ],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(updateRoleAssessmentMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        settings: NEXT_SETTINGS,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleId: ROLE_ID,
        briefId: BRIEF_ID,
      });
    });

    test("reads the role assessment scoped to the workspace and not archived", async () => {
      const staged = stageDecision({
        roleAssessments: [HOSTED_ROLE_ASSESSMENT],
        updateResults: [
          [
            claimedRow({
              kind: CopilotActionKind.UpdateRoleAssessment,
              input: UPDATE_ROLE_ASSESSMENT_INPUT,
              preview: UPDATE_ROLE_ASSESSMENT_PREVIEW,
            }),
          ],
          [],
        ],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      const read = staged.fake.queries.find(
        (query) => query.from === roleAssessment,
      );
      const condition = renderCondition(read?.where);
      expect(condition.params).toEqual([ROLE_ASSESSMENT_ID, ORGANIZATION_ID]);
      expect(condition.sql).toContain("is null");
    });

    test("a role assessment whose settings changed since the proposal fails the action as stale", async () => {
      const staged = stageDecision({
        roleAssessments: [
          {
            ...HOSTED_ROLE_ASSESSMENT,
            row: {
              ...HOSTED_ROLE_ASSESSMENT.row,
              enabledEvals: [AssessmentEval.CodeQuality],
            },
          },
        ],
        updateResults: [
          [
            claimedRow({
              kind: CopilotActionKind.UpdateRoleAssessment,
              input: UPDATE_ROLE_ASSESSMENT_INPUT,
              preview: UPDATE_ROLE_ASSESSMENT_PREVIEW,
            }),
          ],
        ],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleAssessmentMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
        errorMessage:
          "Payments service on Designer has been changed since this was proposed",
      });
    });

    test("a role assessment that is gone fails the action as not found", async () => {
      const staged = stageDecision({
        updateResults: [
          [
            claimedRow({
              kind: CopilotActionKind.UpdateRoleAssessment,
              input: UPDATE_ROLE_ASSESSMENT_INPUT,
              preview: UPDATE_ROLE_ASSESSMENT_PREVIEW,
            }),
          ],
        ],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleAssessmentMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new RoleAssessmentNotFoundError().code,
      });
    });
  });

  describe("access", () => {
    test.each([CopilotActionDecision.Confirm, CopilotActionDecision.Dismiss])(
      "a manager reading another member's thread cannot %s",
      async (decision) => {
        const staged = stageDecision({
          deciderRole: OrganizationRole.Admin,
          threadAuthorId: OTHER_USER_ID,
          updateResults: [],
        });

        await expect(decide({ staged, decision })).rejects.toThrow(
          CopilotReadOnlyError,
        );
        expect(staged.fake.transactions).toBe(0);
        expect(staged.fake.updates).toEqual([]);
        expectNoExecutorRan();
      },
    );
  });
});
