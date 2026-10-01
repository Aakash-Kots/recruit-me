import { beforeEach, describe, expect, test, vi } from "vitest";
import { SIMULATION_SCENARIO_GAP_MESSAGES } from "@/lib/constants/simulations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { SimulationScenarioGap } from "@/lib/enums/simulations";
import { RoleAssessmentNotActiveError } from "@/lib/errors/assessments";
import { buildBlankVoiceCallExercise } from "@/lib/helpers/simulations/build-blank-voice-call-exercise";
import type { SimulationExercise } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import type { RoleAssessment } from "@/server/db/types";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";
import {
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

const { publishRoleAssessment } = await import(
  "@/server/services/roles/publish-role-assessment"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PublishInput = {
  database: DbOrTransaction;
  row: RoleAssessment;
  /** The scenario on screen; undefined keeps the saved one. */
  exercises?: SimulationExercise[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Publish opens the content save's and the status flip's transactions inside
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

// Publishing saves the content and then re-reads the row to flip its status, so
// every role_assessment select answers with the row as the last update left it.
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

function publish({ database, row, exercises }: PublishInput) {
  return publishRoleAssessment({
    organizationId: row.organizationId,
    actorUserId: "usr_manager",
    roleAssessmentId: row.id,
    title: row.title,
    body: row.body,
    stackTags: row.stackTags,
    templateRepositoryFullName: row.templateRepositoryFullName,
    exercises,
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

describe("publishRoleAssessment for a job simulation", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    validateTemplateRepositoryMock.mockReset();
  });

  test("refuses a scenario with gaps, naming the first, and never makes it active", async () => {
    const row = buildSimulationRoleAssessmentRow();
    const { database, queries } = recordRoleAssessmentTable(row);

    const published = publish({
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

  test("refuses a saved scenario with gaps when the publish leaves exercises out", async () => {
    const row = buildSimulationRoleAssessmentRow({
      exercises: [buildBlankVoiceCallExercise()],
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    await expect(publish({ database, row })).rejects.toBeInstanceOf(
      RoleAssessmentNotActiveError,
    );
    expect(statusWriteOf(queries())).toBeUndefined();
  });

  test("publishes a complete scenario as active", async () => {
    const row = buildSimulationRoleAssessmentRow({
      exercises: [buildBlankVoiceCallExercise()],
    });
    const { database, queries } = recordRoleAssessmentTable(row);

    const published = await publish({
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
      hasBrief: true,
    });
  });
});
