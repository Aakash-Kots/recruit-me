import { beforeEach, describe, expect, test, vi } from "vitest";
import { CodeTaskType } from "@/lib/enums/assessments";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { buildBlankVoiceCallExercise } from "@/lib/helpers/simulations/build-blank-voice-call-exercise";
import type {
  CodeTaskReference,
  RoleAssessmentSuccessCriterion,
  SimulationExercise,
} from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import type { RoleAssessment } from "@/server/db/types";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";
import {
  buildRoleAssessmentRow,
  buildSimulationRoleAssessmentRow,
  COMPLETE_VOICE_CALL_EXERCISE,
} from "./_build-role-assessment-row";

const { assertOrganizationRoleMock, validateTemplateRepositoryMock } =
  vi.hoisted(() => ({
    assertOrganizationRoleMock: vi.fn(),
    validateTemplateRepositoryMock: vi.fn(),
  }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
// A simulation has no template repository, so the GitHub check never runs.
vi.mock("@/server/services/roles/validate-template-repository", () => ({
  validateTemplateRepository: validateTemplateRepositoryMock,
}));

const { updateRoleAssessmentContent } = await import(
  "@/server/services/roles/update-role-assessment-content"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SaveInput = {
  database: DbOrTransaction;
  row: RoleAssessment;
  /** The scenario on screen; undefined keeps the saved one. */
  exercises?: SimulationExercise[];
  /** The title on screen; defaults to the saved one. */
  title?: string;
  /** The criteria on screen; undefined keeps the saved ones. */
  successCriteria?: RoleAssessmentSuccessCriterion[];
  /** The grader reference on screen; undefined keeps the saved one. */
  codeTaskReference?: CodeTaskReference | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ISSUED_AT = new Date("2026-08-20T00:00:00Z");

const SUCCESS_CRITERION: RoleAssessmentSuccessCriterion = {
  text: "Refunds the duplicate charge.",
  priority: SuccessCriterionPriority.Must,
};

const EDITED_EXERCISE: SimulationExercise = {
  ...COMPLETE_VOICE_CALL_EXERCISE,
  title: "Double-charged subscription, second card",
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

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role lock reads `role`; both role_assessment selects (before and under the
// lock) find the stored row, and the update echoes what it set onto it.
function recordRoleAssessmentTable(row: RoleAssessment) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update)
      return [{ ...row, ...query.set }];
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return [{ id: row.roleId }];
    return [row];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

// Everything but the scenario (and, when given, the title) is saved as stored.
function save({
  database,
  row,
  exercises,
  title = row.title,
  successCriteria,
  codeTaskReference,
}: SaveInput) {
  return updateRoleAssessmentContent({
    organizationId: row.organizationId,
    actorUserId: "usr_manager",
    roleAssessmentId: row.id,
    title,
    body: row.body,
    stackTags: row.stackTags,
    templateRepositoryFullName: row.templateRepositoryFullName,
    exercises,
    successCriteria,
    codeTaskReference,
    database,
  });
}

function writeOf(queries: RecordedQuery[]): RecordedQuery | undefined {
  return queries.find((query) => query.operation === RecordedOperation.Update);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("updateRoleAssessmentContent for a job simulation", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    validateTemplateRepositoryMock.mockReset();
  });

  test("refuses a scenario on a coding task, writing nothing", async () => {
    const row = buildRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    await expect(
      save({ database, row, exercises: [COMPLETE_VOICE_CALL_EXERCISE] }),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(writeOf(queries())).toBeUndefined();
  });

  test("refuses success criteria on a simulation, writing nothing", async () => {
    const row = buildSimulationRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    await expect(
      save({ database, row, successCriteria: [SUCCESS_CRITERION] }),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(writeOf(queries())).toBeUndefined();
  });

  test("bumps an issued coding task's version when its criteria change", async () => {
    const row = buildRoleAssessmentRow({
      version: 2,
      firstIssuedAt: ISSUED_AT,
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    const saved = await save({
      database,
      row,
      successCriteria: [SUCCESS_CRITERION],
    });

    expect(writeOf(queries())?.set).toMatchObject({
      successCriteria: [SUCCESS_CRITERION],
      version: 3,
    });
    expect(saved.roleAssessment.version).toBe(3);
  });

  test("writes nothing when the criteria on screen equal the saved ones", async () => {
    const row = buildRoleAssessmentRow({
      firstIssuedAt: ISSUED_AT,
      successCriteria: [SUCCESS_CRITERION],
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    await save({ database, row, successCriteria: [{ ...SUCCESS_CRITERION }] });

    expect(writeOf(queries())).toBeUndefined();
  });

  test("keeps the saved scenario when the save leaves exercises out", async () => {
    const row = buildSimulationRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    await save({ database, row, title: "Renamed simulation" });

    expect(writeOf(queries())?.set).toMatchObject({
      title: "Renamed simulation",
      exercises: [COMPLETE_VOICE_CALL_EXERCISE],
    });
  });

  test("writes nothing when the scenario on screen deep-equals the saved one", async () => {
    const row = buildSimulationRoleAssessmentRow({ firstIssuedAt: ISSUED_AT });
    const { database, queries } = recordRoleAssessmentTable(row);

    const saved = await save({
      database,
      row,
      exercises: [structuredClone(COMPLETE_VOICE_CALL_EXERCISE)],
    });

    expect(writeOf(queries())).toBeUndefined();
    expect(saved.roleAssessment.version).toBe(row.version);
    expect(saved.roleAssessment.exercises).toEqual([
      COMPLETE_VOICE_CALL_EXERCISE,
    ]);
  });

  test("writes a changed scenario on a never-issued draft without a version bump", async () => {
    const row = buildSimulationRoleAssessmentRow({ version: 1 });
    const { database, queries } = recordRoleAssessmentTable(row);

    const saved = await save({ database, row, exercises: [EDITED_EXERCISE] });

    const write = writeOf(queries());
    expect(write?.set).toMatchObject({
      exercises: [EDITED_EXERCISE],
      version: 1,
    });
    expect(toWhereParams(write as RecordedQuery)).toEqual([row.id]);
    expect(saved.roleAssessment.exercises).toEqual([EDITED_EXERCISE]);
    expect(saved.roleAssessment.version).toBe(1);
  });

  test("bumps an issued simulation's version when its scenario changes", async () => {
    const row = buildSimulationRoleAssessmentRow({
      version: 2,
      firstIssuedAt: ISSUED_AT,
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    const saved = await save({ database, row, exercises: [EDITED_EXERCISE] });

    expect(writeOf(queries())?.set).toMatchObject({
      exercises: [EDITED_EXERCISE],
      version: 3,
    });
    expect(saved.roleAssessment.version).toBe(3);
  });

  test("saves a half-written scenario on a draft: completeness is checked at publish", async () => {
    const row = buildSimulationRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);
    const blank = buildBlankVoiceCallExercise();

    await save({ database, row, exercises: [blank] });

    expect(writeOf(queries())?.set).toMatchObject({ exercises: [blank] });
  });
});

describe("updateRoleAssessmentContent for a typed coding task", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    validateTemplateRepositoryMock.mockReset();
  });

  test("bumps an issued bug fix's version when its grader reference changes", async () => {
    const row = buildRoleAssessmentRow({
      codeTaskType: CodeTaskType.BugFix,
      version: 2,
      firstIssuedAt: ISSUED_AT,
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    const saved = await save({
      database,
      row,
      codeTaskReference: BUG_FIX_REFERENCE,
    });

    expect(writeOf(queries())?.set).toMatchObject({
      codeTaskReference: BUG_FIX_REFERENCE,
      version: 3,
    });
    expect(saved.roleAssessment.version).toBe(3);
  });

  test("writes nothing when the reference on screen deep-equals the saved one", async () => {
    const row = buildRoleAssessmentRow({
      codeTaskType: CodeTaskType.BugFix,
      codeTaskReference: BUG_FIX_REFERENCE,
      firstIssuedAt: ISSUED_AT,
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    await save({
      database,
      row,
      codeTaskReference: structuredClone(BUG_FIX_REFERENCE),
    });

    expect(writeOf(queries())).toBeUndefined();
  });

  test("refuses a reference on a general coding task, writing nothing", async () => {
    const row = buildRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    await expect(
      save({ database, row, codeTaskReference: BUG_FIX_REFERENCE }),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(writeOf(queries())).toBeUndefined();
  });
});
