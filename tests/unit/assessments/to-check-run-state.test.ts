import { describe, expect, test } from "vitest";
import { CheckRunConclusion, CheckRunStatus } from "@/lib/enums/assessments";
import {
  toCheckRunConclusion,
  toCheckRunStatus,
  toStoredCheckRunConclusion,
  toStoredCheckRunStatus,
} from "@/lib/helpers/assessments/to-check-run-state";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCheckRunStatus", () => {
  test.each([
    ["queued", CheckRunStatus.Queued],
    ["in_progress", CheckRunStatus.InProgress],
    ["completed", CheckRunStatus.Completed],
    ["COMPLETED", CheckRunStatus.Completed],
  ])("reads %s as %s", (value, expected) => {
    expect(toCheckRunStatus(value)).toBe(expected);
  });

  test.each([["waiting"], ["requested"], ["pending"]])(
    "collapses %s to queued",
    (value) => {
      expect(toCheckRunStatus(value)).toBe(CheckRunStatus.Queued);
    },
  );

  test("falls back to queued for a status GitHub has since added", () => {
    expect(toCheckRunStatus("something_new")).toBe(CheckRunStatus.Queued);
  });
});

describe("toCheckRunConclusion", () => {
  test.each([
    ["success", CheckRunConclusion.Success],
    ["failure", CheckRunConclusion.Failure],
    ["TIMED_OUT", CheckRunConclusion.TimedOut],
    ["skipped", CheckRunConclusion.Skipped],
    ["stale", CheckRunConclusion.Stale],
  ])("reads %s as %s", (value, expected) => {
    expect(toCheckRunConclusion(value)).toBe(expected);
  });

  test("reads a startup failure as a failure", () => {
    expect(toCheckRunConclusion("startup_failure")).toBe(
      CheckRunConclusion.Failure,
    );
  });

  test("reads a run with no conclusion yet as having none", () => {
    expect(toCheckRunConclusion(null)).toBeNull();
  });

  test("declines a conclusion the enum does not have", () => {
    expect(toCheckRunConclusion("something_new")).toBeNull();
  });
});

describe("toStoredCheckRunStatus", () => {
  test("reads a stored status back", () => {
    expect(toStoredCheckRunStatus("in_progress")).toBe(CheckRunStatus.InProgress);
  });

  test("falls back to queued for a value the enum no longer has", () => {
    expect(toStoredCheckRunStatus("retired")).toBe(CheckRunStatus.Queued);
  });
});

describe("toStoredCheckRunConclusion", () => {
  test("reads a stored conclusion back", () => {
    expect(toStoredCheckRunConclusion("neutral")).toBe(CheckRunConclusion.Neutral);
  });

  test("reads a stored null back as none", () => {
    expect(toStoredCheckRunConclusion(null)).toBeNull();
  });
});
