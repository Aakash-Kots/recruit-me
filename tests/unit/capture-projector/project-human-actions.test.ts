import { describe, expect, test } from "vitest";
import { CAPTURE_PROJECTOR_VERSION } from "@/lib/constants/capture";
import {
  HumanActionKind,
  VerificationCategory,
} from "@/lib/enums/capture";
import { projectHumanActions } from "@/lib/helpers/capture-projector/project-human-actions";
import type {
  HumanActionRow,
  ProjectedExtensionEvent,
} from "@/lib/types/capture";
import {
  extensionDiffFileViewedFixture,
  extensionDiffPanelDwellFixture,
  extensionFileSavedFixture,
  extensionIdleEndedFixture,
  extensionIdleStartedFixture,
  extensionTerminalCommandFixture,
} from "../capture/extension-fixtures";
import {
  atOffset,
  type ExtensionStep,
  TEST_SCOPE_ID,
  toProjectScopeInput,
} from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Read back off the L0 events the fixtures capture, as the projector splits them.
async function toExtensionEvents(
  steps: readonly ExtensionStep[],
): Promise<ProjectedExtensionEvent[]> {
  const { events } = await toProjectScopeInput({ hooks: [], extension: steps });
  return events
    .flatMap(({ id, occurredAt, payload }) =>
      "kind" in payload && !("parentUuid" in payload)
        ? [{ id, occurredAt, payload }]
        : [],
    )
    .toSorted((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime());
}

async function project(
  steps: readonly ExtensionStep[],
): Promise<HumanActionRow[]> {
  return projectHumanActions({
    scopeId: TEST_SCOPE_ID,
    events: await toExtensionEvents(steps),
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectHumanActions", () => {
  test("a save is an instant on its path", async () => {
    const [save] = await project([
      { event: extensionFileSavedFixture, atMs: 5_000 },
    ]);
    expect(save).toMatchObject({
      scopeId: TEST_SCOPE_ID,
      projectorVersion: CAPTURE_PROJECTOR_VERSION,
      kind: HumanActionKind.FileSaved,
      path: "src/queue.ts",
      command: null,
      startedAt: atOffset(5_000),
      endedAt: atOffset(5_000),
      durationMs: 0,
    });
  });

  test("a terminal command runs back from its end by its duration and is classified", async () => {
    const [command] = await project([
      { event: extensionTerminalCommandFixture, atMs: 10_000 },
    ]);
    expect(command).toMatchObject({
      kind: HumanActionKind.TerminalCommand,
      command: "bun test",
      exitCode: 0,
      verificationCategory: VerificationCategory.Test,
      startedAt: atOffset(6_000),
      endedAt: atOffset(10_000),
      durationMs: 4_000,
    });
  });

  test("a panel dwell is a whole-diff review and a file view keeps its path", async () => {
    const actions = await project([
      { event: extensionDiffPanelDwellFixture, atMs: 10_000 },
      { event: extensionDiffFileViewedFixture, atMs: 12_000 },
    ]);
    expect(actions).toEqual([
      expect.objectContaining({
        kind: HumanActionKind.DiffViewed,
        path: null,
        startedAt: atOffset(5_000),
        durationMs: 5_000,
      }),
      expect.objectContaining({
        kind: HumanActionKind.DiffViewed,
        path: "src/queue.ts",
        startedAt: atOffset(10_000),
        durationMs: 2_000,
      }),
    ]);
  });

  test("an idle start pairs with the next end", async () => {
    const actions = await project([
      { event: extensionIdleStartedFixture, atMs: 60_000 },
      { event: extensionIdleEndedFixture, atMs: 150_000 },
    ]);
    expect(actions).toEqual([
      expect.objectContaining({
        kind: HumanActionKind.Idle,
        startedAt: atOffset(60_000),
        endedAt: atOffset(150_000),
        durationMs: 90_000,
      }),
    ]);
  });

  test("an end with no start opens where its own length says", async () => {
    const [idle] = await project([
      { event: extensionIdleEndedFixture, atMs: 100_000 },
    ]);
    expect(idle).toMatchObject({
      kind: HumanActionKind.Idle,
      startedAt: atOffset(10_000),
      endedAt: atOffset(100_000),
      durationMs: 90_000,
    });
  });

  test("a start with no end stays open and counts no time", async () => {
    const actions = await project([
      { event: extensionIdleStartedFixture, atMs: 60_000 },
      {
        event: {
          ...extensionIdleStartedFixture,
          clientEventId: "0b5f8a3e-1c2d-4e6f-8a9b-0c1d2e3f4a10",
        },
        atMs: 200_000,
      },
    ]);
    expect(actions).toEqual([
      expect.objectContaining({
        kind: HumanActionKind.Idle,
        startedAt: atOffset(60_000),
        endedAt: null,
        durationMs: null,
      }),
      expect.objectContaining({
        kind: HumanActionKind.Idle,
        startedAt: atOffset(200_000),
        endedAt: null,
        durationMs: null,
      }),
    ]);
  });

  test("ids come from the opening event, so a re-projection keeps them", async () => {
    const steps: ExtensionStep[] = [
      { event: extensionIdleStartedFixture, atMs: 60_000 },
      { event: extensionIdleEndedFixture, atMs: 150_000 },
      { event: extensionFileSavedFixture, atMs: 160_000 },
    ];
    const first = await project(steps);
    const second = await project(steps);
    expect(second.map(({ id }) => id)).toEqual(first.map(({ id }) => id));
    expect(new Set(first.map(({ id }) => id)).size).toBe(first.length);
  });
});
