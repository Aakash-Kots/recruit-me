import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { RankingWeightPreset } from "@/lib/enums/ranking";
import {
  CopilotActionDecision,
  CopilotActionKind,
  CopilotActionStatus,
} from "@/lib/enums/copilot";
import {
  RoleAssessmentCreateIntent,
  RoleAssessmentStatus,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
  CodeTaskType,
} from "@/lib/enums/assessments";
import {
  RoleCandidateSource,
  RoleCandidateStatus,
} from "@/lib/enums/role-candidates";
import { OrganizationRole } from "@/lib/enums/organizations";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import {
  CopilotActionNotFoundError,
  CopilotActionStaleError,
  CopilotReadOnlyError,
} from "@/lib/errors/copilot";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { RoleCandidateNotFoundError } from "@/lib/errors/role-candidates";
import {
  RoleAssessmentNotFoundError,
  RoleNotFoundError,
} from "@/lib/errors/roles";
import type {
  CodeTaskReference,
  CopilotActionInput,
  CopilotActionPreview,
  CopilotActionView,
  RoleAssessmentSettings,
} from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import {
  assessment,
  copilotAction,
  copilotThread,
  roleCandidate,
  member,
  role,
  roleAssessment,
} from "@/server/db/schema";
import type {
  Assessment,
  CopilotAction,
  RoleCandidate,
  Role,
  RoleAssessment,
} from "@/server/db/types";
import { decideCopilotAction } from "@/server/services/copilot/decide-copilot-action";
import { toRoleAssessmentColumns } from "@/server/services/roles/helpers";
import {
  fakeCopilotDatabase,
  renderCondition,
  type FakeCopilotDatabase,
} from "./_fake-copilot-database";

