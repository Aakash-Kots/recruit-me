import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AGENTIC_CONDENSED_FORMAT_VERSION,
  AGENTIC_TRANSCRIPT_CONTENT_TYPE,
} from "@/lib/constants/agentic-profile";
import {
  AgenticCaptureProjectStatus,
  AgenticCaptureSessionSource,
} from "@/lib/enums/agentic-profile";
import {
  AgenticDeviceUnauthorizedError,
  AgenticOffsetGapError,
  AgenticProjectExcludedError,
  AgenticProjectNotIncludedError,
  AgenticRangeInvalidError,
} from "@/lib/errors/agentic-profile";
import { buildAgenticTranscriptStorageKey } from "@/lib/helpers/agentic-profile/build-agentic-transcript-storage-key";
import { condenseClaudeTranscript } from "@/lib/helpers/agentic-profile/condense-claude-transcript";
import type { AgenticRangeUpload } from "@/lib/schemas";
import { ingestAgenticRange } from "@/server/services/agentic-profile/ingest-agentic-range";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  withRecordedTransaction,
} from "../_recording-database";

const { uploadObjectMock } = vi.hoisted(() => ({ uploadObjectMock: vi.fn() }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({ uploadObject: uploadObjectMock }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FakeSessionRow = {
  id: string;
  acknowledgedOffset: number;
  projectId: string;
};

type IngestDatabaseInput = {
  deviceActive?: boolean;
  projectStatus: AgenticCaptureProjectStatus | null;
  /** What each session read returns, in order; the last one repeats. */
  sessionReads?: readonly (FakeSessionRow | null)[];
  /** Whether the conditional advance matches, as it does unless a concurrent request won. */
  advanceMatches?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROFILE_ID = "profile_1";
const DEVICE_ID = "device_1";
const PROJECT_ID = "project_1";
const SESSION_ID = "session_row_1";
const FIXTURE_DIR = join(__dirname, "fixtures");

const { records: FIXTURE_RECORDS, consumedBytes: FIXTURE_BYTES } =
  condenseClaudeTranscript({
    chunk: readFileSync(join(FIXTURE_DIR, "plain-multi-turn.jsonl"), "utf8"),
    projectRoot: "/home/dev/acme-app",
    homeDir: "/home/dev",
  });

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toRange(overrides: Partial<AgenticRangeUpload> = {}): AgenticRangeUpload {
  return {
    projectKey: "github.com/owner/repo",
    claudeSessionId: "sess-1",
    agentId: "",
    source: AgenticCaptureSessionSource.Backfill,
    fromOffset: 0,
    consumedBytes: FIXTURE_BYTES,
    formatVersion: AGENTIC_CONDENSED_FORMAT_VERSION,
    records: FIXTURE_RECORDS,
    ...overrides,
  };
}

// Stands in for Postgres: a session insert only returns a row when no session
// read has one, and the advance echoes the offset it set.
function createIngestDatabase({
  deviceActive = true,
  projectStatus,
  sessionReads = [null],
  advanceMatches = true,
}: IngestDatabaseInput) {
  const remainingReads = [...sessionReads];
  const readSession = () =>
    remainingReads.length > 1 ? remainingReads.shift() : remainingReads[0];

  const recording = createRecordingDatabase((query: RecordedQuery) => {
    const table = query.table;
    switch (query.operation) {
      case RecordedOperation.Select: {
        if (table === "agentic_capture_device") {
          return deviceActive ? [{ id: DEVICE_ID }] : [];
        }
        if (table === "agentic_capture_project") {
          return projectStatus === null ? [] : [{ id: PROJECT_ID, status: projectStatus }];
        }
        const session = readSession();
        return session ? [session] : [];
      }
      case RecordedOperation.Insert:
        return sessionReads[0]
          ? []
          : [{ id: SESSION_ID, acknowledgedOffset: 0, projectId: PROJECT_ID }];
      case RecordedOperation.Update:
        return advanceMatches
          ? [{ acknowledgedOffset: query.set?.acknowledgedOffset }]
          : [];
      default:
        return [];
    }
  });
  return {
    database: withRecordedTransaction(recording.database),
    queries: recording.queries,
  };
}

function writesOf(queries: readonly RecordedQuery[]): RecordedQuery[] {
  return queries.filter((query) => query.operation !== RecordedOperation.Select);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("ingestAgenticRange", () => {
  beforeEach(() => {
    uploadObjectMock.mockReset().mockResolvedValue("key");
  });

  test("a range at the stored offset is stored, then the session advances with its counts", async () => {
    const { database, queries } = createIngestDatabase({
      projectStatus: AgenticCaptureProjectStatus.Included,
    });

    const ack = await ingestAgenticRange({
      candidateProfileId: PROFILE_ID,
      deviceId: DEVICE_ID,
      range: toRange(),
      database,
    });

    expect(ack).toEqual({ acknowledgedOffset: FIXTURE_BYTES });
    expect(uploadObjectMock).toHaveBeenCalledTimes(1);
    const [upload] = uploadObjectMock.mock.calls[0] ?? [];
    expect(upload.key).toBe(
      buildAgenticTranscriptStorageKey({
        candidateProfileId: PROFILE_ID,
        sessionId: SESSION_ID,
        fromOffset: 0,
      }),
    );
    expect(upload.contentType).toBe(AGENTIC_TRANSCRIPT_CONTENT_TYPE);
    const storedLines = new TextDecoder()
      .decode(upload.body)
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(storedLines).toEqual(FIXTURE_RECORDS);

    const [insert, update] = writesOf(queries());
    expect(insert?.values[0]).toMatchObject({
      candidateProfileId: PROFILE_ID,
      projectId: PROJECT_ID,
      deviceId: DEVICE_ID,
      claudeSessionId: "sess-1",
      agentId: "",
      source: AgenticCaptureSessionSource.Backfill,
    });
    expect(update?.set?.acknowledgedOffset).toBe(FIXTURE_BYTES);
  });

  test("a redelivered range behind the stored offset writes nothing", async () => {
    const { database, queries } = createIngestDatabase({
      projectStatus: AgenticCaptureProjectStatus.Included,
      sessionReads: [{ id: SESSION_ID, acknowledgedOffset: 900, projectId: PROJECT_ID }],
    });

    const ack = await ingestAgenticRange({
      candidateProfileId: PROFILE_ID,
      deviceId: DEVICE_ID,
      range: toRange({ fromOffset: 0 }),
      database,
    });

    expect(ack).toEqual({ acknowledgedOffset: 900 });
    expect(uploadObjectMock).not.toHaveBeenCalled();
    expect(
      writesOf(queries()).filter((query) => query.operation === RecordedOperation.Update),
    ).toHaveLength(0);
  });

  test("a range past the stored offset is a gap carrying the offset to rewind to", async () => {
    const { database } = createIngestDatabase({
      projectStatus: AgenticCaptureProjectStatus.Included,
      sessionReads: [{ id: SESSION_ID, acknowledgedOffset: 900, projectId: PROJECT_ID }],
    });

    const ingest = ingestAgenticRange({
      candidateProfileId: PROFILE_ID,
      deviceId: DEVICE_ID,
      range: toRange({ fromOffset: 1_800 }),
      database,
    });

    await expect(ingest).rejects.toBeInstanceOf(AgenticOffsetGapError);
    await expect(ingest).rejects.toMatchObject({ acknowledgedOffset: 900 });
    expect(uploadObjectMock).not.toHaveBeenCalled();
  });

  test("a concurrent request that advanced first wins, and its offset is returned", async () => {
    const stored = { id: SESSION_ID, acknowledgedOffset: 0, projectId: PROJECT_ID };
    const { database } = createIngestDatabase({
      projectStatus: AgenticCaptureProjectStatus.Included,
      sessionReads: [stored, { ...stored, acknowledgedOffset: FIXTURE_BYTES }],
      advanceMatches: false,
    });

    const ack = await ingestAgenticRange({
      candidateProfileId: PROFILE_ID,
      deviceId: DEVICE_ID,
      range: toRange(),
      database,
    });

    expect(ack).toEqual({ acknowledgedOffset: FIXTURE_BYTES });
  });

  test.each([
    [AgenticCaptureProjectStatus.Excluded, AgenticProjectExcludedError],
    [AgenticCaptureProjectStatus.Pending, AgenticProjectNotIncludedError],
    [null, AgenticProjectNotIncludedError],
  ])("a %s project is refused with nothing written", async (projectStatus, errorClass) => {
    const { database, queries } = createIngestDatabase({ projectStatus });

    await expect(
      ingestAgenticRange({
        candidateProfileId: PROFILE_ID,
        deviceId: DEVICE_ID,
        range: toRange(),
        database,
      }),
    ).rejects.toBeInstanceOf(errorClass);
    expect(writesOf(queries())).toHaveLength(0);
    expect(uploadObjectMock).not.toHaveBeenCalled();
  });

  test("a device revoked after authenticating is refused", async () => {
    const { database, queries } = createIngestDatabase({
      deviceActive: false,
      projectStatus: AgenticCaptureProjectStatus.Included,
    });

    await expect(
      ingestAgenticRange({
        candidateProfileId: PROFILE_ID,
        deviceId: DEVICE_ID,
        range: toRange(),
        database,
      }),
    ).rejects.toBeInstanceOf(AgenticDeviceUnauthorizedError);
    expect(writesOf(queries())).toHaveLength(0);
  });

  test("an empty range creates no session and returns offset 0", async () => {
    const { database, queries } = createIngestDatabase({
      projectStatus: AgenticCaptureProjectStatus.Included,
    });

    const ack = await ingestAgenticRange({
      candidateProfileId: PROFILE_ID,
      deviceId: DEVICE_ID,
      range: toRange({ consumedBytes: 0, records: [] }),
      database,
    });

    expect(ack).toEqual({ acknowledgedOffset: 0 });
    expect(writesOf(queries())).toHaveLength(0);
  });

  test("a range of only skipped lines advances the offset without storing an object", async () => {
    const { database, queries } = createIngestDatabase({
      projectStatus: AgenticCaptureProjectStatus.Included,
    });

    const ack = await ingestAgenticRange({
      candidateProfileId: PROFILE_ID,
      deviceId: DEVICE_ID,
      range: toRange({ consumedBytes: 4_096, records: [] }),
      database,
    });

    expect(ack).toEqual({ acknowledgedOffset: 4_096 });
    expect(uploadObjectMock).not.toHaveBeenCalled();
    expect(
      writesOf(queries()).some((query) => query.operation === RecordedOperation.Update),
    ).toBe(true);
  });

  test("a session first captured under another project is refused", async () => {
    const { database } = createIngestDatabase({
      projectStatus: AgenticCaptureProjectStatus.Included,
      sessionReads: [{ id: SESSION_ID, acknowledgedOffset: 0, projectId: "project_other" }],
    });

    await expect(
      ingestAgenticRange({
        candidateProfileId: PROFILE_ID,
        deviceId: DEVICE_ID,
        range: toRange(),
        database,
      }),
    ).rejects.toBeInstanceOf(AgenticRangeInvalidError);
    expect(uploadObjectMock).not.toHaveBeenCalled();
  });

});
