import { describe, expect, test } from "vitest";
import { HARNESS_SNAPSHOT_MAX_FILES } from "@/lib/constants/harness";
import { parseSnapshotManifest } from "@/lib/helpers/harness/parse-snapshot-manifest";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BEFORE_SHA = "1".repeat(40);

const AFTER_SHA = "2".repeat(40);

const NULL_SHA = "0".repeat(40);

const MODIFIED = `:100644 100644 ${BEFORE_SHA} ${AFTER_SHA} M\0src/app.ts\0`;

const ADDED = `:000000 100644 ${NULL_SHA} ${AFTER_SHA} A\0src/new.ts\0`;

const RENAMED = `:100644 100644 ${BEFORE_SHA} ${AFTER_SHA} R087\0old.ts\0new.ts\0`;

const CREDENTIAL = `:000000 100644 ${NULL_SHA} ${AFTER_SHA} A\0config/.env.local\0`;

const SUBMODULE = `:160000 160000 ${BEFORE_SHA} ${AFTER_SHA} M\0vendor/lib\0`;

const MODE_FLIP = `:100644 100755 ${BEFORE_SHA} ${BEFORE_SHA} M\0bin/run\0`;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseSnapshotManifest", () => {
  test("reads each file's path and versions, a missing side as null", () => {
    expect(parseSnapshotManifest(`${MODIFIED}${ADDED}${RENAMED}`)).toEqual({
      files: [
        {
          path: "src/app.ts",
          previousPath: null,
          beforeSha: BEFORE_SHA,
          afterSha: AFTER_SHA,
        },
        {
          path: "src/new.ts",
          previousPath: null,
          beforeSha: null,
          afterSha: AFTER_SHA,
        },
        {
          path: "new.ts",
          previousPath: "old.ts",
          beforeSha: BEFORE_SHA,
          afterSha: AFTER_SHA,
        },
      ],
      isTruncated: false,
    });
  });

  test("drops credential files, submodules and byte-identical changes", () => {
    expect(
      parseSnapshotManifest(`${CREDENTIAL}${SUBMODULE}${MODE_FLIP}${MODIFIED}`)
        .files,
    ).toEqual([expect.objectContaining({ path: "src/app.ts" })]);
  });

  test("a manifest cut mid-record keeps the whole records and is truncated", () => {
    expect(
      parseSnapshotManifest(`${MODIFIED}${ADDED.slice(0, 30)}`),
    ).toEqual({
      files: [expect.objectContaining({ path: "src/app.ts" })],
      isTruncated: true,
    });
  });

  test("past the file cap the rest is dropped and the manifest is truncated", () => {
    const manifest = Array.from(
      { length: HARNESS_SNAPSHOT_MAX_FILES + 1 },
      (_, index) =>
        `:100644 100644 ${BEFORE_SHA} ${AFTER_SHA} M\0src/file-${index}.ts\0`,
    ).join("");

    const parsed = parseSnapshotManifest(manifest);
    expect(parsed.files).toHaveLength(HARNESS_SNAPSHOT_MAX_FILES);
    expect(parsed.isTruncated).toBe(true);
  });

  test("an empty manifest names nothing", () => {
    expect(parseSnapshotManifest("")).toEqual({
      files: [],
      isTruncated: false,
    });
  });
});
