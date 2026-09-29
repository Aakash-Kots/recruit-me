import { describe, expect, test } from "vitest";
import {
  CompanyDocumentFileFormat,
  CompanyDocumentItemOrigin,
  CompanyDocumentStage,
  CompanyDocumentStatus,
  CompanyDocumentUploadPhase,
} from "@/lib/enums/company-context";
import { buildCompanyDocumentItems } from "@/lib/helpers/company-context/build-company-document-items";
import { buildTestDocument, buildTestUpload } from "./_company-document-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCompanyDocumentItems", () => {
  test("hides the server row an in-flight upload already claimed", () => {
    const items = buildCompanyDocumentItems({
      documents: [buildTestDocument({ id: "doc-1", status: CompanyDocumentStatus.Pending })],
      pendingUploads: [
        buildTestUpload({
          tempId: "temp-1",
          phase: CompanyDocumentUploadPhase.Uploading,
          documentId: "doc-1",
        }),
      ],
    });
    expect(items.map((item) => [item.key, item.stage])).toEqual([
      ["temp-1", CompanyDocumentStage.Uploading],
    ]);
  });

  test("hides the orphan row of a failed upload", () => {
    const items = buildCompanyDocumentItems({
      documents: [buildTestDocument({ id: "doc-1", status: CompanyDocumentStatus.Pending })],
      pendingUploads: [
        buildTestUpload({
          tempId: "temp-1",
          phase: CompanyDocumentUploadPhase.Failed,
          documentId: "doc-1",
        }),
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.stage).toBe(CompanyDocumentStage.NotUploaded);
  });

  test("keeps the upload's key once its row lands", () => {
    const items = buildCompanyDocumentItems({
      documents: [
        buildTestDocument({ id: "doc-1", status: CompanyDocumentStatus.Processing }),
      ],
      pendingUploads: [
        buildTestUpload({
          tempId: "temp-1",
          phase: CompanyDocumentUploadPhase.Confirmed,
          documentId: "doc-1",
        }),
      ],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      origin: CompanyDocumentItemOrigin.Server,
      key: "temp-1",
      stage: CompanyDocumentStage.Reading,
    });
  });

  test("shows a confirmed upload as queued until its row arrives", () => {
    const items = buildCompanyDocumentItems({
      documents: [],
      pendingUploads: [
        buildTestUpload({
          tempId: "temp-1",
          phase: CompanyDocumentUploadPhase.Confirmed,
          documentId: "doc-1",
        }),
      ],
    });
    expect(items[0]).toMatchObject({
      origin: CompanyDocumentItemOrigin.Browser,
      stage: CompanyDocumentStage.Queued,
    });
  });

  test("drops a listed upload whose row was deleted", () => {
    const items = buildCompanyDocumentItems({
      documents: [],
      pendingUploads: [
        buildTestUpload({
          tempId: "temp-1",
          phase: CompanyDocumentUploadPhase.Listed,
          documentId: "doc-1",
        }),
      ],
    });
    expect(items).toEqual([]);
  });

  test("lists uploads first, then the other documents newest first", () => {
    const items = buildCompanyDocumentItems({
      documents: [
        buildTestDocument({ id: "doc-3" }),
        buildTestDocument({ id: "doc-2" }),
        buildTestDocument({ id: "doc-1" }),
      ],
      pendingUploads: [
        buildTestUpload({ tempId: "temp-b", phase: CompanyDocumentUploadPhase.Uploading }),
        buildTestUpload({
          tempId: "temp-a",
          phase: CompanyDocumentUploadPhase.Listed,
          documentId: "doc-2",
        }),
      ],
    });
    expect(items.map((item) => item.key)).toEqual(["temp-b", "temp-a", "doc-3", "doc-1"]);
  });

  test("reads a server row's format from its filename", () => {
    const [item] = buildCompanyDocumentItems({
      documents: [buildTestDocument({ id: "doc-1" })],
      pendingUploads: [],
    });
    expect(item?.format).toBe(CompanyDocumentFileFormat.Pdf);
  });
});
