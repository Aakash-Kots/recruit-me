import { describe, expect, test } from "vitest";
import {
  AssessmentSessionEventKind,
  SessionEventSource,
} from "@/lib/enums/workbench";
import { buildSessionEventLogHref } from "@/lib/helpers/workbench/build-session-event-log-href";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASE = "/org/acme/assessments/asm_1/events";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildSessionEventLogHref", () => {
  test("no filter on the first page is the bare events path", () => {
    expect(
      buildSessionEventLogHref({
        orgSlug: "acme",
        assessmentId: "asm_1",
        filter: { source: null, kind: null },
        page: 1,
      }),
    ).toBe(BASE);
  });

  test("a source filter lands on the first page with no page param", () => {
    expect(
      buildSessionEventLogHref({
        orgSlug: "acme",
        assessmentId: "asm_1",
        filter: { source: SessionEventSource.Daemon, kind: null },
        page: 1,
      }),
    ).toBe(`${BASE}?source=daemon`);
  });

  test("a kind filter carries only the kind", () => {
    expect(
      buildSessionEventLogHref({
        orgSlug: "acme",
        assessmentId: "asm_1",
        filter: {
          source: null,
          kind: AssessmentSessionEventKind.SandboxCreated,
        },
        page: 1,
      }),
    ).toBe(`${BASE}?kind=sandbox_created`);
  });

  test("a later page keeps the filter beside the page", () => {
    expect(
      buildSessionEventLogHref({
        orgSlug: "acme",
        assessmentId: "asm_1",
        filter: { source: SessionEventSource.Server, kind: null },
        page: 2,
      }),
    ).toBe(`${BASE}?source=server&page=2`);
  });

  test("the workspace slug is encoded into its segment", () => {
    expect(
      buildSessionEventLogHref({
        orgSlug: "a/b",
        assessmentId: "asm_1",
        filter: { source: null, kind: null },
        page: 3,
      }),
    ).toBe("/org/a%2Fb/assessments/asm_1/events?page=3");
  });
});
