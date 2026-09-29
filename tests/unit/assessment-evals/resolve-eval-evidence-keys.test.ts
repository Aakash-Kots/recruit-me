import { describe, expect, test, vi } from "vitest";
import {
  ObservedActivity,
  RecordingObservationScope,
} from "@/lib/enums/recording-observations";
import {
  assessment,
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentCommit,
  assessmentEvalRun,
  assessmentPullRequest,
  assessmentRecordingObservation,
  assessmentRepository,
  assessmentSessionEvent,
} from "@/server/db/schema";
import { resolveEvalEvidenceKeys } from "@/server/services/assessment-evals/resolve-eval-evidence-keys";
import {
  fakeCopilotDatabase,
  renderCondition,
} from "../copilot/_fake-copilot-database";
import {
  observation,
  step,
} from "../recording-observations/_stored-observation-fixtures";
import { shaOf } from "./_engineering-process-fixtures";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asmt_1";

const RECORDING_RUN_ID = "run_ow";

const MILESTONE_ROW = {
  invitedAt: new Date(Date.UTC(2026, 8, 25)),
  acceptedAt: new Date(Date.UTC(2026, 8, 25, 1)),
  startBy: null,
  startedAt: null,
  dueAt: null,
  submittedAt: new Date(Date.UTC(2026, 8, 27)),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveEvalEvidenceKeys", () => {
  test("returns every key that names no evidence of the assessment", async () => {
    const fake = fakeCopilotDatabase(
      new Map<unknown, unknown[]>([
        [assessmentCommit, [{ sha: shaOf("a") }]],
        [assessmentPullRequest, [{ number: 3 }]],
        [assessment, [MILESTONE_ROW]],
        [assessmentSessionEvent, [{ id: "evt_1" }]],
        [assessmentAgentMessage, [{ agentSessionId: "ses_1", ordinal: 2 }]],
      ]),
    );

    const unresolved = await resolveEvalEvidenceKeys({
      assessmentId: ASSESSMENT_ID,
      keys: [
        `C:${shaOf("a")}`,
        `C:${shaOf("b")}`,
        "P:3",
        "P:99",
        "T:submitted",
        "T:started",
        "E:evt_1",
        "M:ses_1#2",
        "M:ses_1#5",
        "P:abc",
      ],
      database: fake.database,
    });

    expect(unresolved).toEqual([
      `C:${shaOf("b")}`,
      "P:99",
      "T:started",
      "M:ses_1#5",
      "P:abc",
    ]);
  });

  test("scopes every lookup to the assessment or its repository", async () => {
    const fake = fakeCopilotDatabase(new Map());

    await resolveEvalEvidenceKeys({
      assessmentId: ASSESSMENT_ID,
      keys: [`C:${shaOf("a")}`, "P:3", "T:started", "E:evt_1", "M:ses_1#2"],
      database: fake.database,
    });

    expect(fake.queries.map((query) => query.from)).toEqual([
      assessmentCommit,
      assessmentPullRequest,
      assessment,
      assessmentSessionEvent,
      assessmentAgentMessage,
    ]);
    expect(fake.queries[0]?.joins).toEqual([assessmentRepository]);
    expect(fake.queries[1]?.joins).toEqual([assessmentRepository]);
    expect(fake.queries[4]?.joins).toEqual([assessmentAgentSession]);
    for (const query of fake.queries) {
      expect(renderCondition(query.where).params).toContain(ASSESSMENT_ID);
    }
  });

  test("queries nothing for keys of kinds that were not cited", async () => {
    const fake = fakeCopilotDatabase(new Map());

    const unresolved = await resolveEvalEvidenceKeys({
      assessmentId: ASSESSMENT_ID,
      keys: ["X:1"],
      database: fake.database,
    });

    expect(unresolved).toEqual(["X:1"]);
    expect(fake.queries).toEqual([]);
  });

  test("resolves recording moments against the observed-workflow run's stored windows", async () => {
    const window = observation({
      ordinal: 1,
      start: 0,
      end: 600,
      steps: [step({ key: "O:1.1", start: 0, end: 60, activity: ObservedActivity.EditingCode })],
    });
    const fake = fakeCopilotDatabase(
      new Map<unknown, unknown[]>([
        [assessmentEvalRun, [{ id: RECORDING_RUN_ID, attempt: 2 }]],
        [
          assessmentRecordingObservation,
          [{ scope: RecordingObservationScope.Window, observation: window }],
        ],
      ]),
    );

    const unresolved = await resolveEvalEvidenceKeys({
      assessmentId: ASSESSMENT_ID,
      keys: ["O:1.1", "O:1.2", "O:0.1"],
      recordingRunId: RECORDING_RUN_ID,
      database: fake.database,
    });

    expect(unresolved).toEqual(["O:1.2", "O:0.1"]);
    const runCondition = renderCondition(fake.queries[0]?.where).params;
    expect(runCondition).toContain(ASSESSMENT_ID);
    expect(runCondition).toContain(RECORDING_RUN_ID);
    expect(renderCondition(fake.queries[1]?.where).params).toEqual([RECORDING_RUN_ID, 2]);
  });
});
