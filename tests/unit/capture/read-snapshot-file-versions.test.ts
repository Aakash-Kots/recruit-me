import { describe, expect, test } from "vitest";
import { CaptureFileContentKind } from "@/lib/enums/capture";
import { readSnapshotFileVersions } from "@/lib/helpers/capture/read-snapshot-file-versions";
import { toGitBlobSha } from "@/lib/helpers/harness/to-git-blob-sha";
import type { SnapshotManifestFile } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// What `git hash-object` prints for these bytes.
const HELLO_SHA = "ce013625030ba8dba906f756967f9e9ca394464a";

const EMPTY_SHA = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toBlobFile(bytes: Uint8Array<ArrayBuffer>, name: string): File {
  return new File([bytes], name);
}

function toManifestFile(afterSha: string): SnapshotManifestFile {
  return { path: "src/app.ts", previousPath: null, beforeSha: null, afterSha };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toGitBlobSha", () => {
  test("names bytes the way git does", async () => {
    expect(await toGitBlobSha(new TextEncoder().encode("hello\n"))).toBe(
      HELLO_SHA,
    );
    expect(await toGitBlobSha(new Uint8Array())).toBe(EMPTY_SHA);
  });
});

describe("readSnapshotFileVersions", () => {
  test("keeps a named text version, with secrets redacted", async () => {
    const text = `export GH=ghp_${"a".repeat(36)}\n`;
    const bytes = new TextEncoder().encode(text);
    const sha = await toGitBlobSha(bytes);

    expect(
      await readSnapshotFileVersions({
        files: [toManifestFile(sha)],
        blobs: [toBlobFile(bytes, sha)],
      }),
    ).toEqual([
      {
        gitSha: sha,
        byteSize: bytes.byteLength,
        contentKind: CaptureFileContentKind.Text,
        content: "export GH=[redacted]\n",
      },
    ]);
  });

  test("a version with a NUL or invalid UTF-8 is binary, with no text", async () => {
    const withNul = new Uint8Array([104, 0, 105]);
    const invalid = new Uint8Array([0xff, 0xfe, 0x41]);
    const [nulSha, invalidSha] = await Promise.all([
      toGitBlobSha(withNul),
      toGitBlobSha(invalid),
    ]);

    const versions = await readSnapshotFileVersions({
      files: [toManifestFile(nulSha), toManifestFile(invalidSha)],
      blobs: [toBlobFile(withNul, nulSha), toBlobFile(invalid, invalidSha)],
    });
    expect(versions).toEqual([
      { gitSha: nulSha, byteSize: 3, contentKind: CaptureFileContentKind.Binary },
      {
        gitSha: invalidSha,
        byteSize: 3,
        contentKind: CaptureFileContentKind.Binary,
      },
    ]);
  });

  test("drops a version the manifest doesn't name or whose bytes don't match its sha", async () => {
    const bytes = new TextEncoder().encode("hello\n");

    expect(
      await readSnapshotFileVersions({
        files: [toManifestFile(EMPTY_SHA)],
        blobs: [toBlobFile(bytes, HELLO_SHA), toBlobFile(bytes, EMPTY_SHA)],
      }),
    ).toEqual([]);
  });
});
