import { describe, expect, test } from "vitest";
import { CompanyDocumentType } from "@/lib/enums/company-context";
import { buildCompanyChunkFingerprint } from "@/lib/helpers/company-context/build-company-chunk-fingerprint";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASE_INPUT = {
  title: "Handbook",
  documentType: CompanyDocumentType.Handbook,
  headingPath: ["Policies", "Leave"],
  content: "Twenty days a year.",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCompanyChunkFingerprint", () => {
  test("the same inputs hash the same", async () => {
    expect(await buildCompanyChunkFingerprint(BASE_INPUT)).toBe(
      await buildCompanyChunkFingerprint({
        ...BASE_INPUT,
        headingPath: ["Policies", "Leave"],
      }),
    );
  });

  test.each([
    ["title", { title: "Guide" }],
    ["document type", { documentType: CompanyDocumentType.Other }],
    ["heading path", { headingPath: ["Policies"] }],
    ["content", { content: "Twenty-five days a year." }],
  ])("a changed %s changes the hash", async (_field, change) => {
    expect(
      await buildCompanyChunkFingerprint({ ...BASE_INPUT, ...change }),
    ).not.toBe(await buildCompanyChunkFingerprint(BASE_INPUT));
  });
});
