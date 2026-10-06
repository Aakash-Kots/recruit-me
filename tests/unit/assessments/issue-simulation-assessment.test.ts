import { addDays } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { SIMULATION_SCENARIO_GAP_MESSAGES } from "@/lib/constants/simulations";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import {
  AssessmentFormat,
  AssessmentKind,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { RoleStatus } from "@/lib/enums/roles";
import { SimulationScenarioGap } from "@/lib/enums/simulations";
import {
  AssessmentKindMismatchError,
  SimulationUnavailableError,
} from "@/lib/errors/assessments";
import { SimulationScenarioIncompleteError } from "@/lib/errors/simulations";
import { buildBlankVoiceCallExercise } from "@/lib/helpers/simulations/build-blank-voice-call-exercise";
import type { VoiceCallExercise } from "@/lib/schemas";
import { issueAssessment } from "@/server/services/assessments/issue-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  withRecordedTransaction,
} from "../_recording-database";

const {
  kindFlags,
  assertOrganizationRoleMock,
  findRoleCandidateForOrganizationMock,
  findRoleForOrganizationMock,
  lockRoleAssessmentForOrganizationMock,
  readAssessmentSummariesMock,
} = vi.hoisted(() => ({
  kindFlags: {
    simulationEnabled: true,
    /** Overrides the simulation policy's evals when set. */
    simulationEvals: null as AssessmentEval[] | null,
  },
  assertOrganizationRoleMock: vi.fn(),
  findRoleCandidateForOrganizationMock: vi.fn(),
  findRoleForOrganizationMock: vi.fn(),
  lockRoleAssessmentForOrganizationMock: vi.fn(),
  readAssessmentSummariesMock: vi.fn(),
}));

// The flag is read from NODE_ENV once at load, and the simulation policy has no
// evals yet, so getters let each test flip both.
vi.mock("@/lib/constants/assessment-kinds", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/constants/assessment-kinds")>();
  const { AssessmentKind: Kind } = await import("@/lib/enums/assessments");
  const simulationPolicy = actual.ASSESSMENT_KIND_POLICIES[Kind.Simulation];
  return {
    ...actual,
    get SIMULATION_KIND_ENABLED() {
      return kindFlags.simulationEnabled;
    },
    ASSESSMENT_KIND_POLICIES: {
      ...actual.ASSESSMENT_KIND_POLICIES,
      [Kind.Simulation]: {
        ...simulationPolicy,
        get evals() {
          return kindFlags.simulationEvals ?? simulationPolicy.evals;
        },
      },
    },
  };
});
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
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "role_1";
const ROLE_ASSESSMENT_ID = "ra_simulation";

const TEMPLATE_EXERCISES = SIMULATION_SCENARIO_TEMPLATES.slice(0, 2).map(
  (template) => template.exercise,
);

