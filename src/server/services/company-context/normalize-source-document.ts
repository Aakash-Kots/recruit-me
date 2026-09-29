import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { COMPANY_DOCUMENT_SIGNATURE_SAMPLE_BYTES } from "@/lib/constants/company-context";
import {
  CompanyDocumentFileFormat,
  SourceDocumentFormat,
} from "@/lib/enums/company-context";
import { ResumeFileFormat } from "@/lib/enums/resume";
import {
  CompanyDocumentFormatError,
  CompanyDocumentUnreadableError,
} from "@/lib/errors/company-context";
import { resolveCompanyDocumentFormat } from "@/lib/helpers/company-context/resolve-company-document-format";
import { assessExtractedText } from "@/lib/helpers/resume/assess-extracted-text";
import { detectResumeFormat } from "@/lib/helpers/resume/detect-resume-format";
import type {
  FetchedSourceDocument,
  NormalizedMarkdown,
} from "@/lib/types/company-context";
import {
  convertHtmlToMarkdown,
  finalizeNormalizedMarkdown,
} from "@/server/services/company-context/helpers";
import { transcribePdfDocument } from "@/server/services/company-context/transcribe-pdf-document";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NormalizeSourceDocumentInput = {
  document: FetchedSourceDocument;
};

type ConvertDocumentFileInput = {
  filename: string;
  bytes: Uint8Array;
  format: CompanyDocumentFileFormat;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Only binary formats have a signature; text formats are trusted through the
// allowed-type map plus a fatal UTF-8 decode.
const FILE_SIGNATURES: Partial<
  Record<CompanyDocumentFileFormat, ResumeFileFormat>
> = {
  [CompanyDocumentFileFormat.Pdf]: ResumeFileFormat.Pdf,
  [CompanyDocumentFileFormat.Docx]: ResumeFileFormat.Docx,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Run a parser, turning its failure on a corrupt file into a non-retriable unreadable error. */
async function readOrUnreadable<TResult>(
  read: () => Promise<TResult>,
): Promise<TResult> {
  try {
    return await read();
  } catch (error) {
    throw new CompanyDocumentUnreadableError(
      `Could not parse the document: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** Decode bytes as UTF-8, refusing anything that is not valid text. */
function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new CompanyDocumentFormatError("This document is not valid text");
  }
}

// A text layer that fails the quality score is a scan, so the model reads the
// page images instead.
/** Read a PDF's text layer, falling back to transcription when it is unusable. */
async function convertPdfToMarkdown({
  filename,
  bytes,
}: ConvertDocumentFileInput): Promise<string> {
  // A copy, because pdf.js may detach the buffer it is given and transcription
  // still needs the original bytes.
  const { totalPages, text } = await readOrUnreadable(async () =>
    extractText(await getDocumentProxy(new Uint8Array(bytes)), {
      mergePages: true,
    }),
  );
  const assessment = assessExtractedText({
    text,
    pageCount: totalPages,
    wasTruncated: false,
  });
  return assessment.isUsable
    ? text
    : transcribePdfDocument({ filename, bytes });
}

/** Turn one stored file into raw markdown, after checking its bytes match its format. */
async function convertDocumentFile(
  input: ConvertDocumentFileInput,
): Promise<string> {
  const expectedSignature = FILE_SIGNATURES[input.format];
  if (
    expectedSignature !== undefined &&
    detectResumeFormat(
      input.bytes.subarray(0, COMPANY_DOCUMENT_SIGNATURE_SAMPLE_BYTES),
    ) !== expectedSignature
  ) {
    throw new CompanyDocumentFormatError(
      `This file is not a real ${input.format.toUpperCase()}`,
    );
  }

  switch (input.format) {
    case CompanyDocumentFileFormat.Markdown:
    case CompanyDocumentFileFormat.Text:
      return decodeUtf8(input.bytes);
    case CompanyDocumentFileFormat.Html:
      return convertHtmlToMarkdown(decodeUtf8(input.bytes));
    // convertToHtml rather than extractRawText, which drops headings.
    case CompanyDocumentFileFormat.Docx:
      return convertHtmlToMarkdown(
        (
          await readOrUnreadable(() =>
            mammoth.convertToHtml({ buffer: Buffer.from(input.bytes) }),
          )
        ).value,
      );
    case CompanyDocumentFileFormat.Pdf:
      return convertPdfToMarkdown(input);
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Turn any fetched document into clean markdown, transcribing scanned PDFs when the text layer is unusable. */
export async function normalizeSourceDocument({
  document,
}: NormalizeSourceDocumentInput): Promise<NormalizedMarkdown> {
  if (document.format === SourceDocumentFormat.Markdown) {
    return finalizeNormalizedMarkdown(document.markdown);
  }

  const { format } = resolveCompanyDocumentFormat({
    contentType: document.mimeType,
    originalFilename: document.title,
  });
  return finalizeNormalizedMarkdown(
    await convertDocumentFile({
      filename: document.title,
      bytes: document.bytes,
      format,
    }),
  );
}
