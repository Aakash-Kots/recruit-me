import { beforeEach, describe, expect, test, vi } from "vitest";
import { COMPANY_DOCUMENT_MARKDOWN_MAX_CHARACTERS } from "@/lib/constants/company-context";
import {
  CompanyDocumentType,
  SourceDocumentFormat,
} from "@/lib/enums/company-context";
import {
  CompanyDocumentFormatError,
  CompanyDocumentUnreadableError,
} from "@/lib/errors/company-context";
import type {
  FetchedSourceDocument,
  SourceDocumentMeta,
} from "@/lib/types/company-context";
import { normalizeSourceDocument } from "@/server/services/company-context/normalize-source-document";

const {
  convertToHtmlMock,
  extractTextMock,
  getDocumentProxyMock,
  transcribePdfDocumentMock,
} = vi.hoisted(() => ({
  convertToHtmlMock: vi.fn(),
  extractTextMock: vi.fn(),
  getDocumentProxyMock: vi.fn(),
  transcribePdfDocumentMock: vi.fn(),
}));

vi.mock("mammoth", () => ({ default: { convertToHtml: convertToHtmlMock } }));
vi.mock("unpdf", () => ({
  extractText: extractTextMock,
  getDocumentProxy: getDocumentProxyMock,
}));
vi.mock("@/server/services/company-context/transcribe-pdf-document", () => ({
  transcribePdfDocument: transcribePdfDocumentMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FileDocumentFixtureInput = {
  title: string;
  mimeType: string;
  bytes: Uint8Array;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DOCUMENT_META: SourceDocumentMeta = {
  externalId: "doc_1",
  title: "handbook.md",
  uri: null,
  sourceUpdatedAt: new Date("2026-09-28T00:00:00Z"),
  documentType: CompanyDocumentType.Other,
  extractFacts: true,
};

const PDF_BYTES = new TextEncoder().encode("%PDF-1.7\n...");

const DOCX_BYTES = new TextEncoder().encode("PK\u0003\u0004[Content_Types].xml");

const USABLE_PDF_TEXT =
  "Our engineering team ships small pull requests, reviews every change within a day and writes tests for new behaviour. ".repeat(
    30,
  );

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildFileDocument({
  title,
  mimeType,
  bytes,
}: FileDocumentFixtureInput): FetchedSourceDocument {
  return {
    ...DOCUMENT_META,
    title,
    format: SourceDocumentFormat.File,
    mimeType,
    bytes,
  };
}

function buildTextDocument(
  title: string,
  mimeType: string,
  text: string,
): FetchedSourceDocument {
  return buildFileDocument({
    title,
    mimeType,
    bytes: new TextEncoder().encode(text),
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeSourceDocument", () => {
  beforeEach(() => {
    convertToHtmlMock.mockReset();
    extractTextMock.mockReset();
    getDocumentProxyMock.mockReset().mockResolvedValue({});
    transcribePdfDocumentMock.mockReset();
  });

  test("passes markdown through with the BOM stripped and line endings normalized", async () => {
    const result = await normalizeSourceDocument({
      document: {
        ...DOCUMENT_META,
        format: SourceDocumentFormat.Markdown,
        markdown: "﻿# Handbook\r\n\r\n\r\n\r\nBe kind.\r\n",
      },
    });

    expect(result).toEqual({
      markdown: "# Handbook\n\nBe kind.",
      isTruncated: false,
      characterCount: 20,
    });
  });

  test("passes plain text through", async () => {
    const result = await normalizeSourceDocument({
      document: buildTextDocument("notes.txt", "text/plain", "We deploy daily."),
    });

    expect(result.markdown).toBe("We deploy daily.");
  });

  test("refuses text that is not valid UTF-8", async () => {
    await expect(
      normalizeSourceDocument({
        document: buildFileDocument({
          title: "notes.txt",
          mimeType: "text/plain",
          bytes: new Uint8Array([0xff, 0xfe, 0xfd]),
        }),
      }),
    ).rejects.toBeInstanceOf(CompanyDocumentFormatError);
  });

  test("converts HTML headings, drops scripts and styles, and keeps tables as blocks", async () => {
    const result = await normalizeSourceDocument({
      document: buildTextDocument(
        "page.html",
        "text/html",
        "<style>h1{}</style><h1>Levels</h1><script>alert(1)</script><table><tr><td>L3</td></tr></table>",
      ),
    });

    expect(result.markdown).toContain("# Levels");
    expect(result.markdown).not.toContain("alert");
    expect(result.markdown).not.toContain("h1{}");
    expect(result.markdown).toContain("<table>");
  });

  test("reads DOCX through mammoth's HTML so headings survive", async () => {
    convertToHtmlMock.mockResolvedValue({ value: "<h2>Values</h2><p>Own it.</p>" });

    const result = await normalizeSourceDocument({
      document: buildFileDocument({
        title: "values.docx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        bytes: DOCX_BYTES,
      }),
    });

    expect(result.markdown).toBe("## Values\n\nOwn it.");
  });

  test("refuses a DOCX whose bytes are not a zip package", async () => {
    await expect(
      normalizeSourceDocument({
        document: buildTextDocument(
          "values.docx",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "not a zip",
        ),
      }),
    ).rejects.toBeInstanceOf(CompanyDocumentFormatError);
    expect(convertToHtmlMock).not.toHaveBeenCalled();
  });

  test("keeps a usable PDF text layer without transcribing", async () => {
    extractTextMock.mockResolvedValue({ totalPages: 1, text: USABLE_PDF_TEXT });

    const result = await normalizeSourceDocument({
      document: buildFileDocument({
        title: "standards.pdf",
        mimeType: "application/pdf",
        bytes: PDF_BYTES,
      }),
    });

    expect(result.markdown).toBe(USABLE_PDF_TEXT.trim());
    expect(transcribePdfDocumentMock).not.toHaveBeenCalled();
  });

  test("transcribes a PDF whose text layer is unusable", async () => {
    extractTextMock.mockResolvedValue({ totalPages: 4, text: "" });
    transcribePdfDocumentMock.mockResolvedValue("# Scanned roadmap");

    const result = await normalizeSourceDocument({
      document: buildFileDocument({
        title: "roadmap.pdf",
        mimeType: "application/pdf",
        bytes: PDF_BYTES,
      }),
    });

    expect(result.markdown).toBe("# Scanned roadmap");
    expect(transcribePdfDocumentMock).toHaveBeenCalledWith({
      filename: "roadmap.pdf",
      bytes: PDF_BYTES,
    });
  });

  test("turns a parser crash on a corrupt PDF into an unreadable document", async () => {
    getDocumentProxyMock.mockRejectedValue(new Error("Invalid PDF structure"));

    await expect(
      normalizeSourceDocument({
        document: buildFileDocument({
          title: "broken.pdf",
          mimeType: "application/pdf",
          bytes: PDF_BYTES,
        }),
      }),
    ).rejects.toBeInstanceOf(CompanyDocumentUnreadableError);
  });

  test("truncates oversized output and says so", async () => {
    const result = await normalizeSourceDocument({
      document: {
        ...DOCUMENT_META,
        format: SourceDocumentFormat.Markdown,
        markdown: "a".repeat(COMPANY_DOCUMENT_MARKDOWN_MAX_CHARACTERS + 10),
      },
    });

    expect(result.isTruncated).toBe(true);
    expect(result.characterCount).toBe(COMPANY_DOCUMENT_MARKDOWN_MAX_CHARACTERS);
  });

  test("refuses a document with no text at all", async () => {
    await expect(
      normalizeSourceDocument({
        document: buildTextDocument("blank.md", "text/markdown", " \n\n "),
      }),
    ).rejects.toBeInstanceOf(CompanyDocumentUnreadableError);
  });
});
