import { describe, expect, test } from "vitest";
import { SESSION_EVENT_SOURCES_BY_KIND } from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  SessionEventSource,
} from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("SESSION_EVENT_SOURCES_BY_KIND", () => {
  test("a harness may report an agent prompt", () => {
    expect(
      SESSION_EVENT_SOURCES_BY_KIND[
        AssessmentSessionEventKind.PromptSubmitted
      ].includes(SessionEventSource.Harness),
    ).toBe(true);
  });

  // Heartbeats are a browser signal; a harness never runs one, so a pushed
  // heartbeat must be dropped rather than counted as browser presence.
  test("a harness may not report a browser heartbeat", () => {
    expect(
      SESSION_EVENT_SOURCES_BY_KIND[
        AssessmentSessionEventKind.WorkbenchHeartbeat
      ].includes(SessionEventSource.Harness),
    ).toBe(false);
  });
});
