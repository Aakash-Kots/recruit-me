import { describe, expect, test, vi } from "vitest";
import { CompanyDocumentStatus } from "@/lib/enums/company-context";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { setCompanyDocumentStatus } from "@/server/services/company-context/set-company-document-status";
import { createRecordingDatabase } from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("setCompanyDocumentStatus", () => {
  test("reports a guarded move", async () => {
    const { database } = createRecordingDatabase(() => [{ id: "doc-1" }]);

    await expect(
      setCompanyDocumentStatus({
        documentId: "doc-1",
        status: CompanyDocumentStatus.Processing,
        expectedCurrentStatuses: [CompanyDocumentStatus.Pending],
        database,
      }),
    ).resolves.toBe(true);
  });

  test("throws when a run cannot enter processing, since its document is gone", async () => {
    const { database } = createRecordingDatabase(() => []);

    await expect(
      setCompanyDocumentStatus({
        documentId: "doc-1",
        status: CompanyDocumentStatus.Processing,
        expectedCurrentStatuses: [CompanyDocumentStatus.Pending],
        database,
      }),
    ).rejects.toBeInstanceOf(CompanyDocumentNotFoundError);
  });

  test("treats any other guarded miss as a no-op", async () => {
    const { database } = createRecordingDatabase(() => []);

    await expect(
      setCompanyDocumentStatus({
        documentId: "doc-1",
        status: CompanyDocumentStatus.Failed,
        ingestError: "boom",
        expectedCurrentStatuses: [CompanyDocumentStatus.Processing],
        database,
      }),
    ).resolves.toBe(false);
  });
});
