import { beforeEach, describe, expect, test, vi } from "vitest";
import { findMissingFileVersions } from "@/server/services/capture/find-missing-file-versions";
import {
  createRecordingDatabase,
  type RecordingDatabase,
  toWhereParams,
} from "../_recording-database";

const holder = vi.hoisted(() => ({ database: {} as unknown }));

vi.mock("@/server/db/client", () => ({
  get db() {
    return holder.database;
  },
  dbRead: {},
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCOPE_ID = "2b0c4f5e-8d7a-4a1b-9c3e-5f6a7b8c9d0e";

const HELD_SHA = "1".repeat(40);

const NEW_SHA = "2".repeat(40);

const SECRET_SHA = "3".repeat(40);

const NULL_SHA = "0".repeat(40);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function useHeldShas(shas: readonly string[]): RecordingDatabase {
  const recording = createRecordingDatabase(() =>
    shas.map((gitSha) => ({ gitSha })),
  );
  holder.database = recording.database;
  return recording;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findMissingFileVersions", () => {
  beforeEach(() => {
    holder.database = {};
  });

  test("lists the named versions the scope doesn't hold, once each", async () => {
    const recording = useHeldShas([HELD_SHA]);
    const manifest = [
      `:100644 100644 ${HELD_SHA} ${NEW_SHA} M\0src/app.ts\0`,
      `:000000 100644 ${NULL_SHA} ${NEW_SHA} A\0src/copy.ts\0`,
      `:000000 100644 ${NULL_SHA} ${SECRET_SHA} A\0.env\0`,
    ].join("");

    expect(await findMissingFileVersions({ scopeId: SCOPE_ID, manifest })).toEqual(
      [NEW_SHA],
    );
    const [query] = recording.queries();
    expect(query?.table).toBe("capture_file_version");
    expect(toWhereParams(query ?? recording.queries()[0]!)).toEqual([
      SCOPE_ID,
      HELD_SHA,
      NEW_SHA,
    ]);
  });

  test("a manifest naming no versions never queries", async () => {
    const recording = useHeldShas([]);

    expect(
      await findMissingFileVersions({ scopeId: SCOPE_ID, manifest: "" }),
    ).toEqual([]);
    expect(recording.queries()).toEqual([]);
  });
});
