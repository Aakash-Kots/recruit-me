import { beforeEach, describe, expect, test, vi } from "vitest";
import { MODEL_SIMULATION_VOICE } from "@/lib/constants/models";
import {
  SIMULATION_CALL_TOKEN_AUDIENCE,
  SIMULATION_PERSONA_PROMPT_VERSION,
  SIMULATION_VOICE_PROVIDER_NAMES,
} from "@/lib/constants/simulations";
import {
  AssessmentEnvironment,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  SimulationAudioOutput,
  SimulationCallTokenPurpose,
  SimulationConversationEventKind,
  SimulationConversationPurpose,
  SimulationConversationStatus,
  SimulationVoiceProvider,
} from "@/lib/enums/simulations";
import {
  AssessmentKindMismatchError,
  AssessmentNotFoundError,
} from "@/lib/errors/assessments";
import {
  SimulationCallEndedError,
  SimulationCallNotLiveError,
  SimulationExerciseNotFoundError,
} from "@/lib/errors/simulations";
import { verifyHmacToken } from "@/lib/helpers/common/hmac-token";
import { simulationCallTokenPayloadSchema } from "@/lib/schemas";
import type { SimulationCallAccess } from "@/lib/types/simulations";
import { mintSimulationCallAccess } from "@/server/services/simulations/mint-simulation-call-access";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  withRecordedTransaction,
} from "../_recording-database";
import { COMPLETE_VOICE_CALL_EXERCISE } from "../roles/_build-role-assessment-row";

const { findAssessmentForCandidateMock, TEST_ENV } = vi.hoisted(() => ({
  findAssessmentForCandidateMock: vi.fn(),
  TEST_ENV: {
    NEXT_PUBLIC_API_URL: "https://api.kismet.test",
    BETTER_AUTH_SECRET: "test-better-auth-secret",
  },
}));

