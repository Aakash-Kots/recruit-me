import { ResumeFileFormat } from "@/lib/enums/resume";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PDF_SIGNATURE = "%PDF-";
const ZIP_SIGNATURE = "PK";
// Every OOXML package names this entry first, and zip stores entry names
// uncompressed in the local header, so it is readable in the leading bytes.
const OOXML_MANIFEST_ENTRY = "[Content_Types].xml";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Identify a document by its leading bytes. The browser reports content type
 * from the file extension, so renaming an executable to .pdf defeats any check
 * that trusts it; only the magic bytes are evidence.
 */
export function detectResumeFormat(sample: Uint8Array): ResumeFileFormat | null {
  const head = new TextDecoder("latin1").decode(sample);

  if (head.startsWith(PDF_SIGNATURE)) return ResumeFileFormat.Pdf;

  // A bare zip is rejected: without the OOXML manifest this could be any
  // archive, including one that expands far past its uploaded size.
  if (head.startsWith(ZIP_SIGNATURE) && head.includes(OOXML_MANIFEST_ENTRY)) {
    return ResumeFileFormat.Docx;
  }

  return null;
}
