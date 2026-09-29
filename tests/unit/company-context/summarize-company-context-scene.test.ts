import { describe, expect, test } from "vitest";
import { CompanyContextSceneBeat, CompanyDocumentStage } from "@/lib/enums/company-context";
import { summarizeCompanyContextScene } from "@/lib/helpers/company-context/summarize-company-context-scene";
import { buildTestItem } from "./_company-document-fixtures";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeCompanyContextScene", () => {
  test("narrates uploads before anything else", () => {
    const progress = summarizeCompanyContextScene({
      items: [
        buildTestItem({ key: "a", stage: CompanyDocumentStage.Uploading }),
        buildTestItem({ key: "b", stage: CompanyDocumentStage.Uploading }),
        buildTestItem({ key: "c", stage: CompanyDocumentStage.Reading }),
      ],
      focusIndex: 0,
    });
    expect(progress.beat).toBe(CompanyContextSceneBeat.Uploading);
    expect(progress.statusLabel).toBe("Uploading 2 files");
  });

  test("names the one file it is uploading", () => {
    expect(
      summarizeCompanyContextScene({
        items: [buildTestItem({ key: "a", stage: CompanyDocumentStage.Uploading })],
        focusIndex: 0,
      }).statusLabel,
    ).toBe("Uploading a.pdf");
  });

  test("cycles its focus through the documents being read", () => {
    const items = [
      buildTestItem({ key: "a", stage: CompanyDocumentStage.Reading }),
      buildTestItem({ key: "b", stage: CompanyDocumentStage.Queued }),
      buildTestItem({ key: "c", stage: CompanyDocumentStage.Reading }),
    ];
    expect(summarizeCompanyContextScene({ items, focusIndex: 1 }).statusLabel).toBe(
      "Reading c.pdf…",
    );
    expect(summarizeCompanyContextScene({ items, focusIndex: 2 }).focusItem?.key).toBe("a");
  });

  test("waits on queued documents once nothing is being read", () => {
    expect(
      summarizeCompanyContextScene({
        items: [
          buildTestItem({ key: "a", stage: CompanyDocumentStage.Queued }),
          buildTestItem({ key: "b", stage: CompanyDocumentStage.Queued }),
          buildTestItem({ key: "c", stage: CompanyDocumentStage.Ready }),
        ],
        focusIndex: 0,
      }).statusLabel,
    ).toBe("Getting ready to read 2 documents");
  });

  test("counts a mixed finish", () => {
    const progress = summarizeCompanyContextScene({
      items: [
        buildTestItem({ key: "a", stage: CompanyDocumentStage.Ready }),
        buildTestItem({ key: "b", stage: CompanyDocumentStage.Ready }),
        buildTestItem({ key: "c", stage: CompanyDocumentStage.Unreadable }),
      ],
      focusIndex: 0,
    });
    expect(progress).toMatchObject({
      beat: CompanyContextSceneBeat.Done,
      totalCount: 3,
      readyCount: 2,
      failedCount: 1,
      settledCount: 3,
      statusLabel: "2 ready · 1 couldn't be added",
      focusItem: null,
    });
  });

  test("counts a document still indexing as ready, since it has been read", () => {
    expect(
      summarizeCompanyContextScene({
        items: [
          buildTestItem({ key: "a", stage: CompanyDocumentStage.Indexing }),
          buildTestItem({ key: "b", stage: CompanyDocumentStage.Ready }),
        ],
        focusIndex: 0,
      }),
    ).toMatchObject({
      beat: CompanyContextSceneBeat.Done,
      readyCount: 2,
      statusLabel: "All 2 documents are ready",
    });
  });

  test("words a clean finish by count", () => {
    const ready = (key: string) => buildTestItem({ key, stage: CompanyDocumentStage.Ready });
    expect(
      summarizeCompanyContextScene({ items: [ready("a")], focusIndex: 0 }).statusLabel,
    ).toBe("Your document is ready");
    expect(
      summarizeCompanyContextScene({ items: [ready("a"), ready("b")], focusIndex: 0 })
        .statusLabel,
    ).toBe("All 2 documents are ready");
  });

  test("words a finish where nothing made it", () => {
    expect(
      summarizeCompanyContextScene({
        items: [
          buildTestItem({ key: "a", stage: CompanyDocumentStage.NotUploaded }),
          buildTestItem({ key: "b", stage: CompanyDocumentStage.Unreadable }),
        ],
        focusIndex: 0,
      }).statusLabel,
    ).toBe("None of the 2 files could be added");
  });
});