const {
  setRoleCandidateStatusMock,
  addRoleCandidateNoteMock,
  createRoleMock,
  createRoleCandidateMock,
  issueAssessmentMock,
  updateRoleMock,
  cancelAssessmentMock,
  completeAssessmentMock,
  addRoleAssessmentMock,
  updateRoleAssessmentContentMock,
  removeRoleAssessmentMock,
  updateRoleAssessmentMock,
  setRoleAssessmentStatusMock,
} = vi.hoisted(() => ({
  setRoleCandidateStatusMock: vi.fn(),
  addRoleCandidateNoteMock: vi.fn(),
  createRoleMock: vi.fn(),
  createRoleCandidateMock: vi.fn(),
  issueAssessmentMock: vi.fn(),
  updateRoleMock: vi.fn(),
  cancelAssessmentMock: vi.fn(),
  completeAssessmentMock: vi.fn(),
  addRoleAssessmentMock: vi.fn(),
  updateRoleAssessmentContentMock: vi.fn(),
  removeRoleAssessmentMock: vi.fn(),
  updateRoleAssessmentMock: vi.fn(),
  setRoleAssessmentStatusMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/role-candidates/set-role-candidate-status", () => ({
  setRoleCandidateStatus: setRoleCandidateStatusMock,
}));
vi.mock("@/server/services/role-candidates/add-role-candidate-note", () => ({
  addRoleCandidateNote: addRoleCandidateNoteMock,
}));
vi.mock("@/server/services/roles/create-role", () => ({
  createRole: createRoleMock,
}));
vi.mock("@/server/services/role-candidates/create-role-candidate", () => ({
  createRoleCandidate: createRoleCandidateMock,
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
vi.mock("@/server/services/roles/add-role-assessment", () => ({
  addRoleAssessment: addRoleAssessmentMock,
}));
vi.mock("@/server/services/roles/update-role-assessment-content", () => ({
  updateRoleAssessmentContent: updateRoleAssessmentContentMock,
}));
vi.mock("@/server/services/roles/remove-role-assessment", () => ({
  removeRoleAssessment: removeRoleAssessmentMock,
}));
vi.mock("@/server/services/roles/update-role-assessment", () => ({
  updateRoleAssessment: updateRoleAssessmentMock,
}));
vi.mock("@/server/services/roles/set-role-assessment-status", () => ({
  setRoleAssessmentStatus: setRoleAssessmentStatusMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidateRow = Pick<
  RoleCandidate,
  "id" | "organizationId" | "roleId" | "status"
>;

type RoleRow = Pick<
  Role,
  "id" | "organizationId" | "name" | "description" | "category" | "status"
>;

type AssessmentRow = Pick<
  Assessment,
  "id" | "organizationId" | "roleCandidateId" | "status"
>;

// What the database answers for one decision; the claim and any later update
// answer from `updateResults` in call order.
type DecisionScenario = {
  deciderRole?: OrganizationRole;
  threadAuthorId?: string;
  storedActions?: CopilotAction[];
  roleCandidates?: RoleCandidateRow[];
  roles?: RoleRow[];
  assessments?: AssessmentRow[];
  roleAssessments?: RoleAssessment[];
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
const ROLE_CANDIDATE_ID = "role_candidate_1";
const ROLE_ID = "role_1";
const ASSESSMENT_ID = "asmt_1";
const ROLE_ASSESSMENT_ID = "role_assessment_1";

const NOW = new Date("2026-09-26T12:00:00.000Z");
const PROPOSED_AT = new Date("2026-09-26T11:00:00.000Z");
const EXPIRES_AT = new Date("2026-09-27T11:00:00.000Z");

const REJECT_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.SetRoleCandidateStatus,
  roleCandidateId: ROLE_CANDIDATE_ID,
  status: RoleCandidateStatus.Rejected,
};

const REJECT_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.SetRoleCandidateStatus,
  candidateName: "Priya Shah",
  roleName: "Backend Engineer",
  fromStatus: RoleCandidateStatus.Active,
  toStatus: RoleCandidateStatus.Rejected,
};

const ACTIVE_ROLE_CANDIDATE: RoleCandidateRow = {
  id: ROLE_CANDIDATE_ID,
  organizationId: ORGANIZATION_ID,
  roleId: ROLE_ID,
  status: RoleCandidateStatus.Active,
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
  roleCandidateId: ROLE_CANDIDATE_ID,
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
  assessmentTitle: "Rate limiter",
  fromStatus: AssessmentStatus.InProgress,
  freezesRepository: true,
};

const HOSTED_SETTINGS: RoleAssessmentSettings = {
  kind: AssessmentKind.Code,
  codeTaskType: null,
  format: AssessmentFormat.TakeHome,
  expectedHours: 4,
  deadlineDays: 5,
  timeLimitMinutes: null,
  startWindowHours: null,
  environment: AssessmentEnvironment.OwnHarness,
  enabledEvals: [AssessmentEval.Code, AssessmentEval.Steering],
  aiKeyProviders: [],
  aiBudgetUsd: null,
  followUp: ROLE_ASSESSMENT_DEFAULT_SETTINGS.followUp,
  rankingWeightPreset: RankingWeightPreset.Balanced,
};

const NEXT_SETTINGS: RoleAssessmentSettings = {
  ...HOSTED_SETTINGS,
  deadlineDays: 10,
};

const HOSTED_ROLE_ASSESSMENT: RoleAssessment = {
  id: ROLE_ASSESSMENT_ID,
  organizationId: ORGANIZATION_ID,
  roleId: ROLE_ID,
  title: "Payments service",
  body: "Build a ledger.",
  stackTags: ["Go"],
  templateRepositoryFullName: "acme/payments-template",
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
  createdAt: PROPOSED_AT,
  updatedAt: PROPOSED_AT,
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

const ADD_SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  expectedHours: 3,
  deadlineDays: 7,
};

const ADD_ROLE_ASSESSMENT_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.AddRoleAssessment,
  roleId: ROLE_ID,
  title: "Rate limiter",
  body: "Build a rate limiter.",
  stackTags: ["Go"],
  templateRepositoryFullName: null,
  settings: ADD_SETTINGS,
  successCriteria: [],
  codeTaskReference: null,
  activate: false,
};

const ADD_ROLE_ASSESSMENT_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.AddRoleAssessment,
  roleName: "Designer",
  title: "Rate limiter",
  body: "Build a rate limiter.",
  stackTags: ["Go"],
  templateRepositoryFullName: null,
  settings: ADD_SETTINGS,
  successCriteria: [],
  codeTaskReference: null,
  activate: false,
};

const EDIT_BODY_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.UpdateRoleAssessment,
  roleAssessmentId: ROLE_ASSESSMENT_ID,
  body: "Build a ledger with refunds.",
};

const EDIT_BODY_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.UpdateRoleAssessment,
  roleName: "Designer",
  assessmentTitle: "Payments service",
  version: 2,
  bumpsVersion: true,
  title: null,
  body: { from: "Build a ledger.", to: "Build a ledger with refunds." },
  stackTags: null,
  templateRepository: null,
  successCriteria: null,
  codeTaskReference: null,
  settings: null,
};

const UPDATE_SETTINGS_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.UpdateRoleAssessment,
  roleAssessmentId: ROLE_ASSESSMENT_ID,
  settings: NEXT_SETTINGS,
};

