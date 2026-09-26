import { describe, expect, test } from "vitest";
import { WORKBENCH_TELEMETRY_LATE_GRACE_MS } from "@/lib/constants/workbench";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { isTelemetryIngestOpen } from "@/lib/helpers/workbench/is-telemetry-ingest-open";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SUBMITTED_AT = new Date("2026-09-10T12:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isTelemetryIngestOpen", () => {
  test("an assessment in progress is always open", () => {
    expect(
      isTelemetryIngestOpen({
        status: AssessmentStatus.InProgress,
        submittedAt: null,
        closedAt: null,
        receivedAt: SUBMITTED_AT,
      }),
    ).toBe(true);
  });

  test("a submitted assessment stays open through the grace period", () => {
    expect(
      isTelemetryIngestOpen({
        status: AssessmentStatus.Submitted,
        submittedAt: SUBMITTED_AT,
        closedAt: null,
        receivedAt: new Date(
          SUBMITTED_AT.getTime() + WORKBENCH_TELEMETRY_LATE_GRACE_MS,
        ),
      }),
    ).toBe(true);
  });

  test("a submitted assessment closes once the grace period has passed", () => {
    expect(
      isTelemetryIngestOpen({
        status: AssessmentStatus.Submitted,
        submittedAt: SUBMITTED_AT,
        closedAt: null,
        receivedAt: new Date(
          SUBMITTED_AT.getTime() + WORKBENCH_TELEMETRY_LATE_GRACE_MS + 1,
        ),
      }),
    ).toBe(false);
  });

  test("the grace runs from whichever of submit and close came later", () => {
    const closedAt = new Date(SUBMITTED_AT.getTime() + 60 * 60 * 1000);

    expect(
      isTelemetryIngestOpen({
        status: AssessmentStatus.Expired,
        submittedAt: SUBMITTED_AT,
        closedAt,
        receivedAt: new Date(closedAt.getTime() + 60_000),
      }),
    ).toBe(true);
  });

  test.each([AssessmentStatus.Accepted, AssessmentStatus.Ready])(
    "an assessment that never started (%s) is closed",
    (status) => {
      expect(
        isTelemetryIngestOpen({
          status,
          submittedAt: null,
          closedAt: null,
          receivedAt: SUBMITTED_AT,
        }),
      ).toBe(false);
    },
  );
});
