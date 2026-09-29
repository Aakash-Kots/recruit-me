import { describe, expect, test } from "vitest";
import { CompanyDocumentStatus } from "@/lib/enums/company-context";
import { selectDocumentsToIngest } from "@/lib/helpers/company-context/select-documents-to-ingest";
import type { ListedCompanyDocument, SourceDocumentRef } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const LISTED_AT = new Date("2026-09-27T00:00:00.000Z");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function ref(externalId: string, sourceUpdatedAt: Date = LISTED_AT): SourceDocumentRef {
  return { externalId, sourceUpdatedAt };
}

function existing(
  externalId: string,
  overrides: Partial<ListedCompanyDocument> = {},
): ListedCompanyDocument {
  return {
    id: `doc-${externalId}`,
    externalId,
    status: CompanyDocumentStatus.Indexed,
    listedUpdatedAt: LISTED_AT,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("selectDocumentsToIngest", () => {
  test("selects a ref with no document yet", () => {
    expect(selectDocumentsToIngest({ refs: [ref("new")], existing: [] })).toEqual([ref("new")]);
  });

  test("skips a ref listed with the same date", () => {
    expect(selectDocumentsToIngest({ refs: [ref("same")], existing: [existing("same")] })).toEqual(
      [],
    );
  });

  test("selects a ref listed with a new date", () => {
    const changed = ref("changed", new Date("2026-09-28T00:00:00.000Z"));
    expect(selectDocumentsToIngest({ refs: [changed], existing: [existing("changed")] })).toEqual([
      changed,
    ]);
  });

  test("selects a document never listed before", () => {
    expect(
      selectDocumentsToIngest({
        refs: [ref("unlisted")],
        existing: [existing("unlisted", { listedUpdatedAt: null })],
      }),
    ).toEqual([ref("unlisted")]);
  });

  test("retries a failed document even when its date is unchanged", () => {
    expect(
      selectDocumentsToIngest({
        refs: [ref("failed")],
        existing: [existing("failed", { status: CompanyDocumentStatus.Failed })],
      }),
    ).toEqual([ref("failed")]);
  });
});
