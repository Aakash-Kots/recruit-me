import { describe, expect, test } from "vitest";
import { COMPANY_DOCUMENT_MAX_BYTES } from "@/lib/constants/company-context";
import { precheckCompanyDocumentFile } from "@/lib/helpers/company-context/precheck-company-document-file";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("precheckCompanyDocumentFile", () => {
  test("refuses an empty file", () => {
    const file = new File([], "handbook.pdf", { type: "application/pdf" });
    expect(precheckCompanyDocumentFile(file)).toEqual({
      isAccepted: false,
      errorMessage: "This file is empty",
    });
  });

  test("refuses a file over the size ceiling", () => {
    const file = new File([new Uint8Array(COMPANY_DOCUMENT_MAX_BYTES + 1)], "big.pdf", {
      type: "application/pdf",
    });
    expect(precheckCompanyDocumentFile(file).isAccepted).toBe(false);
  });

  test("refuses a format it can't read", () => {
    const file = new File(["x"], "sheet.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    expect(precheckCompanyDocumentFile(file).isAccepted).toBe(false);
  });

  test("accepts markdown the browser left untyped", () => {
    const file = new File(["# Hi"], "standards.md", { type: "" });
    expect(precheckCompanyDocumentFile(file).isAccepted).toBe(true);
  });
});
