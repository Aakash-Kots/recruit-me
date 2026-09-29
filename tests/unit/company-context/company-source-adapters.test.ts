import { describe, expect, test } from "vitest";
import { COMPANY_SOURCE_RESYNC_INTERVAL_MS } from "@/lib/constants/company-context";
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

  test("treats URLs as a pull source", () => {
    expect(COMPANY_SOURCE_ADAPTERS[CompanySourceKind.Url].mode).toBe(SourceSyncMode.Pull);
  });

  test.each(Object.values(CompanySourceKind))(
    "schedules %s exactly when it is a pull source",
    (kind) => {
      expect(COMPANY_SOURCE_RESYNC_INTERVAL_MS[kind] === null).toBe(
        COMPANY_SOURCE_ADAPTERS[kind].mode === SourceSyncMode.Push,
      );
    },
  );
});