const UPDATE_SETTINGS_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.UpdateRoleAssessment,
  roleName: "Designer",
  assessmentTitle: "Payments service",
  version: 2,
  bumpsVersion: false,
  title: null,
  body: null,
  stackTags: null,
  templateRepository: null,
  successCriteria: null,
  codeTaskReference: null,
  settings: { from: HOSTED_SETTINGS, to: NEXT_SETTINGS },
};

const PUBLISH_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.SetRoleAssessmentStatus,
  roleAssessmentId: ROLE_ASSESSMENT_ID,
  status: RoleAssessmentStatus.Active,
};

const PUBLISH_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.SetRoleAssessmentStatus,
  roleName: "Designer",
  assessmentTitle: "Payments service",
  from: RoleAssessmentStatus.Draft,
  to: RoleAssessmentStatus.Active,
};

const REMOVE_ROLE_ASSESSMENT_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.RemoveRoleAssessment,
  roleAssessmentId: ROLE_ASSESSMENT_ID,
};

const REMOVE_ROLE_ASSESSMENT_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.RemoveRoleAssessment,
  roleName: "Designer",
  assessmentTitle: "Payments service",
  sentCount: 2,
};

const COMPLETE_INPUT: CopilotActionInput = {
  kind: CopilotActionKind.CompleteAssessment,
  assessmentId: ASSESSMENT_ID,
};

