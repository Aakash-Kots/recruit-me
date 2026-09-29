import { describe, expect, test } from "vitest";
import { CompanyDocumentFileFormat } from "@/lib/enums/company-context";
import { CompanyDocumentFormatError } from "@/lib/errors/company-context";
import { resolveCompanyDocumentFormat } from "@/lib/helpers/company-context/resolve-company-document-format";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveCompanyDocumentFormat", () => {
  test.each([
    ["application/pdf", "a.pdf", CompanyDocumentFileFormat.Pdf],
    [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "a.docx",
      CompanyDocumentFileFormat.Docx,
    ],
    ["text/markdown", "a.md", CompanyDocumentFileFormat.Markdown],
    ["text/x-markdown", "a.md", CompanyDocumentFileFormat.Markdown],
    ["text/plain", "a.txt", CompanyDocumentFileFormat.Text],
    ["text/html; charset=utf-8", "a.html", CompanyDocumentFileFormat.Html],
  ])("reads %s as its format", (contentType, originalFilename, format) => {
    expect(
      resolveCompanyDocumentFormat({ contentType, originalFilename }).format,
    ).toBe(format);
  });

  test("falls back to the extension when the browser sent no type", () => {
    expect(
      resolveCompanyDocumentFormat({
        contentType: "",
        originalFilename: "Handbook.MD",
      }),
    ).toEqual({
      format: CompanyDocumentFileFormat.Markdown,
      extension: "md",
      contentType: "text/markdown",
    });
  });

  test("returns the canonical type rather than the declared variant", () => {
    expect(
      resolveCompanyDocumentFormat({
        contentType: "text/x-markdown",
        originalFilename: "notes.markdown",
      }).contentType,
    ).toBe("text/markdown");
  });

  test("never lets a filename overrule a declared type", () => {
    expect(() =>
      resolveCompanyDocumentFormat({
        contentType: "application/zip",
        originalFilename: "sneaky.pdf",
      }),
    ).toThrow(CompanyDocumentFormatError);
  });

  test.each(["", "application/octet-stream"])(
    "refuses an unknown extension behind the untyped %j",
    (contentType) => {
      expect(() =>
        resolveCompanyDocumentFormat({
          contentType,
          originalFilename: "setup.exe",
        }),
      ).toThrow(CompanyDocumentFormatError);
    },
  );
});
