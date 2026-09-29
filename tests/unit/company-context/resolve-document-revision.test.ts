import { describe, expect, test } from "vitest";
import { resolveDocumentRevision } from "@/lib/helpers/company-context/resolve-document-revision";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveDocumentRevision", () => {
  test("makes a first ingest version 1", () => {
    expect(
      resolveDocumentRevision({
        previousContentHash: null,
        previousVersion: 0,
        nextContentHash: "hash-a",
      }),
    ).toEqual({ isChanged: true, version: 1 });
  });

  test("leaves identical content unchanged at its version", () => {
    expect(
      resolveDocumentRevision({
        previousContentHash: "hash-a",
        previousVersion: 3,
        nextContentHash: "hash-a",
      }),
    ).toEqual({ isChanged: false, version: 3 });
  });

  test("bumps the version when the content changes", () => {
    expect(
      resolveDocumentRevision({
        previousContentHash: "hash-a",
        previousVersion: 3,
        nextContentHash: "hash-b",
      }),
    ).toEqual({ isChanged: true, version: 4 });
  });
});
