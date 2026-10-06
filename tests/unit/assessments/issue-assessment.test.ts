import { addDays } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  RoleAssessmentStatus,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  CodeTaskType,
} from "@/lib/enums/assessments";
import { RoleStatus } from "@/lib/enums/roles";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import {
  AssessmentTimedDueAtNotAllowedError,
  RoleAssessmentNotActiveError,
  RoleAssessmentNotOnRoleError,
} from "@/lib/errors/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

const {
  assertOrganizationRoleMock,
  findRoleCandidateForOrganizationMock,
  findRoleForOrganizationMock,
  lockRoleAssessmentForOrganizationMock,
  readAssessmentSummariesMock,
} = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  findRoleCandidateForOrganizationMock: vi.fn(),
  findRoleForOrganizationMock: vi.fn(),
  lockRoleAssessmentForOrganizationMock: vi.fn(),
  readAssessmentSummariesMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/role-candidates/helpers", () => ({
  findRoleCandidateForOrganization: findRoleCandidateForOrganizationMock,
}));
vi.mock("@/server/services/roles/helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/services/roles/helpers")>()),
  findRoleForOrganization: findRoleForOrganizationMock,
  lockRoleAssessmentForOrganization: lockRoleAssessmentForOrganizationMock,
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  readAssessmentSummaries: readAssessmentSummariesMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IssueInput = {
  dueAt: Date | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const ROLE_ASSESSMENT_ID = "ra_1";

const HOSTED_TIMED = {
  id: ROLE_ASSESSMENT_ID,
  roleId: ROLE_ID,
  status: RoleAssessmentStatus.Active,
  version: 2,
  firstIssuedAt: new Date("2026-09-01T00:00:00Z"),
  kind: AssessmentKind.Code,
  format: AssessmentFormat.Timed,
  environment: AssessmentEnvironment.OwnHarness,
  timeLimitMinutes: 90,
  startWindowHours: 24,
  enabledEvals: [AssessmentEval.Code],
  deadlineDays: 5,
  expectedHours: 2,
  followUpEnabled: false,
  followUpWindowHours: 72,
  followUpQuestions: [],
  successCriteria: [],
  aiKeyProviders: [],
  aiBudgetUsd: null,
  codeTaskType: null,
  codeTaskReference: null,
};

const FOLLOW_UP_QUESTIONS = [
  { prompt: "Walk us through your schema.", suggestedMinutes: 5 },
  { prompt: "What would you change with another day?", suggestedMinutes: 3 },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role assessment comes from the mocked lock; the only select reads the recipient's email.
function issue({ dueAt }: IssueInput) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Insert) {
      return query.values.map((value) => ({ id: "asm_new", ...value }));
    }
    if (query.operation !== RecordedOperation.Select) return [];
    return [{ email: "ada@example.com" }];
  });
  const result = issueAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleCandidateId: "role_candidate_1",
    roleAssessmentId: ROLE_ASSESSMENT_ID,
    dueAt,
    invitationExpiresAt: addDays(new Date(), 7),
    timeZone: "UTC",
    database: withRecordedTransaction(recording.database),
  });
  return { result, queries: recording.queries };
}

function insertsOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter(
    (query) => query.operation === RecordedOperation.Insert,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("issueAssessment", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    findRoleCandidateForOrganizationMock
      .mockReset()
      .mockResolvedValue({ roleId: ROLE_ID, candidateProfileId: "prof_1" });
    findRoleForOrganizationMock
      .mockReset()
      .mockResolvedValue({ id: ROLE_ID, status: RoleStatus.Open });
    lockRoleAssessmentForOrganizationMock
      .mockReset()
      .mockResolvedValue(HOSTED_TIMED);
    readAssessmentSummariesMock
      .mockReset()
      .mockResolvedValue([{ id: "asm_new" }]);
  });

  test("refuses an assessment of another workspace, writing nothing", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue(null);
    const { result, queries } = issue({ dueAt: null });

    await expect(result).rejects.toBeInstanceOf(RoleAssessmentNotFoundError);
    expect(insertsOf(queries())).toEqual([]);
  });

  test("refuses an assessment another role hosts, writing nothing", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      roleId: "role_other",
    });
    const { result, queries } = issue({ dueAt: null });

    await expect(result).rejects.toBeInstanceOf(RoleAssessmentNotOnRoleError);
    expect(insertsOf(queries())).toEqual([]);
  });

  test("refuses a draft assessment, writing nothing", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      status: RoleAssessmentStatus.Draft,
    });
    const { result, queries } = issue({ dueAt: null });

    await expect(result).rejects.toBeInstanceOf(RoleAssessmentNotActiveError);
    expect(insertsOf(queries())).toEqual([]);
  });

  test("pins the attempt's version and delivery from the role assessment", async () => {
    const { result, queries } = issue({ dueAt: null });

    await expect(result).resolves.toEqual({ id: "asm_new" });
    const [attempt, invitation] = insertsOf(queries());
    expect(attempt?.values).toEqual([
      expect.objectContaining({
        roleCandidateId: "role_candidate_1",
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        roleAssessmentVersion: 2,
        environment: AssessmentEnvironment.OwnHarness,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 90,
        startWindowHours: 24,
        screenRecordingRequired: true,
        evals: [AssessmentEval.Code],
        followUpQuestions: null,
        followUpWindowHours: null,
        successCriteria: null,
        codeTaskType: CodeTaskType.General,
        codeTaskReference: null,
        dueAt: null,
      }),
    ]);
    expect(invitation?.values).toEqual([
      expect.objectContaining({
        assessmentId: "asm_new",
        recipientEmail: "ada@example.com",
      }),
    ]);
  });

  test("pins the follow-up questions with ids and its window when it is on", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      followUpEnabled: true,
      followUpWindowHours: 48,
      followUpQuestions: FOLLOW_UP_QUESTIONS,
    });
    const { result, queries } = issue({ dueAt: null });

    await result;
    const [attempt] = insertsOf(queries());
    expect(attempt?.values[0]).toMatchObject({
      followUpQuestions: FOLLOW_UP_QUESTIONS.map((question) => ({
        ...question,
        id: expect.any(String),
      })),
      followUpWindowHours: 48,
    });
  });

  test("pins no follow-up when it is off, even with questions kept", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      followUpQuestions: FOLLOW_UP_QUESTIONS,
    });
    const { result, queries } = issue({ dueAt: null });

    await result;
    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({
      followUpQuestions: null,
      followUpWindowHours: null,
    });
  });

  test("pins no recording on a take-home", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      format: AssessmentFormat.TakeHome,
      timeLimitMinutes: null,
      startWindowHours: null,
    });
    const { result, queries } = issue({ dueAt: null });

    await result;
    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({
      screenRecordingRequired: false,
    });
  });

  test("pins the success criteria with ids in authored order", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      successCriteria: [
        {
          text: "Charges are idempotent.",
          priority: SuccessCriterionPriority.Must,
        },
        { text: "Lists paginate.", priority: SuccessCriterionPriority.Nice },
      ],
    });
    const { result, queries } = issue({ dueAt: null });

    await result;
    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({
      successCriteria: [
        {
          id: "C1",
          text: "Charges are idempotent.",
          priority: SuccessCriterionPriority.Must,
        },
        {
          id: "C2",
          text: "Lists paginate.",
          priority: SuccessCriterionPriority.Nice,
        },
      ],
    });
  });

  test("pins the task type and its reference, numbering the bugs", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      codeTaskType: CodeTaskType.BugFix,
      codeTaskReference: {
        type: CodeTaskType.BugFix,
        bugs: [
          {
            symptom: "Refunds are applied twice",
            rootCause: "The retry path skips the idempotency key",
            location: "src/refunds.ts",
            reproCommand: "",
          },
          {
            symptom: "Totals drift by a cent",
            rootCause: "Floats sum the line items",
            location: "src/totals.ts",
            reproCommand: "bun test totals",
          },
        ],
      },
    });
    const { result, queries } = issue({ dueAt: null });

    await result;
    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({
      codeTaskType: CodeTaskType.BugFix,
      codeTaskReference: {
        type: CodeTaskType.BugFix,
        bugs: [
          expect.objectContaining({ id: "B1", location: "src/refunds.ts" }),
          expect.objectContaining({ id: "B2", location: "src/totals.ts" }),
        ],
      },
    });
  });

  test("pins the enabled evals", async () => {
    const enabledEvals = [AssessmentEval.Code, AssessmentEval.AiCollaboration];
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      enabledEvals,
    });
    const { result, queries } = issue({ dueAt: null });

    await result;
    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({
      evals: enabledEvals,
    });
  });

  test("refuses a due date on a role assessment given out timed", async () => {
    const { result, queries } = issue({ dueAt: addDays(new Date(), 10) });

    await expect(result).rejects.toBeInstanceOf(
      AssessmentTimedDueAtNotAllowedError,
    );
    expect(insertsOf(queries())).toEqual([]);
  });

  test("stamps the first issue so later edits version it", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_TIMED,
      format: AssessmentFormat.TakeHome,
      version: 1,
      firstIssuedAt: null,
    });
    const { result, queries } = issue({ dueAt: null });

    await result;
    const stamp = queries().find(
      (query) => query.operation === RecordedOperation.Update,
    );
    expect(stamp?.set).toEqual({ firstIssuedAt: expect.any(Date) });
  });
});
