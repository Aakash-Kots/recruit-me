import { addDays } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { RoleStatus } from "@/lib/enums/roles";
import {
  AssessmentTimedDueAtNotAllowedError,
  BriefNotOnRoleError,
} from "@/lib/errors/assessments";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

const {
  assertOrganizationRoleMock,
  findLeadForOrganizationMock,
  findRoleForOrganizationMock,
  lockBriefForOrganizationMock,
  readAssessmentSummariesMock,
} = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  findLeadForOrganizationMock: vi.fn(),
  findRoleForOrganizationMock: vi.fn(),
  lockBriefForOrganizationMock: vi.fn(),
  readAssessmentSummariesMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/leads/helpers", () => ({
  findLeadForOrganization: findLeadForOrganizationMock,
}));
vi.mock("@/server/services/roles/helpers", () => ({
  findRoleForOrganization: findRoleForOrganizationMock,
}));
vi.mock("@/server/services/assessment-briefs/helpers", () => ({
  lockBriefForOrganization: lockBriefForOrganizationMock,
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  readAssessmentSummaries: readAssessmentSummariesMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IssueInput = {
  /** The role's active row for the brief, or null when it gives the brief out no longer. */
  hosted: Record<string, unknown> | null;
  dueAt: Date | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const BRIEF_ID = "brief_1";

const HOSTED_TIMED = {
  id: "ra_1",
  roleId: ROLE_ID,
  briefId: BRIEF_ID,
  format: AssessmentFormat.Timed,
  environment: AssessmentEnvironment.Workbench,
  timeLimitMinutes: 90,
  startWindowHours: 24,
  enabledEvals: [AssessmentEval.CodeQuality],
  deadlineDays: 5,
  expectedHours: 2,
  archivedAt: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role_assessment select is the shared lock on the hosted row; the only
// other select reads the recipient's email.
function issue({ hosted, dueAt }: IssueInput) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Insert) {
      return query.values.map((value) => ({ id: "asm_new", ...value }));
    }
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role_assessment") return hosted === null ? [] : [hosted];
    return [{ email: "ada@example.com" }];
  });
  const result = issueAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    leadId: "lead_1",
    briefId: BRIEF_ID,
    dueAt,
    invitationExpiresAt: addDays(new Date(), 7),
    timeZone: "UTC",
    database: withRecordedTransaction(recording.database),
  });
  return { result, queries: recording.queries };
}

function insertsOf(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter((query) => query.operation === RecordedOperation.Insert);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("issueAssessment", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    findLeadForOrganizationMock
      .mockReset()
      .mockResolvedValue({ roleId: ROLE_ID, candidateProfileId: "prof_1" });
    findRoleForOrganizationMock
      .mockReset()
      .mockResolvedValue({ id: ROLE_ID, status: RoleStatus.Open });
    lockBriefForOrganizationMock.mockReset().mockResolvedValue({
      id: BRIEF_ID,
      status: AssessmentBriefStatus.Active,
      version: 2,
      firstIssuedAt: new Date("2026-09-01T00:00:00Z"),
    });
    readAssessmentSummariesMock.mockReset().mockResolvedValue([{ id: "asm_new" }]);
  });

  test("refuses a brief the lead's role does not give out, writing nothing", async () => {
    const { result, queries } = issue({ hosted: null, dueAt: null });

    await expect(result).rejects.toBeInstanceOf(BriefNotOnRoleError);
    const lookup = queries().find((query) => query.table === "role_assessment");
    expect(toWhereParams(lookup as RecordedQuery)).toEqual([ROLE_ID, BRIEF_ID]);
    expect(lockBriefForOrganizationMock).not.toHaveBeenCalled();
    expect(insertsOf(queries())).toEqual([]);
  });

  test("pins the attempt's delivery from the role assessment", async () => {
    const { result, queries } = issue({ hosted: HOSTED_TIMED, dueAt: null });

    await expect(result).resolves.toEqual({ id: "asm_new" });
    const [attempt, invitation] = insertsOf(queries());
    expect(attempt?.values).toEqual([
      expect.objectContaining({
        leadId: "lead_1",
        briefId: BRIEF_ID,
        briefVersion: 2,
        roleAssessmentId: "ra_1",
        environment: AssessmentEnvironment.Workbench,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 90,
        startWindowHours: 24,
        evals: [AssessmentEval.CodeQuality],
        dueAt: null,
      }),
    ]);
    expect(invitation?.values).toEqual([
      expect.objectContaining({ assessmentId: "asm_new", recipientEmail: "ada@example.com" }),
    ]);
  });

  test("refuses a due date on a role assessment given out timed", async () => {
    const { result, queries } = issue({
      hosted: HOSTED_TIMED,
      dueAt: addDays(new Date(), 10),
    });

    await expect(result).rejects.toBeInstanceOf(AssessmentTimedDueAtNotAllowedError);
    expect(insertsOf(queries())).toEqual([]);
  });

  test("stamps the brief's first issue so later edits version it", async () => {
    lockBriefForOrganizationMock.mockResolvedValue({
      id: BRIEF_ID,
      status: AssessmentBriefStatus.Active,
      version: 1,
      firstIssuedAt: null,
    });
    const { result, queries } = issue({
      hosted: { ...HOSTED_TIMED, format: AssessmentFormat.TakeHome },
      dueAt: null,
    });

    await result;
    const stamp = queries().find((query) => query.operation === RecordedOperation.Update);
    expect(stamp?.set).toEqual({ firstIssuedAt: expect.any(Date) });
  });
});
