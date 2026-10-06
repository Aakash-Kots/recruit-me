import { beforeEach, describe, expect, test, vi } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import {
  AssessmentFormat,
  CodeTaskType,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import type {
  RoleAssessmentFollowUpQuestion,
  RoleAssessmentSettings,
} from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import type { RoleAssessment } from "@/server/db/types";
import { toRoleAssessmentColumns } from "@/server/services/roles/helpers";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";

const { assertOrganizationRoleMock } = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));

const { updateRoleAssessment } = await import(
  "@/server/services/roles/update-role-assessment"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentTableState = {
  /** The stored row, or null when the workspace has no such row. */
  row: RoleAssessment | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ASSESSMENT_ID = "ra_1";
const UPDATED_AT = new Date("2026-09-01T00:00:00Z");

const FOLLOW_UP_QUESTIONS: RoleAssessmentFollowUpQuestion[] = [
  { prompt: "Walk us through your schema.", suggestedMinutes: 5 },
];

const FOLLOW_UP_SETTINGS: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  followUp: { enabled: true, windowHours: 72, questions: FOLLOW_UP_QUESTIONS },
};

const STORED_ROW: RoleAssessment = {
  id: ROLE_ASSESSMENT_ID,
  organizationId: "org_1",
  roleId: "role_1",
  title: "Rate limiter",
  body: "",
  status: RoleAssessmentStatus.Active,
  stackTags: [],
  templateRepositoryFullName: null,
  version: 2,
  firstIssuedAt: null,
  position: 0,
  ...toRoleAssessmentColumns(ROLE_ASSESSMENT_DEFAULT_SETTINGS),
  exercises: null,
  exercisesLastTestedHash: null,
  successCriteria: [],
  codeTaskReference: null,
  createdByUserId: "usr_manager",
  createdAt: UPDATED_AT,
  updatedAt: UPDATED_AT,
};

const ISSUED_ROW: RoleAssessment = {
  ...STORED_ROW,
  firstIssuedAt: new Date("2026-08-20T00:00:00Z"),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role lock reads `role`; both role_assessment selects (before and under the
// lock) find the stored row, and the update echoes what it set onto it.
function recordRoleAssessmentTable({ row }: RoleAssessmentTableState) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update) {
      return row === null ? [] : [{ ...row, ...query.set }];
    }
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return [{ id: "role_1" }];
    return row === null ? [] : [row];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function update(database: DbOrTransaction, settings: RoleAssessmentSettings) {
  return updateRoleAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleAssessmentId: ROLE_ASSESSMENT_ID,
    settings,
    database,
  });
}

function writeOf(queries: RecordedQuery[]): RecordedQuery | undefined {
  return queries.find((query) => query.operation === RecordedOperation.Update);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("updateRoleAssessment", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
  });

  test("stores normalised settings on the workspace's active row", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: STORED_ROW,
    });

    const updated = await update(database, {
      ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      format: AssessmentFormat.Timed,
      expectedHours: 1,
      timeLimitMinutes: 150,
      startWindowHours: 48,
    });

    const write = writeOf(queries());
    expect(write?.set).toMatchObject({
      format: AssessmentFormat.Timed,
      expectedHours: 3,
    });
    expect(toWhereParams(write as RecordedQuery)).toEqual([ROLE_ASSESSMENT_ID]);
    expect(updated).toEqual({
      id: ROLE_ASSESSMENT_ID,
      roleId: "role_1",
      title: "Rate limiter",
      status: RoleAssessmentStatus.Active,
      stackTags: [],
      templateRepositoryFullName: null,
      version: 2,
      firstIssuedAt: null,
      exercises: null,
      exercisesLastTestedHash: null,
      successCriteria: [],
      settings: {
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        format: AssessmentFormat.Timed,
        expectedHours: 3,
        timeLimitMinutes: 150,
        startWindowHours: 48,
      },
      codeTaskReference: null,
      publishBlocker: "Write the brief before making it active",
      updatedAt: UPDATED_AT,
    });
  });

  test("drops the timed fields of a take-home", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: STORED_ROW,
    });

    await update(database, {
      ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      timeLimitMinutes: 60,
      startWindowHours: 12,
    });

    expect(writeOf(queries())?.set).toMatchObject({
      timeLimitMinutes: null,
      startWindowHours: null,
    });
  });

  test("stores the follow-up as its own columns", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: STORED_ROW,
    });

    const updated = await update(database, FOLLOW_UP_SETTINGS);

    expect(writeOf(queries())?.set).toMatchObject({
      followUpEnabled: true,
      followUpWindowHours: 72,
      followUpQuestions: FOLLOW_UP_QUESTIONS,
    });
    expect(updated.settings.followUp).toEqual(FOLLOW_UP_SETTINGS.followUp);
  });

  test("bumps an issued assessment's version when its follow-up questions change", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: ISSUED_ROW,
    });

    const updated = await update(database, FOLLOW_UP_SETTINGS);

    expect(writeOf(queries())?.set).toMatchObject({ version: 3 });
    expect(updated.version).toBe(3);
  });

  test("keeps the version of a never-issued assessment whose questions change", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: STORED_ROW,
    });

    await update(database, FOLLOW_UP_SETTINGS);

    expect(writeOf(queries())?.set).toMatchObject({ version: 2 });
  });

  test("keeps the version when only the follow-up toggle and window change", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: { ...ISSUED_ROW, followUpQuestions: FOLLOW_UP_QUESTIONS },
    });

    await update(database, {
      ...FOLLOW_UP_SETTINGS,
      followUp: { ...FOLLOW_UP_SETTINGS.followUp, windowHours: 168 },
    });

    expect(writeOf(queries())?.set).toMatchObject({
      followUpWindowHours: 168,
      version: 2,
    });
  });

  test("refuses a task type change, writing nothing", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: STORED_ROW,
    });

    await expect(
      update(database, {
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        codeTaskType: CodeTaskType.BugFix,
      }),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(writeOf(queries())).toBeUndefined();
  });

  test("reads a legacy untyped row as General, so saving it as General is no change", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: { ...STORED_ROW, codeTaskType: null },
    });

    await update(database, ROLE_ASSESSMENT_DEFAULT_SETTINGS);

    expect(writeOf(queries())).toBeDefined();
  });

  test("refuses an unknown role assessment, writing nothing", async () => {
    const { database, queries } = recordRoleAssessmentTable({ row: null });

    await expect(
      update(database, ROLE_ASSESSMENT_DEFAULT_SETTINGS),
    ).rejects.toBeInstanceOf(RoleAssessmentNotFoundError);
    expect(writeOf(queries())).toBeUndefined();
  });

  test("refuses an archived role assessment, writing nothing", async () => {
    const { database, queries } = recordRoleAssessmentTable({
      row: { ...STORED_ROW, status: RoleAssessmentStatus.Archived },
    });

    await expect(
      update(database, ROLE_ASSESSMENT_DEFAULT_SETTINGS),
    ).rejects.toBeInstanceOf(RoleAssessmentNotFoundError);
    expect(writeOf(queries())).toBeUndefined();
  });
});
