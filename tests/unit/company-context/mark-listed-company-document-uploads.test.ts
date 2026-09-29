import { describe, expect, test } from "vitest";
import { CompanyDocumentUploadPhase } from "@/lib/enums/company-context";
import { markListedCompanyDocumentUploads } from "@/lib/helpers/company-context/mark-listed-company-document-uploads";
import { buildTestUpload } from "./_company-document-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("markListedCompanyDocumentUploads", () => {
  test("marks confirmed uploads whose rows are listed", () => {
    const pendingUploads = [
      buildTestUpload({
        tempId: "temp-1",
        phase: CompanyDocumentUploadPhase.Confirmed,
        documentId: "doc-1",
      }),
      buildTestUpload({
        tempId: "temp-2",
        phase: CompanyDocumentUploadPhase.Confirmed,
        documentId: "doc-2",
      }),
    ];
    const marked = markListedCompanyDocumentUploads({
      pendingUploads,
      serverDocumentIds: new Set(["doc-1"]),
    });
    expect(marked.map((upload) => upload.phase)).toEqual([
      CompanyDocumentUploadPhase.Listed,
      CompanyDocumentUploadPhase.Confirmed,
    ]);
  });

  test("returns the same array when nothing changes", () => {
    const pendingUploads = [
      buildTestUpload({ tempId: "temp-1", phase: CompanyDocumentUploadPhase.Uploading }),
      buildTestUpload({
        tempId: "temp-2",
        phase: CompanyDocumentUploadPhase.Listed,
        documentId: "doc-2",
      }),
    ];
    expect(
      markListedCompanyDocumentUploads({
        pendingUploads,
        serverDocumentIds: new Set(["doc-2"]),
      }),
    ).toBe(pendingUploads);
  });
});
