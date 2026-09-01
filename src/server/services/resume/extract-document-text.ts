import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { RESUME_EXTRACTED_TEXT_LIMIT } from "@/lib/constants/resume";
import { ResumeFileFormat } from "@/lib/enums/resume";
import { ResumeExtractionError } from "@/lib/errors/resume";
import type { ExtractedResumeText } from "@/lib/types/resume";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExtractDocumentTextInput = {
  bytes: Uint8Array;
  format: ResumeFileFormat;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read a PDF's own text layer, which is empty for scanned documents. */
async function extractPdfText(bytes: Uint8Array): Promise<ExtractedResumeText> {
  const document = await getDocumentProxy(bytes);
  const { totalPages, text } = await extractText(document, {
    mergePages: true,
  });
  return { text, pageCount: totalPages, wasTruncated: false };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Pull text out of a document using its own text layer. Succeeding here says
 * nothing about quality — the caller scores the result before trusting it.
 */
export async function extractDocumentText(
  input: ExtractDocumentTextInput,
): Promise<ExtractedResumeText> {
  let extracted: ExtractedResumeText;
  try {
    extracted =
      input.format === ResumeFileFormat.Pdf
        ? await extractPdfText(input.bytes)
        : {
            text: (
              await mammoth.extractRawText({
                buffer: Buffer.from(input.bytes),
              })
            ).value,
            pageCount: null,
            wasTruncated: false,
          };
  } catch (error) {
    throw new ResumeExtractionError(
      `Could not read the ${input.format}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // Truncation bounds what a crafted document can make a prompt cost; an archive
  // that expands far past its uploaded size stops mattering here.
  const wasTruncated = extracted.text.length > RESUME_EXTRACTED_TEXT_LIMIT;
  return {
    text: wasTruncated
      ? extracted.text.slice(0, RESUME_EXTRACTED_TEXT_LIMIT)
      : extracted.text,
    pageCount: extracted.pageCount,
    wasTruncated,
  };
}
