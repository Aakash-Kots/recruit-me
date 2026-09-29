import { describe, expect, test } from "vitest";
import { CompanySourceKind, SourceSyncMode } from "@/lib/enums/company-context";
import { COMPANY_SOURCE_ADAPTERS } from "@/server/services/company-context/sources/company-source-adapters";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("COMPANY_SOURCE_ADAPTERS", () => {
  test.each(Object.values(CompanySourceKind))("has an adapter for %s", (kind) => {
    expect(COMPANY_SOURCE_ADAPTERS[kind]).toBeDefined();
  });

  test("treats uploads as a push source", () => {
    expect(COMPANY_SOURCE_ADAPTERS[CompanySourceKind.Upload].mode).toBe(
      SourceSyncMode.Push,
    );
  });
});