// Code-only settings are left on to prove a simulation never pins them.
const HOSTED_SIMULATION = {
  id: ROLE_ASSESSMENT_ID,
  roleId: ROLE_ID,
  status: RoleAssessmentStatus.Active,
  version: 3,
  firstIssuedAt: new Date("2026-09-01T00:00:00Z"),
  kind: AssessmentKind.Simulation,
  format: AssessmentFormat.Timed,
  environment: null,
  timeLimitMinutes: 20,
  startWindowHours: 48,
  screenRecordingRequired: true,
  enabledEvals: [AssessmentEval.Code, AssessmentEval.AiCollaboration],
  aiKeyProviders: [AiKeyProvider.Anthropic],
  aiBudgetUsd: 25,
  deadlineDays: 5,
  expectedHours: 1,
  followUpEnabled: true,
  followUpWindowHours: 72,
  followUpQuestions: [{ prompt: "Why that offer?", suggestedMinutes: 5 }],
  exercises: TEMPLATE_EXERCISES,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The role assessment comes from the mocked lock; the only select reads the recipient's email.
function issue() {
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
    dueAt: null,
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

describe("issueAssessment on a job simulation", () => {
  beforeEach(() => {
    kindFlags.simulationEnabled = true;
    kindFlags.simulationEvals = null;
    assertOrganizationRoleMock.mockReset().mockResolvedValue(undefined);
    findRoleCandidateForOrganizationMock
      .mockReset()
      .mockResolvedValue({ roleId: ROLE_ID, candidateProfileId: "prof_1" });
    findRoleForOrganizationMock
      .mockReset()
      .mockResolvedValue({ id: ROLE_ID, status: RoleStatus.Open });
    lockRoleAssessmentForOrganizationMock
      .mockReset()
      .mockResolvedValue(HOSTED_SIMULATION);
    readAssessmentSummariesMock
      .mockReset()
      .mockResolvedValue([{ id: "asm_new" }]);
  });

  test("pins a timed, screen-recorded simulation with no environment, follow-up, AI keys or task type", async () => {
    const { result, queries } = issue();

    await expect(result).resolves.toEqual({ id: "asm_new" });
    const [attempt, invitation] = insertsOf(queries());
    expect(attempt?.table).toBe("assessment");
    expect(attempt?.values).toEqual([
      expect.objectContaining({
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        roleAssessmentVersion: 3,
        kind: AssessmentKind.Simulation,
        environment: null,
        format: AssessmentFormat.Timed,
        timeLimitMinutes: 20,
        startWindowHours: 48,
        screenRecordingRequired: true,
        aiKeyProviders: [],
        aiBudgetUsd: null,
        followUpQuestions: null,
        followUpWindowHours: null,
        codeTaskType: null,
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

  test("records the screen even when the role assessment's own flag is off", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_SIMULATION,
      screenRecordingRequired: false,
    });
    const { result, queries } = issue();

    await result;
    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({
      screenRecordingRequired: true,
    });
  });

  test("pins no evals while a simulation's kind policy allows none", async () => {
    const { result, queries } = issue();

    await result;
    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({ evals: [] });
  });

  test("pins the enabled evals intersected with the kind policy", async () => {
    kindFlags.simulationEvals = [
      AssessmentEval.AiCollaboration,
      AssessmentEval.EngineeringProcess,
    ];
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_SIMULATION,
      enabledEvals: [AssessmentEval.Code, AssessmentEval.AiCollaboration],
    });
    const { result, queries } = issue();

    await result;
    expect(insertsOf(queries())[0]?.values[0]).toMatchObject({
      evals: [AssessmentEval.AiCollaboration],
    });
  });

  test("pins every exercise with a freshly minted id, leaving the rest as written", async () => {
    const { result, queries } = issue();

    await result;
    const pinned = insertsOf(queries())[0]?.values[0]?.exercises;
    expect(pinned).toEqual(
      TEMPLATE_EXERCISES.map((exercise) => ({
        ...exercise,
        id: expect.any(String),
      })),
    );
    const pinnedIds = (pinned as VoiceCallExercise[]).map(
      (exercise) => exercise.id,
    );
    const hostedIds = TEMPLATE_EXERCISES.map((exercise) => exercise.id);
    expect(new Set(pinnedIds).size).toBe(pinnedIds.length);
    expect(pinnedIds.some((id) => hostedIds.includes(id))).toBe(false);
  });

  test("two issues of the same simulation pin different exercise ids", async () => {
    const first = issue();
    await first.result;
    const second = issue();
    await second.result;

    const [firstExercise] = insertsOf(first.queries())[0]?.values[0]
      ?.exercises as VoiceCallExercise[];
    const [secondExercise] = insertsOf(second.queries())[0]?.values[0]
      ?.exercises as VoiceCallExercise[];
    expect(firstExercise?.id).not.toBe(secondExercise?.id);
  });

  test("refuses while the simulation kind is switched off, writing nothing", async () => {
    kindFlags.simulationEnabled = false;
    const { result, queries } = issue();

    await expect(result).rejects.toBeInstanceOf(SimulationUnavailableError);
    expect(queries()).toEqual([]);
  });

  test("refuses an exercise with blocking gaps, naming the first", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_SIMULATION,
      exercises: [buildBlankVoiceCallExercise()],
    });
    const { result, queries } = issue();

    await expect(result).rejects.toThrow(
      new SimulationScenarioIncompleteError(
        SIMULATION_SCENARIO_GAP_MESSAGES[SimulationScenarioGap.Title],
      ),
    );
    expect(queries()).toEqual([]);
  });

  test("refuses a complete exercise whose call leaves no time to read", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_SIMULATION,
      timeLimitMinutes: 10,
    });
    const { result, queries } = issue();

    await expect(result).rejects.toBeInstanceOf(
      SimulationScenarioIncompleteError,
    );
    expect(queries()).toEqual([]);
  });

  test("refuses a simulation row that carries no exercises", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue({
      ...HOSTED_SIMULATION,
      exercises: null,
    });
    const { result, queries } = issue();

    await expect(result).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(queries()).toEqual([]);
  });
});
