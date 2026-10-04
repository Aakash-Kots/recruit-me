import { beforeEach, describe, expect, test, vi } from "vitest";
import { CAPTURE_PROJECTOR_VERSION } from "@/lib/constants/capture";
import { CaptureCapability } from "@/lib/enums/capture";
import { computeCaptureFeatures } from "@/lib/helpers/capture-features/compute-capture-features";
import { projectScope } from "@/lib/helpers/capture-projector/project-scope";
import type {
  LoadedScopeProjection,
  ProjectScopeInput,
  ScopeProjection,
  StoredScopeProjection,
} from "@/lib/types/capture";
import { projectCaptureScope } from "@/server/services/capture/project-capture-scope";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  type RecordingDatabase,
  withRecordedTransaction,
} from "../_recording-database";
import {
  TEST_SCOPE_ID,
  toProjectScopeInput,
} from "../capture-projector/_capture-fixtures";
import {
  FEATURE_HOOKS,
  FEATURE_SNAPSHOTS,
} from "../capture-features/_feature-scenario";

const { loadScopeProjectionInputMock, readCaptureBlobsMock } = vi.hoisted(
  () => ({
    loadScopeProjectionInputMock: vi.fn(),
    readCaptureBlobsMock: vi.fn(),
  }),
);

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

vi.mock("@/server/services/capture/load-scope-projection-input", () => ({
  loadScopeProjectionInput: loadScopeProjectionInputMock,
}));

