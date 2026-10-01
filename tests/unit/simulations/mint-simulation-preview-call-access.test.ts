import { subDays } from "date-fns";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import {
  SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY,
  SIMULATION_PREVIEW_EXERCISE_ID,
} from "@/lib/constants/simulations";
import {
  SimulationCallTokenPurpose,
  SimulationConversationPurpose,
} from "@/lib/enums/simulations";
import { AssessmentKindMismatchError } from "@/lib/errors/assessments";
import { OrganizationRoleRequiredError } from "@/lib/errors/organizations";
import { RoleAssessmentNotFoundError } from "@/lib/errors/roles";
import { SimulationPreviewCapReachedError } from "@/lib/errors/simulations";
import { verifyHmacToken } from "@/lib/helpers/common/hmac-token";
import { hashSimulationExercise } from "@/lib/helpers/simulations/hash-simulation-exercise";
import {
  simulationCallTokenPayloadSchema,
  type VoiceCallExercise,
} from "@/lib/schemas";
import { mintSimulationPreviewCallAccess } from "@/server/services/simulations/mint-simulation-preview-call-access";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
  withRecordedTransaction,
} from "../_recording-database";
import {
  buildRoleAssessmentRow,
  buildSimulationRoleAssessmentRow,
  COMPLETE_VOICE_CALL_EXERCISE,
} from "../roles/_build-role-assessment-row";

const {
  assertOrganizationRoleMock,
  lockRoleAssessmentForOrganizationMock,
  TEST_ENV,
} = vi.hoisted(() => ({
  assertOrganizationRoleMock: vi.fn(),
  lockRoleAssessmentForOrganizationMock: vi.fn(),
  TEST_ENV: {
    NEXT_PUBLIC_API_URL: "https://api.kismet.test",
    BETTER_AUTH_SECRET: "test-better-auth-secret",
  },
}));

vi.mock("@/env", () => ({ env: TEST_ENV }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-role", () => ({
  assertOrganizationRole: assertOrganizationRoleMock,
}));
vi.mock("@/server/services/roles/helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/services/roles/helpers")>()),
  lockRoleAssessmentForOrganization: lockRoleAssessmentForOrganizationMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PreviewInput = {
  /** Preview calls the organization has made in the last 24 hours. */
  callsToday: number;
  exercise?: VoiceCallExercise;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORGANIZATION_ID = "org_1";
const USER_ID = "usr_manager";
const ROLE_ASSESSMENT_ID = "ra_1";
const PREVIEW_CONVERSATION_ID = "conv_preview";
const NOW = new Date("2026-10-01T09:00:00.000Z");
const LAST_EDITED_AT = new Date("2026-09-30T17:00:00.000Z");

// The editor's unsaved draft, which the call hears instead of the saved row.
const DRAFT_EXERCISE: VoiceCallExercise = {
  ...COMPLETE_VOICE_CALL_EXERCISE,
  title: `${COMPLETE_VOICE_CALL_EXERCISE.title} (draft)`,
};

const LOCKED_SIMULATION = buildSimulationRoleAssessmentRow({
  id: ROLE_ASSESSMENT_ID,
  organizationId: ORGANIZATION_ID,
  updatedAt: LAST_EDITED_AT,
});

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function preview({ callsToday, exercise = DRAFT_EXERCISE }: PreviewInput) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Select) {
      return [{ calls: callsToday }];
    }
    if (query.operation === RecordedOperation.Insert) {
      return [{ id: PREVIEW_CONVERSATION_ID }];
    }
    return [];
  });
  const result = mintSimulationPreviewCallAccess({
    organizationId: ORGANIZATION_ID,
    userId: USER_ID,
    roleAssessmentId: ROLE_ASSESSMENT_ID,
    exercise,
    now: NOW,
    database: withRecordedTransaction(recording.database),
  });
  return { result, queries: recording.queries };
}

