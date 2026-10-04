import { describe, expect, test, vi } from "vitest";
import {
  CAPTURE_PROJECTOR_VERSION,
  CAPTURE_REPLAY_PAGE_SIZE,
} from "@/lib/constants/capture";
import { listStaleCaptureScopes } from "@/server/services/capture/list-stale-capture-scopes";
import {
  createRecordingDatabase,
  RecordedOperation,
  toWhereParams,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toScopeRows(count: number): { id: string }[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `scope_${String(index).padStart(4, "0")}`,
  }));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listStaleCaptureScopes", () => {
  test("the first page filters on the projector version alone", async () => {
    const { database, queries } = createRecordingDatabase(() => toScopeRows(2));

    const page = await listStaleCaptureScopes({ afterScopeId: null, database });

    expect(page).toEqual({
      scopeIds: ["scope_0000", "scope_0001"],
      nextCursor: null,
    });
    const [query] = queries();
    expect(query).toMatchObject({
      operation: RecordedOperation.Select,
      table: "capture_scope",
    });
    expect(query && toWhereParams(query)).toEqual([CAPTURE_PROJECTOR_VERSION]);
  });

  test("a later page starts after the cursor", async () => {
    const { database, queries } = createRecordingDatabase(() => []);

    const page = await listStaleCaptureScopes({
      afterScopeId: "scope_0499",
      database,
    });

    expect(page).toEqual({ scopeIds: [], nextCursor: null });
    const [query] = queries();
    expect(query && toWhereParams(query)).toEqual([
      CAPTURE_PROJECTOR_VERSION,
      "scope_0499",
    ]);
  });

  test("a full page hands back its last id as the cursor", async () => {
    const rows = toScopeRows(CAPTURE_REPLAY_PAGE_SIZE);
    const { database } = createRecordingDatabase(() => rows);

    const page = await listStaleCaptureScopes({ afterScopeId: null, database });

    expect(page.scopeIds).toHaveLength(CAPTURE_REPLAY_PAGE_SIZE);
    expect(page.nextCursor).toBe(rows.at(-1)?.id);
  });
});
