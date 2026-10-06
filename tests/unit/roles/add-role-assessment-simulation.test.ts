import { beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import {
  ROLE_ASSESSMENT_DEFAULT_SETTINGS,
  ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
} from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentKind,
  RoleAssessmentCreateIntent,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentKindMismatchError,
  RoleAssessmentNotActiveError,
  SimulationUnavailableError,
} from "@/lib/errors/assessments";
import type { RoleAssessmentSettings, SimulationExercise } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import {
  createRecordingDatabase,
  RecordedOperation,
  withRecordedTransaction,
  type RecordedQuery,
} from "../_recording-database";
import { COMPLETE_VOICE_CALL_EXERCISE } from "./_build-role-assessment-row";

const { assertOrganizationRoleMock, simulationKindFlag } = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  simulationKindFlag: { isEnabled: true },
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/roles/validate-template-repository", () => ({
  validateTemplateRepository: vi.fn(),
}));
// The flag is read from NODE_ENV once at module load; a getter lets each test pick it.
vi.mock("@/lib/constants/assessment-kinds", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/constants/assessment-kinds")
  >()),
  get SIMULATION_KIND_ENABLED() {
    return simulationKindFlag.isEnabled;
  },
}));

const { addRoleAssessment } = await import(
  "@/server/services/roles/add-role-assessment"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddInput = {
  database: DbOrTransaction;
  settings: RoleAssessmentSettings;
  exercises: SimulationExercise[] | null;
  intent?: RoleAssessmentCreateIntent;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const NEW_ROW_ID = "ra_new";
const TITLE = "Double-charged subscription";

// Every eval switched on, as a stale picker would send them.
const SIMULATION_SETTINGS_WITH_EVERY_EVAL: RoleAssessmentSettings = {
  ...ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
  enabledEvals: Object.values(AssessmentEval),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role lock reads `role`; the one role_assessment select reads the max position.
function recordRoleAssessmentTable() {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Insert) {
      return query.values.map((value) => ({
        id: NEW_ROW_ID,
        status: RoleAssessmentStatus.Draft,
        stackTags: [],
        templateRepositoryFullName: null,
        version: 1,
        firstIssuedAt: null,
        updatedAt: new Date("2026-09-01T00:00:00Z"),
        ...value,
      }));
    }
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "role") return [{ id: ROLE_ID }];
    return [{ position: null }];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function add({
  database,
  settings,
  exercises,
  intent = RoleAssessmentCreateIntent.SaveDraft,
}: AddInput) {
  return addRoleAssessment({
    organizationId: "org_1",
    actorUserId: "usr_manager",
    roleId: ROLE_ID,
    title: TITLE,
    settings,
    exercises,
    successCriteria: [],
    body: "",
    stackTags: [],
    templateRepositoryFullName: null,
    codeTaskReference: null,
    intent,
    database,
  });
}

function insertOf(queries: RecordedQuery[]): RecordedQuery | undefined {
  return queries.find((query) => query.operation === RecordedOperation.Insert);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("addRoleAssessment for a job simulation", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    simulationKindFlag.isEnabled = true;
  });

  test("stores the kind and scenario with no environment", async () => {
    const { database, queries } = recordRoleAssessmentTable();

    const added = await add({
      database,
      settings: ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
      exercises: [COMPLETE_VOICE_CALL_EXERCISE],
    });

    expect(insertOf(queries())?.values).toEqual([
      expect.objectContaining({
        kind: AssessmentKind.Simulation,
        environment: null,
        exercises: [COMPLETE_VOICE_CALL_EXERCISE],
        position: 0,
      }),
    ]);
    expect(added).toMatchObject({
      id: NEW_ROW_ID,
      status: RoleAssessmentStatus.Draft,
      exercises: [COMPLETE_VOICE_CALL_EXERCISE],
      settings: { kind: AssessmentKind.Simulation, environment: null },
    });
  });

  test("publishes a complete scenario as it is added", async () => {
    const { database, queries } = recordRoleAssessmentTable();

    await add({
      database,
      settings: ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
      exercises: [COMPLETE_VOICE_CALL_EXERCISE],
      intent: RoleAssessmentCreateIntent.Publish,
    });

    expect(insertOf(queries())?.values[0]).toMatchObject({
      status: RoleAssessmentStatus.Active,
    });
  });

  test("refuses to publish a scenario with no time limit, writing nothing", async () => {
    const { database, queries } = recordRoleAssessmentTable();

    await expect(
      add({
        database,
        settings: {
          ...ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
          timeLimitMinutes: null,
        },
        exercises: [COMPLETE_VOICE_CALL_EXERCISE],
        intent: RoleAssessmentCreateIntent.Publish,
      }),
    ).rejects.toBeInstanceOf(RoleAssessmentNotActiveError);
    expect(insertOf(queries())).toBeUndefined();
  });

  test("keeps only the evals a simulation allows", async () => {
    const { database, queries } = recordRoleAssessmentTable();

    await add({
      database,
      settings: SIMULATION_SETTINGS_WITH_EVERY_EVAL,
      exercises: [COMPLETE_VOICE_CALL_EXERCISE],
    });

    expect(insertOf(queries())?.values[0]).toMatchObject({
      enabledEvals: Object.values(AssessmentEval).filter((entry) =>
        ASSESSMENT_KIND_POLICIES[AssessmentKind.Simulation].evals.includes(
          entry,
        ),
      ),
    });
  });

  test("refuses a simulation while the kind is switched off, writing nothing", async () => {
    simulationKindFlag.isEnabled = false;
    const { database, queries } = recordRoleAssessmentTable();

    await expect(
      add({
        database,
        settings: ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
        exercises: [COMPLETE_VOICE_CALL_EXERCISE],
      }),
    ).rejects.toBeInstanceOf(SimulationUnavailableError);
    expect(insertOf(queries())).toBeUndefined();
  });

  test("still adds a coding task while the simulation kind is switched off", async () => {
    simulationKindFlag.isEnabled = false;
    const { database, queries } = recordRoleAssessmentTable();

    await add({
      database,
      settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      exercises: null,
    });

    expect(insertOf(queries())?.values[0]).toMatchObject({
      kind: AssessmentKind.Code,
    });
  });

  test("refuses a simulation with no scenario, writing nothing", async () => {
    const { database, queries } = recordRoleAssessmentTable();

    await expect(
      add({
        database,
        settings: ROLE_ASSESSMENT_SIMULATION_DEFAULT_SETTINGS,
        exercises: null,
      }),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(insertOf(queries())).toBeUndefined();
  });

  test("refuses a scenario on a coding task, writing nothing", async () => {
    const { database, queries } = recordRoleAssessmentTable();

    await expect(
      add({
        database,
        settings: ROLE_ASSESSMENT_DEFAULT_SETTINGS,
        exercises: [COMPLETE_VOICE_CALL_EXERCISE],
      }),
    ).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(insertOf(queries())).toBeUndefined();
  });
});
