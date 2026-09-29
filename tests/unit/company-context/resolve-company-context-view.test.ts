import { describe, expect, test } from "vitest";
import { CompanyContextView, CompanyDocumentStage } from "@/lib/enums/company-context";
import { resolveCompanyContextView } from "@/lib/helpers/company-context/resolve-company-context-view";
import { buildTestItem } from "./_company-document-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveCompanyContextView", () => {
  test("is empty with nothing uploaded", () => {
    expect(resolveCompanyContextView({ items: [], sceneBatch: null })).toBe(
      CompanyContextView.Empty,
    );
  });

  test("plays the scene while its batch is still being read", () => {
    expect(
      resolveCompanyContextView({
        items: [buildTestItem({ key: "a", stage: CompanyDocumentStage.Reading })],
        sceneBatch: { batchId: "a", itemKeys: ["a"], isHoldElapsed: true },
      }),
    ).toBe(CompanyContextView.Scene);
  });

  test("holds a settled scene until its minimum time passes", () => {
    expect(
      resolveCompanyContextView({
        items: [buildTestItem({ key: "a", stage: CompanyDocumentStage.Ready })],
        sceneBatch: { batchId: "a", itemKeys: ["a"], isHoldElapsed: false },
      }),
    ).toBe(CompanyContextView.Scene);
  });

  test("opens the library once the batch settles after the hold", () => {
    expect(
      resolveCompanyContextView({
        items: [buildTestItem({ key: "a", stage: CompanyDocumentStage.Ready })],
        sceneBatch: { batchId: "a", itemKeys: ["a"], isHoldElapsed: true },
      }),
    ).toBe(CompanyContextView.Library);
  });

  test("falls back to empty when nothing in the batch uploaded", () => {
    expect(
      resolveCompanyContextView({
        items: [buildTestItem({ key: "a", stage: CompanyDocumentStage.NotUploaded })],
        sceneBatch: { batchId: "a", itemKeys: ["a"], isHoldElapsed: true },
      }),
    ).toBe(CompanyContextView.Empty);
  });

  test("leaves the scene when its batch was deleted from under it", () => {
    expect(
      resolveCompanyContextView({
        items: [buildTestItem({ key: "other", stage: CompanyDocumentStage.Reading })],
        sceneBatch: { batchId: "a", itemKeys: ["a"], isHoldElapsed: false },
      }),
    ).toBe(CompanyContextView.Library);
  });

  test("never lets another manager's upload open the scene", () => {
    expect(
      resolveCompanyContextView({
        items: [buildTestItem({ key: "other", stage: CompanyDocumentStage.Queued })],
        sceneBatch: null,
      }),
    ).toBe(CompanyContextView.Library);
  });
});