const COMPLETE_PREVIEW: CopilotActionPreview = {
  kind: CopilotActionKind.CompleteAssessment,
  candidateName: "Priya Shah",
  roleName: "Backend Engineer",
  assessmentTitle: "Rate limiter",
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
    kind: CopilotActionKind.SetRoleCandidateStatus,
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
  roleCandidates = [ACTIVE_ROLE_CANDIDATE],
  roles = [],
  assessments = [],
  roleAssessments = [],
  updateResults,
}: DecisionScenario): StagedDecision {
  const fake = fakeCopilotDatabase({
    rowsByTable: new Map<unknown, unknown[]>([
      [
        member,
        [
          {
            organizationId: ORGANIZATION_ID,
            userId: ACTOR_ID,
            role: deciderRole,
          },
        ],
      ],
      [copilotThread, [{ createdByUserId: threadAuthorId }]],
      [copilotAction, storedActions],
      [roleCandidate, roleCandidates],
      [role, roles],
      [assessment, assessments],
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
    setRoleCandidateStatusMock,
    addRoleCandidateNoteMock,
    createRoleMock,
    createRoleCandidateMock,
    issueAssessmentMock,
    updateRoleMock,
    cancelAssessmentMock,
    completeAssessmentMock,
    addRoleAssessmentMock,
    updateRoleAssessmentContentMock,
    removeRoleAssessmentMock,
    updateRoleAssessmentMock,
    setRoleAssessmentStatusMock,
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
    setRoleCandidateStatusMock.mockReset().mockResolvedValue(undefined);
    addRoleCandidateNoteMock.mockReset().mockResolvedValue({ id: "note_1" });
    createRoleMock.mockReset().mockResolvedValue({ id: "role_new" });
    createRoleCandidateMock
      .mockReset()
      .mockResolvedValue({ roleCandidateId: "role_candidate_new" });
    issueAssessmentMock.mockReset();
    updateRoleMock.mockReset().mockResolvedValue(undefined);
    cancelAssessmentMock.mockReset().mockResolvedValue(undefined);
    completeAssessmentMock.mockReset().mockResolvedValue(undefined);
    addRoleAssessmentMock.mockReset().mockResolvedValue({
      id: "role_assessment_new",
      status: RoleAssessmentStatus.Draft,
    });
    updateRoleAssessmentContentMock.mockReset().mockResolvedValue({
      roleAssessment: { status: RoleAssessmentStatus.Draft, version: 3 },
    });
    removeRoleAssessmentMock
      .mockReset()
      .mockResolvedValue({ isArchived: true });
    updateRoleAssessmentMock.mockReset().mockResolvedValue({ version: 2 });
    setRoleAssessmentStatusMock
      .mockReset()
      .mockResolvedValue({ status: RoleAssessmentStatus.Active });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("confirm", () => {
    test("claims the action, sets the status as the decider inside the transaction and stores the outcome", async () => {
      const settled = claimedRow({
        outcome: {
          kind: CopilotActionKind.SetRoleCandidateStatus,
          roleCandidateId: ROLE_CANDIDATE_ID,
        },
      });
      const staged = stageDecision({
        updateResults: [[claimedRow()], [settled]],
      });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(setRoleCandidateStatusMock).toHaveBeenCalledTimes(1);
      expect(setRoleCandidateStatusMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleCandidateId: ROLE_CANDIDATE_ID,
        status: RoleCandidateStatus.Rejected,
        database: staged.fake.database,
      });
      expect(setRoleCandidateStatusMock.mock.calls[0]?.[0].database).not.toBe(
        staged.outer,
      );

      const [claim, settle] = staged.fake.updates;
      expect(staged.fake.updates).toHaveLength(2);
      expect(claim?.table).toBe(copilotAction);
      expect(claim?.set).toEqual({
        status: CopilotActionStatus.Confirmed,
        decidedByUserId: ACTOR_ID,
        decidedAt: NOW,
      });
      expect(settle?.set).toEqual({
        outcome: {
          kind: CopilotActionKind.SetRoleCandidateStatus,
          roleCandidateId: ROLE_CANDIDATE_ID,
        },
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

    test("sets a role candidate's status and returns the outcome when the settle returns no row", async () => {
      const input: CopilotActionInput = {
        kind: CopilotActionKind.SetRoleCandidateStatus,
        roleCandidateId: ROLE_CANDIDATE_ID,
        status: RoleCandidateStatus.Hired,
      };
      const claimed = claimedRow({
        kind: CopilotActionKind.SetRoleCandidateStatus,
        input,
        preview: {
          kind: CopilotActionKind.SetRoleCandidateStatus,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          fromStatus: RoleCandidateStatus.Active,
          toStatus: RoleCandidateStatus.Hired,
        },
      });
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(setRoleCandidateStatusMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleCandidateId: ROLE_CANDIDATE_ID,
        status: RoleCandidateStatus.Hired,
        database: staged.fake.database,
      });
      expect(view).toEqual(
        toView({
          ...claimed,
          outcome: {
            kind: CopilotActionKind.SetRoleCandidateStatus,
            roleCandidateId: ROLE_CANDIDATE_ID,
          },
        }),
      );
    });

    test("writes a note in the decider's name and records the note id", async () => {
      const claimed = claimedRow({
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
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(addRoleCandidateNoteMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleCandidateId: ROLE_CANDIDATE_ID,
        body: "Strong systems answers",
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.AddRoleCandidateNote,
        roleCandidateId: ROLE_CANDIDATE_ID,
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

    test("shortlists a candidate as a copilot-sourced role candidate", async () => {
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
          otherRoleCandidates: [],
        },
      });
      const staged = stageDecision({ updateResults: [[claimed], []] });

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(createRoleCandidateMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleId: "role_1",
        candidateProfileId: "prof_1",
        source: RoleCandidateSource.Copilot,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.ShortlistCandidate,
        roleCandidateId: "role_candidate_new",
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
          roleCandidateId: ROLE_CANDIDATE_ID,
          roleAssessmentId: ROLE_ASSESSMENT_ID,
          expiresInDays: 7,
          dueInDays,
        },
        preview: {
          kind: CopilotActionKind.IssueAssessment,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          assessmentTitle: "Payments service",
          expectedHours: 4,
          expiresInDays: 7,
          dueInDays,
          deadlineDays: 5,
          timeLimitMinutes: null,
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
        roleCandidateId: ROLE_CANDIDATE_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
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
        outcome: {
          kind: CopilotActionKind.SetRoleCandidateStatus,
          roleCandidateId: ROLE_CANDIDATE_ID,
        },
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
      setRoleCandidateStatusMock.mockRejectedValue(
        new RoleCandidateNotFoundError(),
      );
      const error = new RoleCandidateNotFoundError();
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
      setRoleCandidateStatusMock.mockRejectedValue(
        new RoleCandidateNotFoundError(),
      );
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
      setRoleCandidateStatusMock.mockRejectedValue(
        new Error("connection reset"),
      );
      const staged = stageDecision({ updateResults: [[claimedRow()]] });

      await expect(
        decide({ staged, decision: CopilotActionDecision.Confirm }),
      ).rejects.toThrow("connection reset");
      expect(staged.fake.failedTransactions).toBe(1);
      expect(staged.fake.updates).toHaveLength(1);
    });

    test("a role candidate whose status changed since the proposal fails the action as stale", async () => {
      const claimed = claimedRow({
        kind: CopilotActionKind.SetRoleCandidateStatus,
        input: {
          kind: CopilotActionKind.SetRoleCandidateStatus,
          roleCandidateId: ROLE_CANDIDATE_ID,
          status: RoleCandidateStatus.Hired,
        },
        preview: {
          kind: CopilotActionKind.SetRoleCandidateStatus,
          candidateName: "Priya Shah",
          roleName: "Backend Engineer",
          fromStatus: RoleCandidateStatus.Active,
          toStatus: RoleCandidateStatus.Hired,
        },
      });
      const staged = stageDecision({
        roleCandidates: [
          { ...ACTIVE_ROLE_CANDIDATE, status: RoleCandidateStatus.Rejected },
        ],
        updateResults: [[claimed]],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(setRoleCandidateStatusMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
        errorMessage: "Priya Shah is now rejected",
      });
    });

    test("a role candidate that is gone fails the action as not found", async () => {
      const staged = stageDecision({
        roleCandidates: [],
        updateResults: [[claimedRow()]],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(setRoleCandidateStatusMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new RoleCandidateNotFoundError().code,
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
        roleCandidateId: ROLE_CANDIDATE_ID,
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

  describe("role assessment actions", () => {
    function confirmOn(
      input: CopilotActionInput,
      preview: CopilotActionPreview,
      roleAssessments: RoleAssessment[] = [HOSTED_ROLE_ASSESSMENT],
    ): StagedDecision {
      return stageDecision({
        roleAssessments,
        updateResults: [[claimedRow({ kind: input.kind, input, preview })], []],
      });
    }

    test("adds the assessment with its content as a draft", async () => {
      const staged = confirmOn(
        ADD_ROLE_ASSESSMENT_INPUT,
        ADD_ROLE_ASSESSMENT_PREVIEW,
      );

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(addRoleAssessmentMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleId: ROLE_ID,
        title: "Rate limiter",
        settings: ADD_SETTINGS,
        exercises: null,
        body: "Build a rate limiter.",
        stackTags: ["Go"],
        templateRepositoryFullName: null,
        successCriteria: [],
        codeTaskReference: null,
        intent: RoleAssessmentCreateIntent.SaveDraft,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.AddRoleAssessment,
        roleId: ROLE_ID,
        roleAssessmentId: "role_assessment_new",
        status: RoleAssessmentStatus.Draft,
      });
    });

    test("publishes it as it is added when the card activates it", async () => {
      addRoleAssessmentMock.mockResolvedValue({
        id: "role_assessment_new",
        status: RoleAssessmentStatus.Active,
      });
      const staged = confirmOn(
        { ...ADD_ROLE_ASSESSMENT_INPUT, activate: true },
        { ...ADD_ROLE_ASSESSMENT_PREVIEW, activate: true },
      );

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(addRoleAssessmentMock).toHaveBeenCalledWith(
        expect.objectContaining({
          body: "Build a rate limiter.",
          intent: RoleAssessmentCreateIntent.Publish,
        }),
      );
      expect(view.outcome).toMatchObject({
        status: RoleAssessmentStatus.Active,
      });
    });

    test("adds a bug fix with its starting repository and grader reference", async () => {
      const settings = { ...ADD_SETTINGS, codeTaskType: CodeTaskType.BugFix };
      const typed = {
        templateRepositoryFullName: "acme/payments-starter",
        settings,
        codeTaskReference: BUG_FIX_REFERENCE,
      };
      const staged = confirmOn(
        { ...ADD_ROLE_ASSESSMENT_INPUT, ...typed },
        { ...ADD_ROLE_ASSESSMENT_PREVIEW, ...typed },
      );

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(addRoleAssessmentMock).toHaveBeenCalledWith(
        expect.objectContaining(typed),
      );
    });

    test("edits the content onto the live row, keeping what the card leaves alone", async () => {
      const staged = confirmOn(EDIT_BODY_INPUT, EDIT_BODY_PREVIEW, [
        { ...HOSTED_ROLE_ASSESSMENT, title: "Payments API" },
      ]);

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(updateRoleAssessmentContentMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        title: "Payments API",
        body: "Build a ledger with refunds.",
        stackTags: ["Go"],
        templateRepositoryFullName: "acme/payments-template",
        database: staged.fake.database,
      });
      expect(updateRoleAssessmentMock).not.toHaveBeenCalled();
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleId: ROLE_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        version: 3,
      });
    });

    test("an edit that clears the template repository passes null through", async () => {
      const staged = confirmOn(
        {
          kind: CopilotActionKind.UpdateRoleAssessment,
          roleAssessmentId: ROLE_ASSESSMENT_ID,
          templateRepositoryFullName: null,
        },
        {
          ...EDIT_BODY_PREVIEW,
          body: null,
          templateRepository: { from: "acme/payments-template", to: null },
        },
      );

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleAssessmentContentMock).toHaveBeenCalledWith(
        expect.objectContaining({
          body: "Build a ledger.",
          templateRepositoryFullName: null,
        }),
      );
    });

    test("a criteria-only edit saves through the content service", async () => {
      const successCriteria = [
        {
          text: "Refunds never exceed the charge.",
          priority: SuccessCriterionPriority.Must,
        },
      ];
      const staged = confirmOn(
        {
          kind: CopilotActionKind.UpdateRoleAssessment,
          roleAssessmentId: ROLE_ASSESSMENT_ID,
          successCriteria,
        },
        {
          ...EDIT_BODY_PREVIEW,
          body: null,
          successCriteria: { from: [], to: successCriteria },
        },
      );

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleAssessmentContentMock).toHaveBeenCalledWith(
        expect.objectContaining({ body: "Build a ledger.", successCriteria }),
      );
      expect(updateRoleAssessmentMock).not.toHaveBeenCalled();
    });

    test("a criteria edit whose criteria changed since the proposal fails as stale", async () => {
      const successCriteria = [
        {
          text: "Refunds never exceed the charge.",
          priority: SuccessCriterionPriority.Must,
        },
      ];
      const staged = stageDecision({
        roleAssessments: [
          {
            ...HOSTED_ROLE_ASSESSMENT,
            successCriteria: [
              {
                text: "Logs every refund.",
                priority: SuccessCriterionPriority.Nice,
              },
            ],
          },
        ],
        updateResults: [
          [
            claimedRow({
              kind: CopilotActionKind.UpdateRoleAssessment,
              input: {
                kind: CopilotActionKind.UpdateRoleAssessment,
                roleAssessmentId: ROLE_ASSESSMENT_ID,
                successCriteria,
              },
              preview: {
                ...EDIT_BODY_PREVIEW,
                body: null,
                successCriteria: { from: [], to: successCriteria },
              },
            }),
          ],
        ],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleAssessmentContentMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
      });
    });

    test("a reference edit saves through the content service", async () => {
      const staged = confirmOn(
        {
          kind: CopilotActionKind.UpdateRoleAssessment,
          roleAssessmentId: ROLE_ASSESSMENT_ID,
          codeTaskReference: BUG_FIX_REFERENCE,
        },
        {
          ...EDIT_BODY_PREVIEW,
          body: null,
          codeTaskReference: { from: null, to: BUG_FIX_REFERENCE },
        },
      );

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleAssessmentContentMock).toHaveBeenCalledWith(
        expect.objectContaining({ codeTaskReference: BUG_FIX_REFERENCE }),
      );
    });

    test("a reference edit whose reference changed since the proposal fails as stale", async () => {
      const staged = stageDecision({
        roleAssessments: [
          { ...HOSTED_ROLE_ASSESSMENT, codeTaskReference: BUG_FIX_REFERENCE },
        ],
        updateResults: [
          [
            claimedRow({
              kind: CopilotActionKind.UpdateRoleAssessment,
              input: {
                kind: CopilotActionKind.UpdateRoleAssessment,
                roleAssessmentId: ROLE_ASSESSMENT_ID,
                codeTaskReference: BUG_FIX_REFERENCE,
              },
              preview: {
                ...EDIT_BODY_PREVIEW,
                body: null,
                codeTaskReference: { from: null, to: BUG_FIX_REFERENCE },
              },
            }),
          ],
        ],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleAssessmentContentMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorCode: new CopilotActionStaleError("").code,
      });
    });

    test("updates the settings alone through the settings service", async () => {
      const staged = confirmOn(UPDATE_SETTINGS_INPUT, UPDATE_SETTINGS_PREVIEW);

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
      expect(updateRoleAssessmentContentMock).not.toHaveBeenCalled();
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.UpdateRoleAssessment,
        roleId: ROLE_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        version: 2,
      });
    });

    test("a content and settings edit writes both and records the settled version", async () => {
      updateRoleAssessmentMock.mockResolvedValue({ version: 3 });
      const staged = confirmOn(
        { ...UPDATE_SETTINGS_INPUT, body: "Build a ledger with refunds." },
        {
          ...UPDATE_SETTINGS_PREVIEW,
          bumpsVersion: true,
          body: { from: "Build a ledger.", to: "Build a ledger with refunds." },
        },
      );

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(updateRoleAssessmentContentMock).toHaveBeenCalledTimes(1);
      expect(updateRoleAssessmentMock).toHaveBeenCalledTimes(1);
      expect(
        updateRoleAssessmentContentMock.mock.invocationCallOrder[0],
      ).toBeLessThan(updateRoleAssessmentMock.mock.invocationCallOrder[0] ?? 0);
      expect(view.outcome).toMatchObject({ version: 3 });
    });

    test("new follow-up questions ride along with a content edit so the version bumps once", async () => {
      const questions = [
        { prompt: "Walk us through your ledger.", suggestedMinutes: 5 },
      ];
      const settings: RoleAssessmentSettings = {
        ...HOSTED_SETTINGS,
        followUp: { enabled: true, windowHours: 72, questions },
      };
      const staged = confirmOn(
        {
          ...UPDATE_SETTINGS_INPUT,
          settings,
          body: "Build a ledger with refunds.",
        },
        {
          ...UPDATE_SETTINGS_PREVIEW,
          bumpsVersion: true,
          body: { from: "Build a ledger.", to: "Build a ledger with refunds." },
          settings: { from: HOSTED_SETTINGS, to: settings },
        },
      );

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(updateRoleAssessmentContentMock).toHaveBeenCalledWith(
        expect.objectContaining({ followUpQuestions: questions }),
      );
      expect(updateRoleAssessmentMock).toHaveBeenCalledWith(
        expect.objectContaining({ settings }),
      );
    });

    test("reads the role assessment scoped to the workspace", async () => {
      const staged = confirmOn(UPDATE_SETTINGS_INPUT, UPDATE_SETTINGS_PREVIEW);

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      const read = staged.fake.queries.find(
        (query) => query.from === roleAssessment,
      );
      expect(renderCondition(read?.where).params).toEqual([
        ROLE_ASSESSMENT_ID,
        ORGANIZATION_ID,
      ]);
    });

    test.each<[string, Partial<RoleAssessment>]>([
      ["edited body", { body: "Build a ledger in Rust." }],
      ["settings", { enabledEvals: [AssessmentEval.Code] }],
      [
        "follow-up questions",
        {
          followUpQuestions: [{ prompt: "Why a ledger?", suggestedMinutes: 3 }],
        },
      ],
      ["status", { status: RoleAssessmentStatus.Archived }],
    ])(
      "a role assessment whose %s changed since the proposal fails the action as stale",
      async (_change, overrides) => {
        const staged = stageDecision({
          roleAssessments: [{ ...HOSTED_ROLE_ASSESSMENT, ...overrides }],
          updateResults: [
            [
              claimedRow({
                kind: CopilotActionKind.UpdateRoleAssessment,
                input: {
                  ...UPDATE_SETTINGS_INPUT,
                  body: "Build a ledger with refunds.",
                },
                preview: {
                  ...UPDATE_SETTINGS_PREVIEW,
                  body: {
                    from: "Build a ledger.",
                    to: "Build a ledger with refunds.",
                  },
                },
              }),
            ],
          ],
        });

        await decide({ staged, decision: CopilotActionDecision.Confirm });

        expect(updateRoleAssessmentContentMock).not.toHaveBeenCalled();
        expect(updateRoleAssessmentMock).not.toHaveBeenCalled();
        expect(staged.fake.updates[1]?.set).toMatchObject({
          status: CopilotActionStatus.Failed,
          errorCode: new CopilotActionStaleError("").code,
          errorMessage:
            "Payments service on Designer has been changed since this was proposed",
        });
      },
    );

    test("publishes a draft through the status service", async () => {
      const staged = confirmOn(PUBLISH_INPUT, PUBLISH_PREVIEW, [
        { ...HOSTED_ROLE_ASSESSMENT, status: RoleAssessmentStatus.Draft },
      ]);

      const view = await decide({
        staged,
        decision: CopilotActionDecision.Confirm,
      });

      expect(setRoleAssessmentStatusMock).toHaveBeenCalledWith({
        organizationId: ORGANIZATION_ID,
        actorUserId: ACTOR_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        status: RoleAssessmentStatus.Active,
        database: staged.fake.database,
      });
      expect(view.outcome).toEqual({
        kind: CopilotActionKind.SetRoleAssessmentStatus,
        roleId: ROLE_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        status: RoleAssessmentStatus.Active,
      });
    });

    test("a role assessment whose status changed since the proposal fails the action as stale", async () => {
      const staged = stageDecision({
        roleAssessments: [
          { ...HOSTED_ROLE_ASSESSMENT, status: RoleAssessmentStatus.Archived },
        ],
        updateResults: [
          [
            claimedRow({
              kind: CopilotActionKind.SetRoleAssessmentStatus,
              input: PUBLISH_INPUT,
              preview: PUBLISH_PREVIEW,
            }),
          ],
        ],
      });

      await decide({ staged, decision: CopilotActionDecision.Confirm });

      expect(setRoleAssessmentStatusMock).not.toHaveBeenCalled();
      expect(staged.fake.updates[1]?.set).toMatchObject({
        status: CopilotActionStatus.Failed,
        errorMessage: "Payments service is now archived",
      });
    });

    test.each([true, false])(
      "removing a role assessment records whether it was archived (%s)",
      async (isArchived) => {
        removeRoleAssessmentMock.mockResolvedValue({ isArchived });
        const staged = confirmOn(
          REMOVE_ROLE_ASSESSMENT_INPUT,
          REMOVE_ROLE_ASSESSMENT_PREVIEW,
        );

        const view = await decide({
          staged,
          decision: CopilotActionDecision.Confirm,
        });

        expect(removeRoleAssessmentMock).toHaveBeenCalledWith({
          organizationId: ORGANIZATION_ID,
          actorUserId: ACTOR_ID,
          roleAssessmentId: ROLE_ASSESSMENT_ID,
          database: staged.fake.database,
        });
        expect(view.outcome).toEqual({
          kind: CopilotActionKind.RemoveRoleAssessment,
          roleId: ROLE_ID,
          roleAssessmentId: ROLE_ASSESSMENT_ID,
          isArchived,
        });
      },
    );

    test.each<[string, CopilotActionInput, CopilotActionPreview]>([
      ["an update", UPDATE_SETTINGS_INPUT, UPDATE_SETTINGS_PREVIEW],
      ["a status change", PUBLISH_INPUT, PUBLISH_PREVIEW],
      [
        "a removal",
        REMOVE_ROLE_ASSESSMENT_INPUT,
        REMOVE_ROLE_ASSESSMENT_PREVIEW,
      ],
    ])(
      "%s of a role assessment that is gone fails the action as not found",
      async (_name, input, preview) => {
        const staged = stageDecision({
          updateResults: [[claimedRow({ kind: input.kind, input, preview })]],
        });

        await decide({ staged, decision: CopilotActionDecision.Confirm });

        expectNoExecutorRan();
        expect(staged.fake.updates[1]?.set).toMatchObject({
          status: CopilotActionStatus.Failed,
          errorCode: new RoleAssessmentNotFoundError().code,
        });
      },
    );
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
