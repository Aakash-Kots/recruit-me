import { addDays } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { RoleStatus } from "@/lib/enums/roles";
import { BriefNotOnRoleError } from "@/lib/errors/assessments";
import type { DbOrTransaction } from "@/server/db/client";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";

const {
  assertOrganizationRoleMock,
  findLeadForOrganizationMock,
  findRoleForOrganizationMock,
  isBriefOnRoleMock,
  lockBriefForOrganizationMock,
  readAssessmentSummariesMock,
} = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  findLeadForOrganizationMock: vi.fn(),
  findRoleForOrganizationMock: vi.fn(),
  isBriefOnRoleMock: vi.fn(),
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
  isBriefOnRole: isBriefOnRoleMock,
}));
vi.mock("@/server/services/assessment-briefs/helpers", () => ({
  lockBriefForOrganization: lockBriefForOrganizationMock,
}));
vi.mock("@/server/services/assessments/helpers", () => ({
  readAssessmentSummaries: readAssessmentSummariesMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const BRIEF_ID = "brief_1";

// Every chained call answers with itself; only the recipient read awaits a result.
const SELECT_CHAIN = {
  from: () => SELECT_CHAIN,
  innerJoin: () => SELECT_CHAIN,
  where: () => SELECT_CHAIN,
  limit: async () => [{ email: "ada@example.com" }],
};

const inserts: unknown[] = [];

// Runs the transaction callback against itself and records each insert. An
// insert is awaited bare (the invitation) or through returning (the assessment).
const DATABASE = {
  transaction: async (run: (transaction: unknown) => Promise<unknown>) =>
    run(DATABASE),
  select: () => SELECT_CHAIN,
  insert: () => ({
    values: (row: object) => {
      inserts.push(row);
      return Object.assign(Promise.resolve(undefined), {
        returning: async () => [{ id: "asm_new", ...row }],
      });
    },
  }),
} as unknown as DbOrTransaction;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function issue() {
  return issueAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    leadId: "lead_1",
    briefId: BRIEF_ID,
    dueAt: null,
    invitationExpiresAt: addDays(new Date(), 7),
    timeZone: "UTC",
    database: DATABASE,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("issueAssessment", () => {
  beforeEach(() => {
    inserts.length = 0;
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
      format: AssessmentFormat.TakeHome,
      environment: AssessmentEnvironment.Local,
      version: 2,
      timeLimitMinutes: null,
      startWindowHours: null,
      enabledEvals: [],
      firstIssuedAt: new Date("2026-09-01T00:00:00Z"),
    });
    isBriefOnRoleMock.mockReset();
    readAssessmentSummariesMock.mockReset().mockResolvedValue([{ id: "asm_new" }]);
  });

  test("refuses a brief the lead's role does not give out, writing nothing", async () => {
    isBriefOnRoleMock.mockResolvedValue(false);

    await expect(issue()).rejects.toBeInstanceOf(BriefNotOnRoleError);
    expect(isBriefOnRoleMock).toHaveBeenCalledWith(
      expect.objectContaining({ roleId: ROLE_ID, briefId: BRIEF_ID }),
    );
    expect(inserts).toEqual([]);
  });

  test("issues a brief on the lead's role", async () => {
    isBriefOnRoleMock.mockResolvedValue(true);

    await expect(issue()).resolves.toEqual({ id: "asm_new" });
    expect(inserts).toEqual([
      expect.objectContaining({ leadId: "lead_1", briefId: BRIEF_ID, briefVersion: 2 }),
      expect.objectContaining({ assessmentId: "asm_new", recipientEmail: "ada@example.com" }),
    ]);
  });
});
