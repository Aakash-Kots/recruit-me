import { describe, expect, test } from "vitest";
import { CompanyDocumentFileFormat } from "@/lib/enums/company-context";
import { readCompanyDocumentFileFormat } from "@/lib/helpers/company-context/read-company-document-file-format";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readCompanyDocumentFileFormat", () => {
  test("reads the extension regardless of case", () => {
    expect(readCompanyDocumentFileFormat("Handbook.PDF")).toBe(
      CompanyDocumentFileFormat.Pdf,
    );
    expect(readCompanyDocumentFileFormat("notes.v2.md")).toBe(
      CompanyDocumentFileFormat.Markdown,
    );
  });

  test("returns null for an unknown or missing extension", () => {
    expect(readCompanyDocumentFileFormat("sheet.xlsx")).toBeNull();
    expect(readCompanyDocumentFileFormat("README")).toBeNull();
  });
});
