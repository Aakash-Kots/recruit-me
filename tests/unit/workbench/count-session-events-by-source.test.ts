import { describe, expect, test } from "vitest";
import {
  AssessmentSessionEventKind,
  SessionEventSource,
} from "@/lib/enums/workbench";
import { countSessionEventsBySource } from "@/lib/helpers/workbench/count-session-events-by-source";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("countSessionEventsBySource", () => {
  test("sums every kind a source accounts for", () => {
    expect(
      countSessionEventsBySource([
        {
          source: SessionEventSource.Server,
          kind: AssessmentSessionEventKind.SandboxCreated,
          count: 2,
        },
        {
          source: SessionEventSource.Server,
          kind: AssessmentSessionEventKind.SandboxPaused,
          count: 5,
        },
        {
          source: SessionEventSource.Daemon,
          kind: AssessmentSessionEventKind.SandboxBooted,
          count: 1,
        },
      ]),
    ).toEqual({
      [SessionEventSource.Browser]: 0,
      [SessionEventSource.Daemon]: 1,
      [SessionEventSource.Server]: 7,
      [SessionEventSource.Harness]: 0,
    });
  });

  test("no events counts every source as zero", () => {
    expect(countSessionEventsBySource([])).toEqual({
      [SessionEventSource.Browser]: 0,
      [SessionEventSource.Daemon]: 0,
      [SessionEventSource.Server]: 0,
      [SessionEventSource.Harness]: 0,
    });
  });
});
