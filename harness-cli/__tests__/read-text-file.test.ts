import { beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readTextFile } from "../runtime/read-text-file.ts";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readTextFile", () => {
  let dir = "";

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "harness-read-"));
  });

  test("returns the contents of an existing file", async () => {
    const path = join(dir, "present.json");
    await writeFile(path, '{"ok":true}\n');

    expect(await readTextFile(path)).toBe('{"ok":true}\n');
  });

  test("returns null for a missing file", async () => {
    expect(await readTextFile(join(dir, "absent.json"))).toBeNull();
  });

  test("rethrows any error other than a missing file", async () => {
    await expect(readTextFile(dir)).rejects.toMatchObject({ code: "EISDIR" });
  });
});
