import { describe, expect, test } from "vitest";
import {
  AssessmentSessionEventKind,
  SessionEventSource,
} from "@/lib/enums/workbench";
import { toEventSourcePresence } from "@/lib/helpers/workbench/to-event-source-presence";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toEventSourcePresence", () => {
  test("browser heartbeats beside harness events", () => {
    expect(
      toEventSourcePresence([
        {
          source: SessionEventSource.Browser,
          kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
        },
        {
          source: SessionEventSource.Harness,
          kind: AssessmentSessionEventKind.PromptSubmitted,
        },
      ]),
    ).toEqual({
      presentSources: [SessionEventSource.Browser, SessionEventSource.Harness],
      heartbeatSources: [SessionEventSource.Browser],
    });
  });

  test("an editor extension's heartbeat counts under the harness source", () => {
    expect(
      toEventSourcePresence([
        {
          source: SessionEventSource.Harness,
          kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
        },
      ]).heartbeatSources,
    ).toEqual([SessionEventSource.Harness]);
  });

  test("no heartbeats gives no heartbeat sources", () => {
    expect(
      toEventSourcePresence([
        {
          source: SessionEventSource.Daemon,
          kind: AssessmentSessionEventKind.PromptSubmitted,
        },
      ]),
    ).toEqual({
      presentSources: [SessionEventSource.Daemon],
      heartbeatSources: [],
    });
  });

  test("an unknown source string is dropped", () => {
    expect(
      toEventSourcePresence([
        {
          source: "retired_source",
          kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
        },
      ]),
    ).toEqual({ presentSources: [], heartbeatSources: [] });
  });

  test("duplicate rows collapse to one source", () => {
    const heartbeat = {
      source: SessionEventSource.Browser,
      kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
    };

    expect(toEventSourcePresence([heartbeat, heartbeat, heartbeat])).toEqual({
      presentSources: [SessionEventSource.Browser],
      heartbeatSources: [SessionEventSource.Browser],
    });
  });
});
