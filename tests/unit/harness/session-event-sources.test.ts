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

  // The editor extension is the harness's presence source, so a harness heartbeat
  // is a real signal, not a browser one to drop.
  test("a harness may report a heartbeat from the editor extension", () => {
    expect(
      SESSION_EVENT_SOURCES_BY_KIND[
        AssessmentSessionEventKind.WorkbenchHeartbeat
      ].includes(SessionEventSource.Harness),
    ).toBe(true);
  });

  // A sandbox transition is the server's to record; no harness ever runs a
  // sandbox, so the survivor filter still drops a harness-sourced one.
  test("a harness may not report a server sandbox event", () => {
    expect(
      SESSION_EVENT_SOURCES_BY_KIND[
        AssessmentSessionEventKind.SandboxCreated
      ].includes(SessionEventSource.Harness),
    ).toBe(false);
  });
});
