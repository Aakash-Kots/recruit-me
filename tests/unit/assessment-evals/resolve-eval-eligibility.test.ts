import { describe, expect, test } from "vitest";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { AssessmentRecordingConsentVersion } from "@/lib/enums/assessment-recordings";
import { resolveEvalEligibility } from "@/lib/helpers/assessment-evals/resolve-eval-eligibility";
import type { EvalEligibilityInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const BASE_INPUT: EvalEligibilityInput = {
  eval: AssessmentEval.CodeQuality,
  environment: AssessmentEnvironment.Local,
  headSha: "b".repeat(40),
  baselineSha: "a".repeat(40),
  screenRecordingRequired: false,
  recordingConsentVersion: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveEvalEligibility", () => {
  test("skips every eval when the head is the baseline", () => {
    for (const evalKey of Object.values(AssessmentEval)) {
      expect(
        resolveEvalEligibility({
          ...BASE_INPUT,
          eval: evalKey,
          headSha: BASE_INPUT.baselineSha ?? "",
        }),
      ).toEqual({
        status: AssessmentEvalRunStatus.Skipped,
        reason: AssessmentEvalSettleReason.EmptySubmission,
      });
    }
  });

  test("makes code quality not assessable without a baseline", () => {
    expect(
      resolveEvalEligibility({ ...BASE_INPUT, baselineSha: null }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.NoBaseline,
    });
  });

  test("makes engineering process not assessable without a baseline", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.EngineeringProcess,
        baselineSha: null,
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.NoBaseline,
    });
  });

  test.each([AssessmentEval.AiCollaboration, AssessmentEval.Runnability])(
    "leaves %s pending without a baseline",
    (evalKey) => {
      expect(
        resolveEvalEligibility({
          ...BASE_INPUT,
          eval: evalKey,
          environment: AssessmentEnvironment.OwnHarness,
          baselineSha: null,
        }),
      ).toEqual({ status: AssessmentEvalRunStatus.Pending });
    },
  );

  test("makes AI collaboration not assessable on a local assessment", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.AiCollaboration,
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.LocalEnvironment,
    });
  });

  test.each([AssessmentEnvironment.Workbench, AssessmentEnvironment.OwnHarness])(
    "leaves AI collaboration pending on a %s assessment",
    (environment) => {
      expect(
        resolveEvalEligibility({
          ...BASE_INPUT,
          eval: AssessmentEval.AiCollaboration,
          environment,
        }),
      ).toEqual({ status: AssessmentEvalRunStatus.Pending });
    },
  );

  test("skips an empty local AI-collaboration submission rather than calling it local", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.AiCollaboration,
        headSha: BASE_INPUT.baselineSha ?? "",
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.Skipped,
      reason: AssessmentEvalSettleReason.EmptySubmission,
    });
  });

  test("makes observed workflow not assessable on an unrecorded assessment", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.ObservedWorkflow,
        recordingConsentVersion: AssessmentRecordingConsentVersion.V2,
      }),
    ).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.NoRecording,
    });
  });

  test.each([null, AssessmentRecordingConsentVersion.V1])(
    "makes observed workflow not assessable under consent version %s",
    (recordingConsentVersion) => {
      expect(
        resolveEvalEligibility({
          ...BASE_INPUT,
          eval: AssessmentEval.ObservedWorkflow,
          screenRecordingRequired: true,
          recordingConsentVersion,
        }),
      ).toEqual({
        status: AssessmentEvalRunStatus.NotAssessable,
        reason: AssessmentEvalSettleReason.RecordingConsentPredatesAnalysis,
      });
    },
  );

  test("leaves a recorded observed-workflow submission consented under V2 pending", () => {
    expect(
      resolveEvalEligibility({
        ...BASE_INPUT,
        eval: AssessmentEval.ObservedWorkflow,
        screenRecordingRequired: true,
        recordingConsentVersion: AssessmentRecordingConsentVersion.V2,
      }),
    ).toEqual({ status: AssessmentEvalRunStatus.Pending });
  });

  test("leaves a submission with work in it pending", () => {
    expect(resolveEvalEligibility(BASE_INPUT)).toEqual({
      status: AssessmentEvalRunStatus.Pending,
    });
  });
});