vi.mock("@/env", () => ({ env: TEST_ENV }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessments/helpers", () => ({
  findAssessmentForCandidate: findAssessmentForCandidateMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoredConversation = {
  id: string;
  exerciseId: string;
  status: SimulationConversationStatus;
};

type FakeCallDatabaseInput = {
  /** Conversations already on the table, keyed by nothing but their exercise. */
  existing?: readonly StoredConversation[];
};

type MintInput = {
  audioOutput?: SimulationAudioOutput | null;
  exerciseId?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_ID = "usr_candidate";
const ASSESSMENT_ID = "asm_simulation";
const ORGANIZATION_ID = "org_1";
const ROLE_ASSESSMENT_ID = "ra_1";
const EXERCISE_ID = COMPLETE_VOICE_CALL_EXERCISE.id;
const EXPECTED_WS_URL = "wss://api.kismet.test/api/simulations/call";

const IN_PROGRESS_SIMULATION = {
  id: ASSESSMENT_ID,
  organizationId: ORGANIZATION_ID,
  roleAssessmentId: ROLE_ASSESSMENT_ID,
  status: AssessmentStatus.InProgress,
  kind: AssessmentKind.Simulation,
  environment: null,
  exercises: [COMPLETE_VOICE_CALL_EXERCISE],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Mimics the per-exercise unique index: a second insert for the same exercise
// conflicts and returns nothing, and the follow-up select finds the stored row.
function createFakeCallDatabase({ existing = [] }: FakeCallDatabaseInput = {}) {
  let conversations: readonly StoredConversation[] = existing;
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (
      query.operation === RecordedOperation.Insert &&
      query.table === "simulation_conversation"
    ) {
      const [values] = query.values;
      const exerciseId = String(values?.exerciseId);
      if (conversations.some((row) => row.exerciseId === exerciseId)) return [];
      const created: StoredConversation = {
        id: `conv_${conversations.length + 1}`,
        exerciseId,
        status: SimulationConversationStatus.Pending,
      };
      conversations = [...conversations, created];
      return [created];
    }
    if (query.operation === RecordedOperation.Select) return [...conversations];
    return [];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function mintWith(
  fake: ReturnType<typeof createFakeCallDatabase>,
  {
    audioOutput = SimulationAudioOutput.Headphones,
    exerciseId = EXERCISE_ID,
  }: MintInput = {},
) {
  return mintSimulationCallAccess({
    userId: USER_ID,
    assessmentId: ASSESSMENT_ID,
    exerciseId,
    audioOutput,
    database: fake.database,
  });
}

function verifyClaims(access: SimulationCallAccess) {
  return verifyHmacToken({
    token: access.token,
    accessSecret: TEST_ENV.BETTER_AUTH_SECRET,
    schema: simulationCallTokenPayloadSchema,
  });
}

function eventInserts(queries: readonly RecordedQuery[]) {
  return queries.filter(
    (query) =>
      query.operation === RecordedOperation.Insert &&
      query.table === "simulation_conversation_event",
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mintSimulationCallAccess", () => {
  beforeEach(() => {
    findAssessmentForCandidateMock
      .mockReset()
      .mockResolvedValue(IN_PROGRESS_SIMULATION);
  });

  test("the first dial creates the conversation and mints a token for it", async () => {
    const fake = createFakeCallDatabase();

    const access = await mintWith(fake);

    expect(access).toEqual({
      conversationId: "conv_1",
      wsUrl: EXPECTED_WS_URL,
      token: expect.any(String),
    });
    await expect(verifyClaims(access)).resolves.toMatchObject({
      aud: SIMULATION_CALL_TOKEN_AUDIENCE,
      purpose: SimulationCallTokenPurpose.Assessment,
      conversationId: "conv_1",
      userId: USER_ID,
    });
    expect(findAssessmentForCandidateMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER_ID, assessmentId: ASSESSMENT_ID }),
    );
  });

  test("the created row pins the attempt, the exercise and the runtime it runs on", async () => {
    const fake = createFakeCallDatabase();

    await mintWith(fake);

    const [insert] = fake.queries();
    expect(insert?.table).toBe("simulation_conversation");
    expect(insert?.values).toEqual([
      {
        organizationId: ORGANIZATION_ID,
        assessmentId: ASSESSMENT_ID,
        roleAssessmentId: ROLE_ASSESSMENT_ID,
        exerciseId: EXERCISE_ID,
        purpose: SimulationConversationPurpose.Assessment,
        audioOutput: SimulationAudioOutput.Headphones,
        createdByUserId: USER_ID,
        provider: SimulationVoiceProvider.GeminiLive,
        modelId: MODEL_SIMULATION_VOICE,
        voice:
          SIMULATION_VOICE_PROVIDER_NAMES[
            COMPLETE_VOICE_CALL_EXERCISE.persona.voice
          ],
        promptVersion: SIMULATION_PERSONA_PROMPT_VERSION,
        scenarioSnapshot: COMPLETE_VOICE_CALL_EXERCISE,
      },
    ]);
  });

  test("a second dial rejoins the same conversation rather than creating another", async () => {
    const fake = createFakeCallDatabase();

    const first = await mintWith(fake);
    const second = await mintWith(fake, {
      audioOutput: SimulationAudioOutput.Speakers,
    });

    expect(second.conversationId).toBe(first.conversationId);
    await expect(verifyClaims(second)).resolves.toMatchObject({
      conversationId: first.conversationId,
    });
    const conversationInserts = fake
      .queries()
      .filter(
        (query) =>
          query.operation === RecordedOperation.Insert &&
          query.table === "simulation_conversation",
      );
    // The second insert hits the unique index and returns nothing.
    expect(conversationInserts).toHaveLength(2);
    const lookups = fake
      .queries()
      .filter((query) => query.operation === RecordedOperation.Select);
    expect(lookups).toHaveLength(1);
  });

  test("the headphones answer is recorded once, by the dial that creates the call", async () => {
    const fake = createFakeCallDatabase();

    await mintWith(fake);
    await mintWith(fake, { audioOutput: SimulationAudioOutput.Speakers });

    const events = eventInserts(fake.queries());
    expect(events).toHaveLength(1);
    expect(events[0]?.values).toEqual([
      {
        conversationId: "conv_1",
        kind: SimulationConversationEventKind.AudioOutputDeclared,
        atMs: 0,
        payload: { audioOutput: SimulationAudioOutput.Headphones },
      },
    ]);
  });

  test("a skipped headphones answer records no event", async () => {
    const fake = createFakeCallDatabase();

    await mintWith(fake, { audioOutput: null });

    expect(eventInserts(fake.queries())).toEqual([]);
    expect(fake.queries()[0]?.values[0]).toMatchObject({ audioOutput: null });
  });

  test("a live call can be rejoined after a reload", async () => {
    const fake = createFakeCallDatabase({
      existing: [
        {
          id: "conv_live",
          exerciseId: EXERCISE_ID,
          status: SimulationConversationStatus.Live,
        },
      ],
    });

    await expect(mintWith(fake)).resolves.toMatchObject({
      conversationId: "conv_live",
    });
  });

  test("a call that already ended cannot be redialled", async () => {
    const fake = createFakeCallDatabase({
      existing: [
        {
          id: "conv_done",
          exerciseId: EXERCISE_ID,
          status: SimulationConversationStatus.Ended,
        },
      ],
    });

    await expect(mintWith(fake)).rejects.toBeInstanceOf(
      SimulationCallEndedError,
    );
  });

  test("an assessment the user does not own reads as not found", async () => {
    findAssessmentForCandidateMock.mockResolvedValue(null);
    const fake = createFakeCallDatabase();

    await expect(mintWith(fake)).rejects.toBeInstanceOf(
      AssessmentNotFoundError,
    );
    expect(fake.queries()).toEqual([]);
  });

  test("a coding assessment has no call", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...IN_PROGRESS_SIMULATION,
      kind: AssessmentKind.Code,
      environment: AssessmentEnvironment.Local,
    });
    const fake = createFakeCallDatabase();

    await expect(mintWith(fake)).rejects.toBeInstanceOf(
      AssessmentKindMismatchError,
    );
    expect(fake.queries()).toEqual([]);
  });

  test.each([
    AssessmentStatus.Ready,
    AssessmentStatus.Submitted,
    AssessmentStatus.Cancelled,
  ])("a simulation that is %s cannot be dialled", async (status) => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...IN_PROGRESS_SIMULATION,
      status,
    });
    const fake = createFakeCallDatabase();

    await expect(mintWith(fake)).rejects.toBeInstanceOf(
      SimulationCallNotLiveError,
    );
    expect(fake.queries()).toEqual([]);
  });

  test("an exercise outside the attempt's snapshot cannot be dialled", async () => {
    const fake = createFakeCallDatabase();

    await expect(
      mintWith(fake, { exerciseId: "ex_not_in_snapshot" }),
    ).rejects.toBeInstanceOf(SimulationExerciseNotFoundError);
    expect(fake.queries()).toEqual([]);
  });

  test("an attempt with no exercise snapshot cannot be dialled", async () => {
    findAssessmentForCandidateMock.mockResolvedValue({
      ...IN_PROGRESS_SIMULATION,
      exercises: null,
    });
    const fake = createFakeCallDatabase();

    await expect(mintWith(fake)).rejects.toBeInstanceOf(
      SimulationExerciseNotFoundError,
    );
  });
});
