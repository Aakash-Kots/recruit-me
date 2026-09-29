import { beforeEach, describe, expect, test, vi } from "vitest";
import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";
import { NotFoundError } from "@/lib/errors/common";
import {
  buildAgenticSessionStoragePrefix,
  buildAgenticTranscriptStorageKey,
} from "@/lib/helpers/agentic-profile/build-agentic-transcript-storage-key";
import { compareAgenticProjects } from "@/lib/helpers/agentic-profile/compare-agentic-projects";
import { deleteAgenticProjectData } from "@/server/services/agentic-profile/delete-agentic-project-data";
import { deleteAllAgenticData } from "@/server/services/agentic-profile/delete-all-agentic-data";
import { setAgenticProjectStatus } from "@/server/services/agentic-profile/set-agentic-project-status";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
  withRecordedTransaction,
} from "../_recording-database";

const { events, listObjectPathsMock, removeObjectsMock } = vi.hoisted(() => ({
  events: [] as string[],
  listObjectPathsMock: vi.fn(),
  removeObjectsMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({
  listObjectPaths: listObjectPathsMock,
  removeObjects: removeObjectsMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ControlDatabaseInput = {
  /** Whether the ownership check finds the project, and with which status. */
  ownedStatus: AgenticCaptureProjectStatus | null;
  sessionIds: readonly string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROFILE_ID = "profile_1";
const PROJECT_ID = "project_1";
const RECEIVED_AT = new Date("2026-09-29T12:00:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toEvent(query: RecordedQuery): string {
  return `${query.operation}:${query.table ?? "raw"}`;
}

// The project select is the ownership check; the session select lists what to delete.
function createControlDatabase({
  ownedStatus,
  sessionIds,
}: ControlDatabaseInput) {
  const recording = createRecordingDatabase((query) => {
    events.push(toEvent(query));
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.table === "agentic_capture_project") {
      return ownedStatus === null
        ? []
        : [{ id: PROJECT_ID, status: ownedStatus }];
    }
    if (query.table === "agentic_capture_session") {
      return sessionIds.map((id) => ({ id }));
    }
    return [];
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function isWrite(query: RecordedQuery): boolean {
  return query.operation !== RecordedOperation.Select;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("agentic project controls", () => {
  beforeEach(() => {
    events.length = 0;
    listObjectPathsMock
      .mockReset()
      .mockImplementation(async (prefix: string) => {
        events.push(`list:${prefix}`);
        return [`${prefix}/000000000000.jsonl`];
      });
    removeObjectsMock.mockReset().mockImplementation(async (keys: string[]) => {
      events.push(`remove:${keys.length}`);
    });
  });

  test("a project owned by another profile is not found and nothing is written", async () => {
    const { database, queries } = createControlDatabase({
      ownedStatus: null,
      sessionIds: ["session_1"],
    });

    await expect(
      setAgenticProjectStatus({
        candidateProfileId: PROFILE_ID,
        projectId: PROJECT_ID,
        status: AgenticCaptureProjectStatus.Excluded,
        receivedAt: RECEIVED_AT,
        database,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      deleteAgenticProjectData({
        candidateProfileId: PROFILE_ID,
        projectId: PROJECT_ID,
        database,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(queries().some(isWrite)).toBe(false);
    expect(listObjectPathsMock).not.toHaveBeenCalled();
    expect(removeObjectsMock).not.toHaveBeenCalled();
    expect(toWhereParams(queries()[0]!)).toEqual([PROJECT_ID, PROFILE_ID]);
  });

  test("excluding marks the project, removes each session's objects, then deletes the session rows", async () => {
    const { database, queries } = createControlDatabase({
      ownedStatus: AgenticCaptureProjectStatus.Included,
      sessionIds: ["session_1", "session_2"],
    });

    await setAgenticProjectStatus({
      candidateProfileId: PROFILE_ID,
      projectId: PROJECT_ID,
      status: AgenticCaptureProjectStatus.Excluded,
      receivedAt: RECEIVED_AT,
      database,
    });

    const update = queries().find(
      (query) => query.operation === RecordedOperation.Update,
    );
    expect(update?.table).toBe("agentic_capture_project");
    expect(update?.set).toEqual({
      status: AgenticCaptureProjectStatus.Excluded,
      statusChangedAt: RECEIVED_AT,
    });

    const firstPrefix = buildAgenticSessionStoragePrefix({
      candidateProfileId: PROFILE_ID,
      sessionId: "session_1",
    });
    expect(events).toContain(`list:${firstPrefix}`);
    expect(events.indexOf("remove:2")).toBeGreaterThan(-1);
    expect(events.indexOf("remove:2")).toBeLessThan(
      events.indexOf("delete:agentic_capture_session"),
    );
    expect(events).not.toContain("delete:agentic_capture_project");
  });

  test("keeping or re-reviewing a project changes only its status", async () => {
    const { database, queries } = createControlDatabase({
      ownedStatus: AgenticCaptureProjectStatus.Pending,
      sessionIds: ["session_1"],
    });

    await setAgenticProjectStatus({
      candidateProfileId: PROFILE_ID,
      projectId: PROJECT_ID,
      status: AgenticCaptureProjectStatus.Included,
      receivedAt: RECEIVED_AT,
      database,
    });

    expect(queries().filter(isWrite).map(toEvent)).toEqual([
      "update:agentic_capture_project",
    ]);
    expect(listObjectPathsMock).not.toHaveBeenCalled();
    expect(removeObjectsMock).not.toHaveBeenCalled();
  });

  test("a failed storage removal leaves the session rows for a retry", async () => {
    removeObjectsMock.mockRejectedValue(new Error("storage down"));
    const { database } = createControlDatabase({
      ownedStatus: AgenticCaptureProjectStatus.Included,
      sessionIds: ["session_1"],
    });

    await expect(
      deleteAgenticProjectData({
        candidateProfileId: PROFILE_ID,
        projectId: PROJECT_ID,
        database,
      }),
    ).rejects.toThrow("storage down");
    expect(events).not.toContain("delete:agentic_capture_session");
  });

  test("delete all disconnects devices, empties the profile's folder, then deletes sessions and projects", async () => {
    const { database } = createControlDatabase({
      ownedStatus: null,
      sessionIds: [],
    });

    await deleteAllAgenticData({ candidateProfileId: PROFILE_ID, database });

    expect(events).toEqual([
      "delete:agentic_capture_device",
      `list:agentic-transcripts/${PROFILE_ID}`,
      "remove:1",
      "delete:agentic_capture_session",
      "delete:agentic_capture_project",
    ]);
  });

  test("delete all keeps session and project rows when storage removal fails", async () => {
    removeObjectsMock.mockRejectedValue(new Error("storage down"));
    const { database } = createControlDatabase({
      ownedStatus: null,
      sessionIds: [],
    });

    await expect(
      deleteAllAgenticData({ candidateProfileId: PROFILE_ID, database }),
    ).rejects.toThrow("storage down");
    expect(events).not.toContain("delete:agentic_capture_session");
    expect(events).not.toContain("delete:agentic_capture_project");
  });
});

describe("agentic transcript storage keys", () => {
  test("zero-pads the offset so listing by name is listing by byte order", () => {
    expect(
      buildAgenticTranscriptStorageKey({
        candidateProfileId: PROFILE_ID,
        sessionId: "session_1",
        fromOffset: 4096,
      }),
    ).toBe(`agentic-transcripts/${PROFILE_ID}/session_1/000000004096.jsonl`);
  });
});

describe("compareAgenticProjects", () => {
  test("puts pending first, then the most recently active, with quiet projects last", () => {
    const projects = [
      {
        displayName: "quiet",
        status: AgenticCaptureProjectStatus.Included,
        lastActivityAt: null,
      },
      {
        displayName: "old",
        status: AgenticCaptureProjectStatus.Included,
        lastActivityAt: new Date("2026-09-01"),
      },
      {
        displayName: "new",
        status: AgenticCaptureProjectStatus.Pending,
        lastActivityAt: new Date("2026-08-01"),
      },
      {
        displayName: "recent",
        status: AgenticCaptureProjectStatus.Excluded,
        lastActivityAt: new Date("2026-09-20"),
      },
    ];

    expect(
      projects
        .toSorted(compareAgenticProjects)
        .map((project) => project.displayName),
    ).toEqual(["new", "recent", "old", "quiet"]);
  });
});
