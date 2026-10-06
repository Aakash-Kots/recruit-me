import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { SIMULATION_SCENARIO_GAP_MESSAGES } from "@/lib/constants/simulations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { SimulationScenarioGap } from "@/lib/enums/simulations";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { RoleAssessmentNotActiveError } from "@/lib/errors/assessments";
import { buildBlankVoiceCallExercise } from "@/lib/helpers/simulations/build-blank-voice-call-exercise";
import type {
  RoleAssessmentSettings,
  RoleAssessmentSuccessCriterion,
  SimulationExercise,
} from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import type { RoleAssessment } from "@/server/db/types";
import {
  createRecordingDatabase,
  RecordedOperation,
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

const { saveRoleAssessment } = await import(
  "@/server/services/roles/save-role-assessment"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SaveInput = {
  database: DbOrTransaction;
  row: RoleAssessment;
  /** The scenario on screen; undefined keeps the saved one. */
  exercises?: SimulationExercise[];
  body?: string;
  /** The criteria on screen; undefined keeps the saved ones. */
  successCriteria?: RoleAssessmentSuccessCriterion[];
  settings?: RoleAssessmentSettings;
  publish?: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A save opens the content, settings and status writes' transactions inside
// its own, so a transaction here hands back a fake that can open another.
function withNestedTransactions(database: DbOrTransaction): DbOrTransaction {
  const nested = {
    ...database,
    transaction: async (
      run: (transaction: DbOrTransaction) => Promise<unknown>,
    ) => run(nested),
  } as unknown as DbOrTransaction;
  return nested;
}

// A save writes the content, then the settings, then re-reads the row to flip its
// status, so every role_assessment select answers with the row as the last update left it.
function recordRoleAssessmentTable(row: RoleAssessment) {
  let current = row;
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update) {
      current = { ...current, ...query.set };
      return [current];
    }
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return [{ id: row.roleId }];
    return [current];
  });
  return {
    database: withNestedTransactions(recording.database),
    queries: recording.queries,
  };
}

function save({
  database,
  row,
  exercises,
  body = row.body,
  successCriteria,
  settings = ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
  publish = true,
}: SaveInput) {
  return saveRoleAssessment({
    organizationId: row.organizationId,
    actorUserId: "usr_manager",
    roleAssessmentId: row.id,
    title: row.title,
    body,
    stackTags: row.stackTags,
    templateRepositoryFullName: row.templateRepositoryFullName,
    exercises,
    successCriteria,
    settings,
    publish,
    database,
  });
}

function statusWriteOf(queries: RecordedQuery[]): RecordedQuery | undefined {
  return queries.find(
    (query) =>
      query.operation === RecordedOperation.Update &&
      query.set?.status !== undefined,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("saveRoleAssessment for a job simulation", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    validateTemplateRepositoryMock.mockReset();
  });

  test("refuses a scenario with gaps, naming the first, and never makes it active", async () => {
    const row = buildSimulationRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    const published = save({
      database,
      row,
      exercises: [buildBlankVoiceCallExercise()],
    });

    await expect(published).rejects.toBeInstanceOf(
      RoleAssessmentNotActiveError,
    );
    await expect(published).rejects.toThrow(
      SIMULATION_SCENARIO_GAP_MESSAGES[SimulationScenarioGap.Title],
    );
    expect(statusWriteOf(queries())).toBeUndefined();
  });

  test("refuses a saved scenario with gaps when the save leaves exercises out", async () => {
    const row = buildSimulationRoleAssessmentRow({
      exercises: [buildBlankVoiceCallExercise()],
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    await expect(save({ database, row })).rejects.toBeInstanceOf(
      RoleAssessmentNotActiveError,
    );
    expect(statusWriteOf(queries())).toBeUndefined();
  });

  test("publishes a complete scenario as active", async () => {
    const row = buildSimulationRoleAssessmentRow({
      exercises: [buildBlankVoiceCallExercise()],
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    const published = await save({
      database,
      row,
      exercises: [COMPLETE_VOICE_CALL_EXERCISE],
    });

    expect(statusWriteOf(queries())?.set).toMatchObject({
      status: RoleAssessmentStatus.Active,
    });
    expect(published.roleAssessment).toMatchObject({
      status: RoleAssessmentStatus.Active,
      exercises: [COMPLETE_VOICE_CALL_EXERCISE],
      publishBlocker: null,
    });
  });

  test("keeps a draft a draft when it is saved without publishing", async () => {
    const row = buildSimulationRoleAssessmentRow({
      exercises: [buildBlankVoiceCallExercise()],
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    const saved = await save({ database, row, publish: false });

    expect(statusWriteOf(queries())).toBeUndefined();
    expect(saved.roleAssessment.status).toBe(RoleAssessmentStatus.Draft);
  });

  test("re-checks an active scenario on every save, so it can't be emptied", async () => {
    const row = buildSimulationRoleAssessmentRow({
      status: RoleAssessmentStatus.Active,
    });
    const { database } = recordRoleAssessmentTable(row);

    await expect(
      save({
        database,
        row,
        exercises: [buildBlankVoiceCallExercise()],
        publish: false,
      }),
    ).rejects.toBeInstanceOf(RoleAssessmentNotActiveError);
  });
});

describe("saveRoleAssessment for an issued coding task", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    validateTemplateRepositoryMock.mockReset();
  });

  test("bumps the version once when the brief and the follow-up questions change together", async () => {
    const row = buildRoleAssessmentRow({
      body: "Build a rate limiter.",
      firstIssuedAt: new Date("2026-09-02T00:00:00Z"),
    });
    const { database } = recordRoleAssessmentTable(row);

    const saved = await save({
      database,
      row,
      body: "Build a rate limiter with a sliding window.",
      settings: {
        ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        followUp: {
          enabled: true,
          windowHours: 72,
          questions: [
            { prompt: "Walk us through your window.", suggestedMinutes: 5 },
          ],
        },
      },
      publish: false,
    });

    expect(saved.roleAssessment.version).toBe(row.version + 1);
    expect(saved.body).toBe("Build a rate limiter with a sliding window.");
  });

  test("bumps the version once when the brief and the criteria change together", async () => {
    const successCriteria = [
      {
        text: "Rejects requests over the limit.",
        priority: SuccessCriterionPriority.Must,
      },
    ];
    const row = buildRoleAssessmentRow({
      body: "Build a rate limiter.",
      firstIssuedAt: new Date("2026-09-02T00:00:00Z"),
    });
    const { database } = recordRoleAssessmentTable(row);

    const saved = await save({
      database,
      row,
      body: "Build a rate limiter with a sliding window.",
      successCriteria,
      settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      publish: false,
    });

    expect(saved.roleAssessment.version).toBe(row.version + 1);
    expect(saved.roleAssessment.successCriteria).toEqual(successCriteria);
  });
});