function writes(queries: readonly RecordedQuery[]) {
  return queries.filter(
    (query) =>
      query.operation === RecordedOperation.Insert ||
      query.operation === RecordedOperation.Update,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mintSimulationPreviewCallAccess", () => {
  beforeEach(() => {
    assertOrganizationRoleMock.mockReset().mockResolvedValue({});
    lockRoleAssessmentForOrganizationMock
      .mockReset()
      .mockResolvedValue(LOCKED_SIMULATION);
  });

  test("opens a preview conversation on the draft and mints a preview token", async () => {
    const { result, queries } = preview({ callsToday: 0 });

    const access = await result;
    expect(access).toEqual({
      conversationId: PREVIEW_CONVERSATION_ID,
      wsUrl: "wss://api.kismet.test/api/simulations/call",
      token: expect.any(String),
    });
    await expect(
      verifyHmacToken({
        token: access.token,
        accessSecret: TEST_ENV.BETTER_AUTH_SECRET,
        schema: simulationCallTokenPayloadSchema,
      }),
    ).resolves.toMatchObject({
      purpose: SimulationCallTokenPurpose.Preview,
      conversationId: PREVIEW_CONVERSATION_ID,
      userId: USER_ID,
    });

    const insert = queries().find(
      (query) => query.operation === RecordedOperation.Insert,
    );
    expect(insert?.table).toBe("simulation_conversation");
    expect(insert?.values[0]).toMatchObject({
      organizationId: ORGANIZATION_ID,
      assessmentId: null,
      roleAssessmentId: ROLE_ASSESSMENT_ID,
      exerciseId: SIMULATION_PREVIEW_EXERCISE_ID,
      purpose: SimulationConversationPurpose.Preview,
      createdByUserId: USER_ID,
      scenarioSnapshot: DRAFT_EXERCISE,
    });
  });

  test("stamps the draft's hash as last tested, keeping the last-edited time", async () => {
    const { result, queries } = preview({ callsToday: 0 });

    await result;
    const update = queries().find(
      (query) => query.operation === RecordedOperation.Update,
    );
    expect(update?.table).toBe("role_assessment");
    expect(update?.set).toEqual({
      exercisesLastTestedHash: await hashSimulationExercise(DRAFT_EXERCISE),
      updatedAt: LAST_EDITED_AT,
    });
    expect(update && toWhereParams(update)).toEqual([ROLE_ASSESSMENT_ID]);
  });

  test("counts only this organization's preview calls from the last 24 hours", async () => {
    const { result, queries } = preview({ callsToday: 0 });

    await result;
    const [count] = queries();
    expect(count?.operation).toBe(RecordedOperation.Select);
    expect(count?.table).toBe("simulation_conversation");
    expect(count && toWhereParams(count)).toEqual([
      ORGANIZATION_ID,
      SimulationConversationPurpose.Preview,
      subDays(NOW, 1).toISOString(),
    ]);
  });

  test("one call under the daily cap still goes through", async () => {
    const { result } = preview({
      callsToday: SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY - 1,
    });

    await expect(result).resolves.toMatchObject({
      conversationId: PREVIEW_CONVERSATION_ID,
    });
  });

  test.each([
    SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY,
    SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY + 1,
  ])(
    "with %i calls today the cap refuses, naming the limit, and writes nothing",
    async (callsToday) => {
      const { result, queries } = preview({ callsToday });

      const error = await result.catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(SimulationPreviewCapReachedError);
      expect((error as Error).message).toContain(
        String(SIMULATION_PREVIEW_CALLS_PER_ORG_PER_DAY),
      );
      expect(writes(queries())).toEqual([]);
    },
  );

  test("asks for a manager role before anything else", async () => {
    assertOrganizationRoleMock.mockRejectedValue(
      new OrganizationRoleRequiredError(),
    );
    const { result, queries } = preview({ callsToday: 0 });

    await expect(result).rejects.toBeInstanceOf(OrganizationRoleRequiredError);
    expect(assertOrganizationRoleMock).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: ORGANIZATION_ID,
        userId: USER_ID,
        allowedRoles: ORGANIZATION_MANAGER_ROLES,
      }),
    );
    expect(lockRoleAssessmentForOrganizationMock).not.toHaveBeenCalled();
    expect(queries()).toEqual([]);
  });

  test("a role assessment outside the organization reads as not found", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue(null);
    const { result, queries } = preview({ callsToday: 0 });

    await expect(result).rejects.toBeInstanceOf(RoleAssessmentNotFoundError);
    expect(queries()).toEqual([]);
  });

  test("a coding take-home has no Test call", async () => {
    lockRoleAssessmentForOrganizationMock.mockResolvedValue(
      buildRoleAssessmentRow({ id: ROLE_ASSESSMENT_ID }),
    );
    const { result, queries } = preview({ callsToday: 0 });

    await expect(result).rejects.toBeInstanceOf(AssessmentKindMismatchError);
    expect(queries()).toEqual([]);
  });
});
