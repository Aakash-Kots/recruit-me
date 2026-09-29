import { describe, expect, test, vi } from "vitest";
import {
  AgenticCaptureProjectStatus,
  AgenticCaptureSessionSource,
} from "@/lib/enums/agentic-profile";
import type { AgenticProjectAnnouncement } from "@/lib/schemas";
import { announceAgenticProject } from "@/server/services/agentic-profile/announce-agentic-project";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AnnounceDatabaseInput = {
  /** The project's status before the announcement, or null when it does not exist yet. */
  existingStatus: AgenticCaptureProjectStatus | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROFILE_ID = "profile_1";
const RECEIVED_AT = new Date("2026-09-29T12:00:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toAnnouncement(source: AgenticCaptureSessionSource): AgenticProjectAnnouncement {
  return {
    projectKey: "github.com/owner/repo",
    displayName: "owner/repo",
    gitRemote: "git@github.com:owner/repo.git",
    source,
  };
}

// Stands in for Postgres: the insert skips on a conflict, and the promotion only
// matches a pending row.
function createAnnounceDatabase({ existingStatus }: AnnounceDatabaseInput) {
  return createRecordingDatabase((query: RecordedQuery) => {
    switch (query.operation) {
      case RecordedOperation.Insert:
        return existingStatus === null ? [{ status: query.values[0]?.status }] : [];
      case RecordedOperation.Update:
        return existingStatus === AgenticCaptureProjectStatus.Pending
          ? [{ status: query.set?.status }]
          : [];
      case RecordedOperation.Select:
        return existingStatus === null ? [] : [{ status: existingStatus }];
      default:
        return [];
    }
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("announceAgenticProject", () => {
  test.each([
    [AgenticCaptureSessionSource.Live, AgenticCaptureProjectStatus.Pending, null],
    [AgenticCaptureSessionSource.Backfill, AgenticCaptureProjectStatus.Included, RECEIVED_AT],
  ])(
    "a new project announced by %s is created %s",
    async (source, status, statusChangedAt) => {
      const { database, queries } = createAnnounceDatabase({ existingStatus: null });

      const ack = await announceAgenticProject({
        candidateProfileId: PROFILE_ID,
        announcement: toAnnouncement(source),
        receivedAt: RECEIVED_AT,
        database,
      });

      expect(ack).toEqual({ status });
      expect(queries()).toHaveLength(1);
      expect(queries()[0]?.values[0]).toMatchObject({
        candidateProfileId: PROFILE_ID,
        projectKey: "github.com/owner/repo",
        status,
        statusChangedAt,
      });
    },
  );

  test("a backfill promotes a pending project to included", async () => {
    const { database, queries } = createAnnounceDatabase({
      existingStatus: AgenticCaptureProjectStatus.Pending,
    });

    const ack = await announceAgenticProject({
      candidateProfileId: PROFILE_ID,
      announcement: toAnnouncement(AgenticCaptureSessionSource.Backfill),
      receivedAt: RECEIVED_AT,
      database,
    });

    expect(ack).toEqual({ status: AgenticCaptureProjectStatus.Included });
    expect(queries().map((query) => query.operation)).toEqual([
      RecordedOperation.Insert,
      RecordedOperation.Update,
    ]);
    expect(queries()[1]?.set).toEqual({
      status: AgenticCaptureProjectStatus.Included,
      statusChangedAt: RECEIVED_AT,
    });
  });

  test("a live announcement never changes an existing status", async () => {
    const { database, queries } = createAnnounceDatabase({
      existingStatus: AgenticCaptureProjectStatus.Pending,
    });

    const ack = await announceAgenticProject({
      candidateProfileId: PROFILE_ID,
      announcement: toAnnouncement(AgenticCaptureSessionSource.Live),
      receivedAt: RECEIVED_AT,
      database,
    });

    expect(ack).toEqual({ status: AgenticCaptureProjectStatus.Pending });
    expect(
      queries().some((query) => query.operation === RecordedOperation.Update),
    ).toBe(false);
  });

  test.each([AgenticCaptureSessionSource.Live, AgenticCaptureSessionSource.Backfill])(
    "a %s announcement does not revive an excluded project",
    async (source) => {
      const { database } = createAnnounceDatabase({
        existingStatus: AgenticCaptureProjectStatus.Excluded,
      });

      const ack = await announceAgenticProject({
        candidateProfileId: PROFILE_ID,
        announcement: toAnnouncement(source),
        receivedAt: RECEIVED_AT,
        database,
      });

      expect(ack).toEqual({ status: AgenticCaptureProjectStatus.Excluded });
    },
  );

  test("only the project table is ever touched", async () => {
    const { database, queries } = createAnnounceDatabase({
      existingStatus: AgenticCaptureProjectStatus.Pending,
    });

    await announceAgenticProject({
      candidateProfileId: PROFILE_ID,
      announcement: toAnnouncement(AgenticCaptureSessionSource.Backfill),
      receivedAt: RECEIVED_AT,
      database,
    });

    expect(
      queries().every((query) =>
        [null, "agentic_capture_project"].includes(query.table),
      ),
    ).toBe(true);
  });
});