vi.mock("@/server/cache/capture-blob-cache", () => ({
  readCaptureBlobs: readCaptureBlobsMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToLoadedInput = {
  input: ProjectScopeInput;
  current?: StoredScopeProjection;
};

type ProjectionRun = {
  queries: RecordedQuery[];
  counts: Awaited<ReturnType<typeof projectCaptureScope>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_ROWS: StoredScopeProjection = {
  sessions: [],
  turns: [],
  spans: [],
  codeChanges: [],
  commits: [],
  mediaCoverage: [],
  annotations: [],
};

const WATERMARK_TABLES = ["capture_stream", "capture_scope"];

// Each projection table's Postgres name, parents first.
const TABLE_NAME_BY_KEY: [keyof ScopeProjection, string][] = [
  ["sessions", "agent_session"],
  ["turns", "agent_turn"],
  ["spans", "agent_span"],
  ["codeChanges", "code_change"],
  ["commits", "commit"],
  ["mediaCoverage", "media_coverage"],
  ["annotations", "capture_annotation"],
];

const UPSERT_ORDER = TABLE_NAME_BY_KEY.map(([, tableName]) => tableName);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toLoaded({
  input,
  current = NO_ROWS,
}: ToLoadedInput): LoadedScopeProjection {
  const { blobs: _blobs, ...rest } = input;
  return {
    input: rest,
    current,
    streamEventCounts: input.streams.map(({ id }) => ({
      streamId: id,
      eventCount: input.events.filter(({ streamId }) => streamId === id).length,
    })),
    recordingSegmentCount: input.recording.segments.length,
    commitCount: input.commits.length,
  };
}

function scenarioInput(): Promise<ProjectScopeInput> {
  return toProjectScopeInput({
    hooks: FEATURE_HOOKS,
    snapshots: FEATURE_SNAPSHOTS,
  });
}

async function toProjection(
  input: ProjectScopeInput,
): Promise<ScopeProjection> {
  const rows = await projectScope(input);
  const annotations = await computeCaptureFeatures({
    scopeId: TEST_SCOPE_ID,
    rows,
    capabilities: Object.values(CaptureCapability),
  });
  return { ...rows, annotations };
}

function createScopeDatabase(isScopePresent: boolean): RecordingDatabase {
  return createRecordingDatabase((query) =>
    query.operation === RecordedOperation.Select &&
    query.table === "capture_scope" &&
    isScopePresent
      ? [{ id: TEST_SCOPE_ID }]
      : [],
  );
}

async function runProjection(
  loaded: LoadedScopeProjection | null,
  isScopePresent = true,
): Promise<ProjectionRun> {
  loadScopeProjectionInputMock.mockResolvedValue(loaded);
  const recording = createScopeDatabase(isScopePresent);
  const counts = await projectCaptureScope({
    scopeId: TEST_SCOPE_ID,
    database: withRecordedTransaction(recording.database),
  });
  return { queries: recording.queries(), counts };
}

function tablesOf(
  queries: readonly RecordedQuery[],
  operation: RecordedOperation,
): (string | null)[] {
  return queries
    .filter((query) => query.operation === operation)
    .map(({ table }) => table);
}

function rowCount(projection: ScopeProjection): number {
  return Object.values(projection).reduce(
    (total, rows) => total + rows.length,
    0,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("projectCaptureScope", () => {
  beforeEach(() => {
    loadScopeProjectionInputMock.mockReset();
    readCaptureBlobsMock.mockReset();
  });

  test("a first run locks the scope, inserts parents first, then stamps the watermark", async () => {
    const input = await scenarioInput();
    readCaptureBlobsMock.mockResolvedValue(input.blobs);
    const projection = await toProjection(input);

    const { queries, counts } = await runProjection(toLoaded({ input }));

    expect(queries[0]).toMatchObject({
      operation: RecordedOperation.Select,
      table: "capture_scope",
      transactionDepth: 1,
    });
    expect(
      queries.every(({ transactionDepth }) => transactionDepth === 1),
    ).toBe(true);
    expect([...new Set(tablesOf(queries, RecordedOperation.Insert))]).toEqual(
      TABLE_NAME_BY_KEY.flatMap(([key, tableName]) =>
        projection[key].length === 0 ? [] : [tableName],
      ),
    );
    expect(tablesOf(queries, RecordedOperation.Delete)).toEqual([]);
    expect(counts).toEqual({
      inserted: rowCount(projection),
      updated: 0,
      deleted: 0,
    });

    const sessionInsert = queries.find(
      ({ table, operation }) =>
        operation === RecordedOperation.Insert && table === "agent_session",
    );
    expect(
      sessionInsert?.values.map(
        ({ parentSessionId }) => parentSessionId === null,
      ),
    ).toEqual([true, false]);
  });

  test("the watermark records the counts the load read", async () => {
    const input = await scenarioInput();
    readCaptureBlobsMock.mockResolvedValue(input.blobs);
    const loaded = toLoaded({ input });

    const { queries } = await runProjection(loaded);
    const updates = queries.filter(
      ({ operation }) => operation === RecordedOperation.Update,
    );

    expect(updates.map(({ table }) => table)).toEqual([
      ...loaded.streamEventCounts.map(() => "capture_stream"),
      "capture_scope",
    ]);
    expect(updates.map(({ set }) => set)).toEqual([
      ...loaded.streamEventCounts.map(({ eventCount }) => ({
        projectedEventCount: eventCount,
        projectedVersion: CAPTURE_PROJECTOR_VERSION,
        projectedAt: expect.any(Date),
      })),
      {
        projectedVersion: CAPTURE_PROJECTOR_VERSION,
        projectedAt: expect.any(Date),
        projectedRecordingSegmentCount: 0,
        projectedCommitCount: 0,
      },
    ]);
  });

  test("a rerun on a caught-up scope writes only the watermark", async () => {
    const input = await scenarioInput();
    readCaptureBlobsMock.mockResolvedValue(input.blobs);
    const current = await toProjection(input);

    const { queries, counts } = await runProjection(
      toLoaded({ input, current }),
    );

    expect(
      queries
        .filter(({ operation }) => operation !== RecordedOperation.Select)
        .map(({ table }) => table)
        .every((table) => table !== null && WATERMARK_TABLES.includes(table)),
    ).toBe(true);
    expect(counts).toEqual({ inserted: 0, updated: 0, deleted: 0 });
  });

  test("rows no longer projected are deleted after every upsert, children first", async () => {
    const input = await scenarioInput();
    readCaptureBlobsMock.mockResolvedValue(input.blobs);
    const current = await toProjection(input);
    const lastPromptAt = Math.max(
      ...current.turns.map(({ startedAt }) => startedAt.getTime()),
    );
    const trimmed = {
      ...input,
      events: input.events.filter(
        ({ occurredAt }) => occurredAt.getTime() < lastPromptAt,
      ),
    };

    const { queries, counts } = await runProjection(
      toLoaded({ input: trimmed, current }),
    );
    const writes = queries.filter(
      ({ operation }) =>
        operation === RecordedOperation.Insert ||
        operation === RecordedOperation.Delete,
    );
    const firstDelete = writes.findIndex(
      ({ operation }) => operation === RecordedOperation.Delete,
    );

    expect(counts.deleted).toBeGreaterThan(0);
    expect(firstDelete).toBeGreaterThanOrEqual(0);
    expect(
      writes
        .slice(firstDelete)
        .every(({ operation }) => operation === RecordedOperation.Delete),
    ).toBe(true);
    const deletedTables = tablesOf(queries, RecordedOperation.Delete);
    expect(deletedTables).toContain("agent_turn");
    expect(deletedTables).toEqual(
      [...UPSERT_ORDER]
        .toReversed()
        .filter((table) => deletedTables.includes(table)),
    );
  });

  test("an empty scope writes nothing but its watermark", async () => {
    readCaptureBlobsMock.mockResolvedValue({});
    const input = await toProjectScopeInput({ hooks: [] });

    const { queries, counts } = await runProjection(toLoaded({ input }));

    expect(
      queries
        .filter(({ operation }) => operation !== RecordedOperation.Select)
        .map(({ table }) => table),
    ).toEqual(["capture_scope"]);
    expect(counts).toEqual({ inserted: 0, updated: 0, deleted: 0 });
  });

  test("a scope deleted before the write writes nothing", async () => {
    const input = await scenarioInput();
    readCaptureBlobsMock.mockResolvedValue(input.blobs);

    const { queries, counts } = await runProjection(toLoaded({ input }), false);

    expect(queries.map(({ operation }) => operation)).toEqual([
      RecordedOperation.Select,
    ]);
    expect(counts).toEqual({ inserted: 0, updated: 0, deleted: 0 });
  });

  test("a scope gone at load sends no query", async () => {
    const { queries, counts } = await runProjection(null);

    expect(queries).toEqual([]);
    expect(readCaptureBlobsMock).not.toHaveBeenCalled();
    expect(counts).toEqual({ inserted: 0, updated: 0, deleted: 0 });
  });
});
