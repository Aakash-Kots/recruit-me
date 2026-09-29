import { describe, expect, test } from "vitest";
import { COMPANY_CONTEXT_SCENE_RESUME_WINDOW_MS } from "@/lib/constants/company-context";
import { CompanyDocumentStatus } from "@/lib/enums/company-context";
import { resolveResumedCompanyContextScene } from "@/lib/helpers/company-context/resolve-resumed-company-context-scene";
import { buildTestDocument } from "./_company-document-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CREATED_AT = new Date("2026-09-28T12:00:00Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveResumedCompanyContextScene", () => {
  test("resumes a recent first ingest with its hold served", () => {
    expect(
      resolveResumedCompanyContextScene({
        documents: [
          buildTestDocument({
            id: "doc-2",
            status: CompanyDocumentStatus.Processing,
            createdAt: CREATED_AT,
          }),
          buildTestDocument({
            id: "doc-1",
            status: CompanyDocumentStatus.Pending,
            createdAt: CREATED_AT,
          }),
        ],
        serverNow: new Date(CREATED_AT.getTime() + 60_000),
      }),
    ).toEqual({ batchId: "doc-2", itemKeys: ["doc-2", "doc-1"], isHoldElapsed: true });
  });

  test("skips the scene once any document is already read", () => {
    expect(
      resolveResumedCompanyContextScene({
        documents: [
          buildTestDocument({ id: "doc-2", status: CompanyDocumentStatus.Processing }),
          buildTestDocument({ id: "doc-1", status: CompanyDocumentStatus.Parsed }),
        ],
        serverNow: CREATED_AT,
      }),
    ).toBeNull();
  });

  test("skips a first ingest stranded past the window", () => {
    expect(
      resolveResumedCompanyContextScene({
        documents: [
          buildTestDocument({
            id: "doc-1",
            status: CompanyDocumentStatus.Pending,
            createdAt: CREATED_AT,
          }),
        ],
        serverNow: new Date(
          CREATED_AT.getTime() + COMPANY_CONTEXT_SCENE_RESUME_WINDOW_MS + 1,
        ),
      }),
    ).toBeNull();
  });

  test("has nothing to resume without documents", () => {
    expect(
      resolveResumedCompanyContextScene({ documents: [], serverNow: CREATED_AT }),
    ).toBeNull();
  });
});
